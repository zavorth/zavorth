import type {
  ApprovalLeaseEvaluation,
  ApprovalLeaseService,
} from '../../../src/domain/governance/approval-leases/ApprovalLeaseService.js';
import type { ApprovalLeaseQuery } from '../../../src/domain/governance/approval-leases/ApprovalLeasePolicy.js';
import type {
  AgentPolicyDecision,
  AgentSecurityPolicyEngine,
} from '../../../src/domain/security/AgentSecurityPolicyEngine.js';
import {
  PolicyBackedAuthorizationAdapter,
  PolicyBackedAuthorizationAdapterError,
  createDefaultPolicyBrokerAuthority,
  type PolicyBackedAuthorizationAdapterDependencies,
  type PolicyBrokerAuthority,
} from '../../../src/domain/security/PolicyBackedAuthorizationAdapter.js';
import {
  decideSecurityPolicy,
  type SecurityPolicyBrokerDecision,
  type SecurityPolicyBrokerRequest,
} from '../../../src/domain/security/SecurityPolicyBroker.js';
import type { AuthorizationRequest } from '../../../src/contracts/security/SecurityAuthorizationContracts.js';

const NOW = new Date('2026-11-24T10:00:00.000Z');

const baseRequest: AuthorizationRequest = {
  surface: 'tool',
  context: {
    provenance: 'server-derived',
    tenant: { id: 'tenant-a' },
    principal: { id: 'user-alice', kind: 'user' },
    profile: 'professional',
    session: {
      id: 'session-1',
      scope: 'workspace-a',
      channelId: 'cli',
      expiresAt: '2026-12-24T12:00:00.000Z',
    },
    scopes: ['workspace:write'],
    authenticationStrength: 'local-trusted-device',
    resourceBinding: {
      workspaceId: 'workspace-a',
      ownerPrincipalId: 'user-alice',
      resourceId: 'resource-1',
    },
    policyVersion: 'policy-v1',
    revocationVersion: 3,
  },
  action: 'execute',
  resource: {
    kind: 'workspace-file',
    id: 'file-1',
  },
  effect: 'write',
  tool: {
    name: 'create_file',
    qualifiedName: 'fs:create_file',
    fingerprint: 'sha256:abc',
    riskClass: 'medium',
    operation: 'execute',
    sourceTrust: 'trusted-user',
  },
};

const confirmationToolDecision: AgentPolicyDecision = {
  action: 'require_confirmation',
  allowed: false,
  risk: 'review',
  toolName: 'create_file',
  surface: 'native-tool',
  capabilities: ['filesystem'],
  securityProfile: {
    id: 'professional',
    label: 'Professional use',
    source: 'default',
  },
  requiresConfirmation: true,
  reasons: ['Human confirmation is required before execution.'],
  rule: 'CONFIRMATION_REQUIRED',
};

const revocationAuthority = {
  getRevocationVersion: () => 3,
};

function cloneRequest(overrides: Partial<AuthorizationRequest> = {}): AuthorizationRequest {
  return {
    ...baseRequest,
    ...overrides,
    context: overrides.context ?? baseRequest.context,
    resource: overrides.resource ?? baseRequest.resource,
    tool: overrides.tool ?? baseRequest.tool,
  };
}

function createLeaseService(
  evaluate: (query: ApprovalLeaseQuery) => ApprovalLeaseEvaluation,
): Pick<ApprovalLeaseService, 'evaluateLease'> {
  return { evaluateLease: evaluate };
}

function createToolEngine(
  decision: AgentPolicyDecision = confirmationToolDecision,
): Pick<AgentSecurityPolicyEngine, 'evaluateToolInvocation'> {
  return {
    evaluateToolInvocation: () => decision,
  };
}

function createBrokerDenialDecision(): SecurityPolicyBrokerDecision {
  return {
    action: 'deny',
    allowed: false,
    rule: 'AUTHORITY_UNAVAILABLE',
    reasons: ['Tool policy authority denial was decided by the broker.'],
    profile: {
      id: 'professional',
      label: 'Professional use',
      source: 'broker-authority',
    },
    redactionApplied: false,
    riskBlocked: true,
    requiresUserConfirmation: false,
    requiresAdminPolicy: false,
    receipt: {
      receiptId: 'spb_broker_authority_denial',
      generatedAt: '2026-11-24T10:00:00.000Z',
      surface: 'tool',
      operation: 'execute',
      target: 'file-1',
      action: 'deny',
      allowed: false,
      rule: 'AUTHORITY_UNAVAILABLE',
      reasons: ['Tool policy authority denial was decided by the broker.'],
      profile: {
        id: 'professional',
        label: 'Professional use',
        source: 'broker-authority',
      },
      sourceTrust: 'trusted-user',
      redaction: {
        applied: false,
        findingCount: 0,
      },
      risk: 'forbidden',
      riskBlocked: true,
      userConfirmationRequired: false,
      adminPolicyRequired: false,
    },
  };
}

describe('PolicyBackedAuthorizationAdapter', () => {
  it('requires the broker authority at construction time', () => {
    const dependencies = {
      revocationAuthority,
      toolPolicyEngine: createToolEngine(),
    } as unknown as PolicyBackedAuthorizationAdapterDependencies;

    expect(() => new PolicyBackedAuthorizationAdapter(dependencies)).toThrow(
      PolicyBackedAuthorizationAdapterError,
    );

    try {
      new PolicyBackedAuthorizationAdapter(dependencies);
    } catch (error) {
      expect(error).toBeInstanceOf(PolicyBackedAuthorizationAdapterError);
      expect((error as PolicyBackedAuthorizationAdapterError).code).toBe('BROKER_AUTHORITY_REQUIRED');
    }
  });

  it('sends a missing tool-policy authority to the broker as a denial and preserves its complete receipt', () => {
    const brokerRequests: SecurityPolicyBrokerRequest[] = [];
    const brokerDecision = createBrokerDenialDecision();
    const broker: PolicyBrokerAuthority = {
      decide: (request) => {
        brokerRequests.push(request);
        return brokerDecision;
      },
    };
    const adapter = new PolicyBackedAuthorizationAdapter({ broker, revocationAuthority });

    const decision = adapter.authorize(cloneRequest());

    expect(brokerRequests).toHaveLength(1);
    expect(brokerRequests[0]).toEqual(expect.objectContaining({
      surface: 'tool',
      operation: 'execute',
      target: 'file-1',
      toolDecision: null,
      blocked: true,
      risk: 'forbidden',
      rule: 'AUTHORITY_UNAVAILABLE',
    }));
    expect(decision.decision).toBe('deny');
    expect(decision.reasonCode).toBe('AUTHORITY_UNAVAILABLE');
    expect(decision.brokerReceipt).toEqual(brokerDecision.receipt);
  });

  it('routes an unavailable tool-policy authority to the broker as a denial', () => {
    const brokerRequests: SecurityPolicyBrokerRequest[] = [];
    const brokerDecision = createBrokerDenialDecision();
    const broker: PolicyBrokerAuthority = {
      decide: (request) => {
        brokerRequests.push(request);
        return brokerDecision;
      },
    };
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker,
      revocationAuthority,
      toolPolicyEngine: {
        evaluateToolInvocation: () => {
          throw new Error('tool policy authority unavailable');
        },
      },
    });

    const decision = adapter.authorize(cloneRequest());

    expect(brokerRequests[0]).toEqual(expect.objectContaining({
      blocked: true,
      risk: 'forbidden',
      rule: 'AUTHORITY_UNAVAILABLE',
    }));
    expect(decision.decision).toBe('deny');
    expect(decision.brokerReceipt).toEqual(brokerDecision.receipt);
  });

  it('preserves every broker receipt field in the canonical decision', () => {
    const brokerDecision: SecurityPolicyBrokerDecision = {
      action: 'deny',
      allowed: false,
      rule: 'CUSTOM_BROKER_RULE',
      reasons: ['First reason.', 'Second reason.'],
      profile: {
        id: 'enterprise',
        label: 'Enterprise use',
        source: 'explicit',
      },
      redactionApplied: false,
      riskBlocked: true,
      requiresUserConfirmation: false,
      requiresAdminPolicy: false,
      receipt: {
        receiptId: 'spb_complete_receipt',
        generatedAt: '2026-11-24T10:00:00.000Z',
        surface: 'tool',
        operation: 'execute',
        target: 'file-1',
        action: 'deny',
        allowed: false,
        rule: 'CUSTOM_BROKER_RULE',
        reasons: ['First reason.', 'Second reason.'],
        profile: {
          id: 'enterprise',
          label: 'Enterprise use',
          source: 'explicit',
        },
        sourceTrust: 'trusted-user',
        redaction: {
          applied: false,
          findingCount: 0,
        },
        risk: 'forbidden',
        riskBlocked: true,
        userConfirmationRequired: false,
        adminPolicyRequired: false,
      },
    };
    const broker: PolicyBrokerAuthority = {
      decide: () => brokerDecision,
    };
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker,
      revocationAuthority,
      toolPolicyEngine: createToolEngine(),
    });

    const decision = adapter.authorize(cloneRequest());

    expect(decision.brokerReceipt).toEqual(brokerDecision.receipt);
    expect(Object.isFrozen(decision.brokerReceipt)).toBe(true);
    expect(Object.isFrozen(decision.brokerReceipt?.reasons)).toBe(true);
  });

  it('fails closed with a typed error when the broker returns an invalid receipt', () => {
    const brokerDecision = createBrokerDenialDecision();
    brokerDecision.receipt.receiptId = '';
    const broker: PolicyBrokerAuthority = {
      decide: () => brokerDecision,
    };
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker,
      revocationAuthority,
      toolPolicyEngine: createToolEngine(),
    });

    expect(() => adapter.authorize(cloneRequest())).toThrow(
      PolicyBackedAuthorizationAdapterError,
    );

    try {
      adapter.authorize(cloneRequest());
    } catch (error) {
      expect(error).toBeInstanceOf(PolicyBackedAuthorizationAdapterError);
      expect((error as PolicyBackedAuthorizationAdapterError).code).toBe('BROKER_RECEIPT_INVALID');
    }
  });

  it('keeps an explicit tool deny final without evaluating or authorizing an approval lease', () => {
    const explicitDeny: AgentPolicyDecision = {
      action: 'deny',
      allowed: false,
      risk: 'forbidden',
      toolName: 'create_file',
      surface: 'native-tool',
      capabilities: ['filesystem'],
      securityProfile: {
        id: 'professional',
        label: 'Professional use',
        source: 'default',
      },
      requiresConfirmation: false,
      reasons: ['The tool is explicitly denied by policy.'],
      rule: 'FORBIDDEN_TOOL',
    };
    const evaluateLease = jest.fn(() => ({
      valid: true,
      reason: 'lease is valid',
      leaseId: 'lease-must-not-authorize-an-explicit-deny',
    }));
    const brokerRequests: SecurityPolicyBrokerRequest[] = [];
    const broker: PolicyBrokerAuthority = {
      decide: (request) => {
        brokerRequests.push(request);
        return decideSecurityPolicy(request);
      },
    };
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker,
      revocationAuthority,
      toolPolicyEngine: createToolEngine(explicitDeny),
      approvalLeaseService: createLeaseService(evaluateLease),
      now: () => NOW,
    });

    const decision = adapter.authorize(cloneRequest());

    expect(evaluateLease).not.toHaveBeenCalled();
    expect(brokerRequests[0]?.authorizedLeaseId).toBeUndefined();
    expect(decision.decision).toBe('deny');
    expect(decision.brokerReceipt?.action).toBe('deny');
    expect(decision.brokerReceipt?.rule).toBe('FORBIDDEN_TOOL');
  });

  it('uses only the exact lease id returned by a successful lease evaluation', () => {
    let evaluatedQuery: ApprovalLeaseQuery | undefined;
    const leaseService = createLeaseService((query) => {
      evaluatedQuery = query;
      return { valid: true, reason: 'lease is valid', leaseId: 'lease-authoritative' };
    });
    const brokerRequests: SecurityPolicyBrokerRequest[] = [];
    const broker: PolicyBrokerAuthority = {
      decide: (request) => {
        brokerRequests.push(request);
        return {
          action: 'allow',
          allowed: true,
          rule: 'LEASE_AUTHORIZED_ALLOW',
          reasons: ['Lease satisfied confirmation.'],
          profile: { id: 'professional', label: 'Professional use', source: 'default' },
          redactionApplied: false,
          riskBlocked: false,
          requiresUserConfirmation: false,
          requiresAdminPolicy: false,
          receipt: {
            receiptId: 'spb_lease_authorized',
            generatedAt: '2026-11-24T10:00:00.000Z',
            surface: 'tool',
            operation: 'execute',
            target: 'file-1',
            action: 'allow',
            allowed: true,
            rule: 'LEASE_AUTHORIZED_ALLOW',
            reasons: ['Lease satisfied confirmation.'],
            profile: { id: 'professional', label: 'Professional use', source: 'default' },
            sourceTrust: 'trusted-user',
            redaction: { applied: false, findingCount: 0 },
            risk: 'review',
            riskBlocked: false,
            userConfirmationRequired: false,
            adminPolicyRequired: false,
          },
        };
      },
    };
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker,
      revocationAuthority,
      toolPolicyEngine: createToolEngine(),
      approvalLeaseService: leaseService,
      now: () => NOW,
    });

    const decision = adapter.authorize(cloneRequest());

    expect(decision.decision).toBe('allow');
    expect(decision.approvalReference).toEqual({ leaseId: 'lease-authoritative' });
    expect(brokerRequests[0]?.authorizedLeaseId).toBe('lease-authoritative');
    expect(evaluatedQuery).toEqual({
      subjectId: 'user-alice',
      workspaceId: 'workspace-a',
      channelId: 'cli',
      toolQualifiedName: 'fs:create_file',
      toolFingerprint: 'sha256:abc',
      riskClass: 'medium',
      operation: 'execute',
      currentTime: NOW.toISOString(),
    });
  });

  it('does not downgrade confirmation when lease evaluation is invalid', () => {
    const leaseService = createLeaseService(() => ({
      valid: false,
      reason: 'subject mismatch',
      leaseId: 'lease-must-not-be-used',
    }));
    const brokerRequests: SecurityPolicyBrokerRequest[] = [];
    const broker: PolicyBrokerAuthority = {
      decide: (request) => {
        brokerRequests.push(request);
        return {
          action: 'require_user_confirmation',
          allowed: false,
          rule: 'CONFIRMATION_REQUIRED',
          reasons: ['Confirmation is required.'],
          profile: { id: 'professional', label: 'Professional use', source: 'default' },
          redactionApplied: false,
          riskBlocked: false,
          requiresUserConfirmation: true,
          requiresAdminPolicy: false,
          receipt: {
            receiptId: 'spb_confirmation_required',
            generatedAt: '2026-11-24T10:00:00.000Z',
            surface: 'tool',
            operation: 'execute',
            target: 'file-1',
            action: 'require_user_confirmation',
            allowed: false,
            rule: 'CONFIRMATION_REQUIRED',
            reasons: ['Confirmation is required.'],
            profile: { id: 'professional', label: 'Professional use', source: 'default' },
            sourceTrust: 'trusted-user',
            redaction: { applied: false, findingCount: 0 },
            risk: 'review',
            riskBlocked: false,
            userConfirmationRequired: true,
            adminPolicyRequired: false,
          },
        };
      },
    };
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker,
      revocationAuthority,
      toolPolicyEngine: createToolEngine(),
      approvalLeaseService: leaseService,
      now: () => NOW,
    });

    const decision = adapter.authorize(cloneRequest());

    expect(decision.decision).toBe('deny');
    expect(decision.reasonCode).toBe('USER_CONFIRMATION_REQUIRED');
    expect(decision.approvalReference).toBeUndefined();
    expect(brokerRequests[0]?.authorizedLeaseId).toBeUndefined();
  });

  it.each([
    ['subject', { principal: { id: 'user-bob', kind: 'user' as const } }, 'subject mismatch'],
    ['workspace', { resourceBinding: { workspaceId: 'workspace-b', ownerPrincipalId: 'user-alice', resourceId: 'resource-1' } }, 'workspace mismatch'],
    ['tool', { qualifiedName: 'fs:other_tool' }, 'tool mismatch'],
    ['fingerprint', { fingerprint: 'sha256:drifted' }, 'fingerprint drift'],
    ['risk', { riskClass: 'high' as const }, 'risk class change'],
    ['channel', undefined, 'channel mismatch'],
    ['operation', { operation: 'delete' }, 'operation mismatch'],
  ])('fails closed for a lease with a wrong %s', (_label, toolOverride, expectedReason) => {
    const evaluatedQueries: ApprovalLeaseQuery[] = [];
    const leaseService = createLeaseService((query) => {
      evaluatedQueries.push(query);
      const expectedQuery: ApprovalLeaseQuery = {
        subjectId: 'user-alice',
        workspaceId: 'workspace-a',
        channelId: 'cli',
        toolQualifiedName: 'fs:create_file',
        toolFingerprint: 'sha256:abc',
        riskClass: 'medium',
        operation: 'execute',
        currentTime: NOW.toISOString(),
      };
      if (JSON.stringify(query) === JSON.stringify(expectedQuery)) {
        return { valid: true, reason: 'lease is valid', leaseId: 'lease-authoritative' };
      }
      return { valid: false, reason: expectedReason };
    });
    const brokerRequests: SecurityPolicyBrokerRequest[] = [];
    const broker: PolicyBrokerAuthority = {
      decide: (request) => {
        brokerRequests.push(request);
        return {
          action: 'require_user_confirmation',
          allowed: false,
          rule: 'CONFIRMATION_REQUIRED',
          reasons: ['Confirmation is required.'],
          profile: { id: 'professional', label: 'Professional use', source: 'default' },
          redactionApplied: false,
          riskBlocked: false,
          requiresUserConfirmation: true,
          requiresAdminPolicy: false,
          receipt: {
            receiptId: 'spb_confirmation_required',
            generatedAt: '2026-11-24T10:00:00.000Z',
            surface: 'tool',
            operation: 'execute',
            target: 'file-1',
            action: 'require_user_confirmation',
            allowed: false,
            rule: 'CONFIRMATION_REQUIRED',
            reasons: ['Confirmation is required.'],
            profile: { id: 'professional', label: 'Professional use', source: 'default' },
            sourceTrust: 'trusted-user',
            redaction: { applied: false, findingCount: 0 },
            risk: 'review',
            riskBlocked: false,
            userConfirmationRequired: true,
            adminPolicyRequired: false,
          },
        };
      },
    };
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker,
      revocationAuthority,
      toolPolicyEngine: createToolEngine(),
      approvalLeaseService: leaseService,
      now: () => NOW,
    });

    let request = cloneRequest();
    if (_label === 'subject') {
      request = cloneRequest({
        context: {
          ...request.context,
          principal: { id: 'user-bob', kind: 'user' },
          resourceBinding: {
            ...request.context.resourceBinding,
            ownerPrincipalId: 'user-bob',
          },
        },
      });
    } else if (_label === 'workspace') {
      request = cloneRequest({
        context: {
          ...request.context,
          resourceBinding: {
            workspaceId: 'workspace-b',
            ownerPrincipalId: 'user-alice',
            resourceId: 'resource-1',
          },
        },
      });
    } else if (_label === 'channel') {
      request = cloneRequest({
        context: {
          ...request.context,
          session: {
            ...request.context.session,
            channelId: 'telegram',
          },
        },
      });
    } else if (request.tool) {
      request = cloneRequest({
        tool: {
          ...request.tool,
          ...toolOverride,
        },
      });
    }

    const decision = adapter.authorize(request);

    expect(decision.decision).toBe('deny');
    expect(decision.reasonCode).toBe('USER_CONFIRMATION_REQUIRED');
    expect(decision.approvalReference).toBeUndefined();
    expect(brokerRequests[0]?.authorizedLeaseId).toBeUndefined();
    expect(evaluatedQueries).toHaveLength(1);
  });

  it('requires the revocation authority at construction time', () => {
    const broker: PolicyBrokerAuthority = {
      decide: (request) => decideSecurityPolicy(request),
    };

    try {
      new PolicyBackedAuthorizationAdapter({ broker } as unknown as PolicyBackedAuthorizationAdapterDependencies);
    } catch (error) {
      expect((error as PolicyBackedAuthorizationAdapterError).code).toBe('REVOCATION_AUTHORITY_REQUIRED');
    }

    expect(() => new PolicyBackedAuthorizationAdapter({
      broker,
    } as unknown as PolicyBackedAuthorizationAdapterDependencies)).toThrow(
      PolicyBackedAuthorizationAdapterError,
    );
  });

  it('denies an expired session before evaluating tool authority', () => {
    const evaluateToolInvocation = jest.fn(() => confirmationToolDecision);
    const brokerRequests: SecurityPolicyBrokerRequest[] = [];
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker: {
        decide: (request) => {
          brokerRequests.push(request);
          return decideSecurityPolicy(request);
        },
      },
      revocationAuthority,
      toolPolicyEngine: { evaluateToolInvocation },
      now: () => new Date('2026-12-24T12:00:01.000Z'),
    });

    const decision = adapter.authorize(cloneRequest());

    expect(evaluateToolInvocation).not.toHaveBeenCalled();
    expect(brokerRequests[0]?.rule).toBe('AUTHORIZATION_CONTEXT_EXPIRED');
    expect(brokerRequests[0]?.blocked).toBe(true);
    expect(decision.decision).toBe('deny');
    expect(decision.reasonCode).toBe('INVALID_REQUEST');
    expect(decision.brokerReceipt?.rule).toBe('AUTHORIZATION_CONTEXT_EXPIRED');
  });

  it('denies a stale revocation version before evaluating tool authority', () => {
    const evaluateToolInvocation = jest.fn(() => confirmationToolDecision);
    const brokerRequests: SecurityPolicyBrokerRequest[] = [];
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker: {
        decide: (request) => {
          brokerRequests.push(request);
          return decideSecurityPolicy(request);
        },
      },
      revocationAuthority: { getRevocationVersion: () => 4 },
      toolPolicyEngine: { evaluateToolInvocation },
    });

    const decision = adapter.authorize(cloneRequest());

    expect(evaluateToolInvocation).not.toHaveBeenCalled();
    expect(brokerRequests[0]?.rule).toBe('AUTHORIZATION_CONTEXT_REVOKED');
    expect(decision.decision).toBe('deny');
    expect(decision.reasonCode).toBe('INVALID_REQUEST');
  });

  it('fails closed when the revocation authority is unavailable', () => {
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker: { decide: (request) => decideSecurityPolicy(request) },
      revocationAuthority: {
        getRevocationVersion: () => {
          throw new Error('authority unavailable');
        },
      },
      toolPolicyEngine: createToolEngine(),
    });

    const decision = adapter.authorize(cloneRequest());

    expect(decision.decision).toBe('deny');
    expect(decision.reasonCode).toBe('AUTHORITY_UNAVAILABLE');
  });

  it('denies a resource whose typed owner is not the authenticated principal', () => {
    const adapter = new PolicyBackedAuthorizationAdapter({
      broker: { decide: (request) => decideSecurityPolicy(request) },
      revocationAuthority,
      toolPolicyEngine: createToolEngine(),
    });

    const decision = adapter.authorize(cloneRequest({
      context: {
        ...cloneRequest().context,
        resourceBinding: {
          ...cloneRequest().context.resourceBinding,
          ownerPrincipalId: 'user-bob',
        },
      },
    }));

    expect(decision.decision).toBe('deny');
    expect(decision.reasonCode).toBe('POLICY_DENIED');
    expect(decision.brokerReceipt?.rule).toBe('AUTHORIZATION_RESOURCE_OWNER_MISMATCH');
  });
});
