import type {
  ApprovalLeaseEvaluation,
  ApprovalLeaseService,
} from '../governance/approval-leases/ApprovalLeaseService.js';
import type { ApprovalLeaseQuery } from '../governance/approval-leases/ApprovalLeasePolicy.js';
import type {
  AuthorizationDecision,
  AuthorizationRequest,
  SecurityAuthorizationPort,
} from '../../contracts/security/SecurityAuthorizationContracts.js';
import {
  AuthorizationDecisionSchema,
  AuthorizationRequestSchema,
} from '../../contracts/security/SecurityAuthorizationContracts.js';
import type {
  AgentPolicyDecision,
  AgentSecurityPolicyEngine,
} from './AgentSecurityPolicyEngine.js';
import {
  decideSecurityPolicy,
  type SecurityPolicyBrokerDecision,
  type SecurityPolicyBrokerRequest,
} from './SecurityPolicyBroker.js';

export type PolicyBrokerAuthority = {
  decide(request: SecurityPolicyBrokerRequest): SecurityPolicyBrokerDecision;
};

export type SecurityRevocationAuthority = {
  getRevocationVersion(input: {
    tenantId: string;
    sessionId: string;
    principalId: string;
  }): number;
};

export type PolicyBackedAuthorizationAdapterDependencies = {
  broker: PolicyBrokerAuthority;
  revocationAuthority: SecurityRevocationAuthority;
  toolPolicyEngine?: Pick<AgentSecurityPolicyEngine, 'evaluateToolInvocation'>;
  approvalLeaseService?: Pick<ApprovalLeaseService, 'evaluateLease'>;
  now?: () => Date;
};

type LeaseEvaluationPort = {
  evaluateLease(query: ApprovalLeaseQuery): ApprovalLeaseEvaluation;
};

export type PolicyBackedAuthorizationAdapterErrorCode =
  | 'BROKER_AUTHORITY_REQUIRED'
  | 'REVOCATION_AUTHORITY_REQUIRED'
  | 'BROKER_RECEIPT_INVALID';

type SecurityContextViolation = {
  rule: string;
  message: string;
  reasonCode: 'INVALID_REQUEST' | 'POLICY_DENIED' | 'AUTHORITY_UNAVAILABLE';
};

const CONTEXT_EXPIRED_RULE = 'AUTHORIZATION_CONTEXT_EXPIRED';
const CONTEXT_REVOKED_RULE = 'AUTHORIZATION_CONTEXT_REVOKED';
const CONTEXT_AUTHORITY_UNAVAILABLE_RULE = 'AUTHORIZATION_AUTHORITY_UNAVAILABLE';
const RESOURCE_OWNER_MISMATCH_RULE = 'AUTHORIZATION_RESOURCE_OWNER_MISMATCH';

export class PolicyBackedAuthorizationAdapterError extends Error {
  public readonly code: PolicyBackedAuthorizationAdapterErrorCode;

  public constructor(
    code: PolicyBackedAuthorizationAdapterErrorCode,
    message: string,
    cause?: unknown,
  ) {
    super(
      `[PolicyBackedAuthorizationAdapter] ${message}`,
      cause === undefined ? undefined : { cause },
    );
    this.name = 'PolicyBackedAuthorizationAdapterError';
    this.code = code;
  }
}

const TOOL_POLICY_AUTHORITY_UNAVAILABLE_RULE = 'AUTHORITY_UNAVAILABLE';
const TOOL_POLICY_AUTHORITY_UNAVAILABLE_REASON = 'A required authorization authority is unavailable.';

export class PolicyBackedAuthorizationAdapter implements SecurityAuthorizationPort {
  private readonly broker: PolicyBrokerAuthority;
  private readonly revocationAuthority: SecurityRevocationAuthority;
  private readonly toolPolicyEngine?: Pick<AgentSecurityPolicyEngine, 'evaluateToolInvocation'>;
  private readonly approvalLeaseService?: LeaseEvaluationPort;
  private readonly now: () => Date;

  public constructor(dependencies: PolicyBackedAuthorizationAdapterDependencies) {
    if (!dependencies || typeof dependencies.broker?.decide !== 'function') {
      throw new PolicyBackedAuthorizationAdapterError(
        'BROKER_AUTHORITY_REQUIRED',
        'Policy broker authority is required.',
      );
    }

    if (typeof dependencies.revocationAuthority?.getRevocationVersion !== 'function') {
      throw new PolicyBackedAuthorizationAdapterError(
        'REVOCATION_AUTHORITY_REQUIRED',
        'Security revocation authority is required.',
      );
    }

    this.broker = dependencies.broker;
    this.revocationAuthority = dependencies.revocationAuthority;
    this.toolPolicyEngine = dependencies.toolPolicyEngine;
    this.approvalLeaseService = dependencies.approvalLeaseService;
    this.now = dependencies.now ?? (() => new Date());
  }

  public authorize(input: AuthorizationRequest): AuthorizationDecision {
    const request = AuthorizationRequestSchema.parse(input);
    const contextViolation = this.evaluateServerDerivedContext(request);
    const toolDecision = contextViolation ? null : this.evaluateToolDecision(request);
    const leaseId = contextViolation ? null : this.resolveAuthorizedLeaseId(request, toolDecision);
    const brokerDecision = this.decideWithBroker(
      this.toBrokerRequest(request, toolDecision, leaseId, contextViolation),
    );
    return this.toCanonicalDecision(request, brokerDecision, leaseId);
  }

  private evaluateServerDerivedContext(
    request: AuthorizationRequest,
  ): SecurityContextViolation | null {
    const now = this.now().getTime();
    const expiresAt = Date.parse(request.context.session.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= now) {
      return {
        rule: CONTEXT_EXPIRED_RULE,
        message: 'The authenticated session has expired.',
        reasonCode: 'INVALID_REQUEST',
      };
    }

    try {
      const activeRevocationVersion = this.revocationAuthority.getRevocationVersion({
        tenantId: request.context.tenant.id,
        sessionId: request.context.session.id,
        principalId: request.context.principal.id,
      });
      if (
        !Number.isInteger(activeRevocationVersion)
        || activeRevocationVersion < 0
        || activeRevocationVersion !== request.context.revocationVersion
      ) {
        return {
          rule: CONTEXT_REVOKED_RULE,
          message: 'The authenticated security context is stale or revoked.',
          reasonCode: 'INVALID_REQUEST',
        };
      }
    } catch {
      return {
        rule: CONTEXT_AUTHORITY_UNAVAILABLE_RULE,
        message: 'Revocation authority is unavailable.',
        reasonCode: 'AUTHORITY_UNAVAILABLE',
      };
    }

    if (request.context.resourceBinding.ownerPrincipalId !== request.context.principal.id) {
      return {
        rule: RESOURCE_OWNER_MISMATCH_RULE,
        message: 'The authenticated principal is not the typed resource owner.',
        reasonCode: 'POLICY_DENIED',
      };
    }

    return null;
  }

  private evaluateToolDecision(request: AuthorizationRequest): AgentPolicyDecision | null {
    if (request.surface !== 'tool' || !request.tool || !this.toolPolicyEngine) {
      return null;
    }

    try {
      const decision: unknown = this.toolPolicyEngine.evaluateToolInvocation({
        toolName: request.tool.name,
        operation: request.tool.operation,
        sourceTrust: request.tool.sourceTrust,
        securityProfile: request.context.profile,
        requestedCapabilities: request.tool.requestedCapabilities
          ? [...request.tool.requestedCapabilities]
          : undefined,
        metadata: request.tool.metadata,
      });
      return isUsableToolPolicyDecision(decision) ? decision : null;
    } catch {
      return null;
    }
  }

  private resolveAuthorizedLeaseId(
    request: AuthorizationRequest,
    toolDecision: AgentPolicyDecision | null,
  ): string | null {
    if (
      request.surface !== 'tool'
      || !request.tool
      || !toolDecision
      || toolDecision.action !== 'require_confirmation'
      || !this.approvalLeaseService
    ) {
      return null;
    }

    const evaluation = this.approvalLeaseService.evaluateLease({
      subjectId: request.context.principal.id,
      workspaceId: request.context.resourceBinding.workspaceId,
      channelId: request.context.session.channelId,
      toolQualifiedName: request.tool.qualifiedName,
      toolFingerprint: request.tool.fingerprint,
      riskClass: request.tool.riskClass,
      operation: request.tool.operation,
      currentTime: this.now().toISOString(),
    });

    if (!evaluation.valid || !evaluation.leaseId) {
      return null;
    }
    return evaluation.leaseId;
  }

  private toBrokerRequest(
    request: AuthorizationRequest,
    toolDecision: AgentPolicyDecision | null,
    authorizedLeaseId: string | null,
    contextViolation: SecurityContextViolation | null,
  ): SecurityPolicyBrokerRequest {
    if (contextViolation) {
      return {
        surface: request.surface,
        operation: request.action,
        target: request.resource.id,
        profile: request.context.profile,
        workspace: request.context.resourceBinding.workspaceId,
        sourceTrust: 'unknown',
        blocked: true,
        risk: 'forbidden',
        rule: contextViolation.rule,
        reasons: [contextViolation.message],
      };
    }

    const brokerRequest: SecurityPolicyBrokerRequest = {
      surface: request.surface,
      operation: request.action,
      target: request.resource.id,
      profile: request.context.profile,
      workspace: request.context.resourceBinding.workspaceId,
      sourceTrust: request.tool?.sourceTrust,
      toolDecision,
      ...(request.tool?.metadata !== undefined ? { metadata: request.tool.metadata } : {}),
      ...(authorizedLeaseId !== null ? { authorizedLeaseId } : {}),
    };

    if (request.surface === 'tool' && !toolDecision) {
      return {
        ...brokerRequest,
        blocked: true,
        risk: 'forbidden',
        rule: TOOL_POLICY_AUTHORITY_UNAVAILABLE_RULE,
        reasons: [TOOL_POLICY_AUTHORITY_UNAVAILABLE_REASON],
      };
    }

    return brokerRequest;
  }

  private decideWithBroker(request: SecurityPolicyBrokerRequest): SecurityPolicyBrokerDecision {
    try {
      const brokerDecision = this.broker.decide(request);
      if (!brokerDecision || typeof brokerDecision !== 'object') {
        throw new PolicyBackedAuthorizationAdapterError(
          'BROKER_RECEIPT_INVALID',
          'The policy broker did not return an authorization decision.',
        );
      }
      return brokerDecision;
    } catch (error) {
      if (error instanceof PolicyBackedAuthorizationAdapterError) {
        throw error;
      }
      throw new PolicyBackedAuthorizationAdapterError(
        'BROKER_RECEIPT_INVALID',
        'The policy broker failed to produce an authorization receipt.',
        error,
      );
    }
  }

  private toCanonicalDecision(
    request: AuthorizationRequest,
    brokerDecision: SecurityPolicyBrokerDecision,
    approvalLeaseId: string | null,
  ): AuthorizationDecision {
    if (!brokerDecision.receipt || typeof brokerDecision.receipt !== 'object') {
      throw new PolicyBackedAuthorizationAdapterError(
        'BROKER_RECEIPT_INVALID',
        'The policy broker did not return an authorization receipt.',
      );
    }

    const reasonCode = this.toReasonCode(brokerDecision);
    const obligations = this.toObligations(brokerDecision);
    const decision = {
      decision: brokerDecision.allowed ? 'allow' as const : 'deny' as const,
      reasonCode,
      obligations,
      ...(approvalLeaseId !== null ? { approvalReference: { leaseId: approvalLeaseId } } : {}),
      policyVersion: request.context.policyVersion,
      expiresAt: request.context.session.expiresAt,
      brokerReceipt: brokerDecision.receipt,
    };
    const parsedDecision = AuthorizationDecisionSchema.safeParse(decision);
    if (!parsedDecision.success) {
      throw new PolicyBackedAuthorizationAdapterError(
        'BROKER_RECEIPT_INVALID',
        'The policy broker returned an invalid authorization receipt.',
        parsedDecision.error,
      );
    }

    const receipt = parsedDecision.data.brokerReceipt;
    if (!receipt || !this.brokerDecisionMatchesReceipt(brokerDecision, receipt)) {
      throw new PolicyBackedAuthorizationAdapterError(
        'BROKER_RECEIPT_INVALID',
        'The policy broker returned an inconsistent authorization receipt.',
      );
    }

    return parsedDecision.data;
  }

  private brokerDecisionMatchesReceipt(
    brokerDecision: SecurityPolicyBrokerDecision,
    receipt: NonNullable<AuthorizationDecision['brokerReceipt']>,
  ): boolean {
    const receiptAllows = receipt.action === 'allow' || receipt.action === 'allow_with_redaction';
    return receipt.allowed === receiptAllows
      && brokerDecision.action === receipt.action
      && brokerDecision.allowed === receipt.allowed
      && brokerDecision.rule === receipt.rule
      && brokerDecision.profile.id === receipt.profile.id
      && brokerDecision.profile.label === receipt.profile.label
      && brokerDecision.profile.source === receipt.profile.source
      && brokerDecision.redactionApplied === receipt.redaction.applied
      && brokerDecision.riskBlocked === receipt.riskBlocked
      && brokerDecision.requiresUserConfirmation === receipt.userConfirmationRequired
      && brokerDecision.requiresAdminPolicy === receipt.adminPolicyRequired
      && brokerDecision.reasons.length === receipt.reasons.length
      && brokerDecision.reasons.every((reason, index) => reason === receipt.reasons[index]);
  }

  private toReasonCode(brokerDecision: SecurityPolicyBrokerDecision): AuthorizationDecision['reasonCode'] {
    if (brokerDecision.allowed) {
      return 'AUTHORIZED';
    }
    if (brokerDecision.requiresUserConfirmation) {
      return 'USER_CONFIRMATION_REQUIRED';
    }
    if (brokerDecision.requiresAdminPolicy) {
      return 'ADMIN_POLICY_REQUIRED';
    }
    if (
      brokerDecision.rule === TOOL_POLICY_AUTHORITY_UNAVAILABLE_RULE
      || brokerDecision.rule === CONTEXT_AUTHORITY_UNAVAILABLE_RULE
    ) {
      return 'AUTHORITY_UNAVAILABLE';
    }
    if (
      brokerDecision.rule === CONTEXT_EXPIRED_RULE
      || brokerDecision.rule === CONTEXT_REVOKED_RULE
    ) {
      return 'INVALID_REQUEST';
    }
    return 'POLICY_DENIED';
  }

  private toObligations(brokerDecision: SecurityPolicyBrokerDecision): AuthorizationDecision['obligations'] {
    const obligations: AuthorizationDecision['obligations'][number][] = [];
    if (brokerDecision.redactionApplied) {
      obligations.push('redact_output');
    }
    if (brokerDecision.requiresUserConfirmation) {
      obligations.push('require_user_confirmation');
    }
    if (brokerDecision.requiresAdminPolicy) {
      obligations.push('require_admin_policy');
    }
    return obligations;
  }

}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUsableToolPolicyDecision(value: unknown): value is AgentPolicyDecision {
  return isRecord(value)
    && (value.action === 'allow'
      || value.action === 'require_confirmation'
      || value.action === 'deny')
    && typeof value.allowed === 'boolean'
    && typeof value.risk === 'string'
    && typeof value.toolName === 'string'
    && typeof value.rule === 'string'
    && typeof value.requiresConfirmation === 'boolean'
    && Array.isArray(value.reasons)
    && value.reasons.every((reason) => typeof reason === 'string');
}

export function createDefaultPolicyBrokerAuthority(): PolicyBrokerAuthority {
  return {
    decide(request: SecurityPolicyBrokerRequest): SecurityPolicyBrokerDecision {
      return decideSecurityPolicy(request);
    },
  };
}
