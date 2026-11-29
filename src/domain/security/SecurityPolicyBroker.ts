import { createHash } from 'node:crypto';
import type { Effect } from '../../shared/runtime/effects/Effect.js';
import type {
  AgentInputTrust,
  AgentPolicyDecision,
  AgentRiskLevel,
} from './AgentSecurityPolicyEngine.js';
import type { EffectPolicyContext } from './EffectPolicyContext.js';
import { decideEffectPolicy } from './EffectPolicyKernel.js';
import { effectPolicyDecisionToBrokerRequest } from './EffectPolicyReceiptAdapter.js';
import {
  resolveSecurityProfile,
  type SecurityProfileId,
} from './SecurityProfile.js';

export type SecurityPolicyBrokerAction =
  | 'allow'
  | 'allow_with_redaction'
  | 'require_user_confirmation'
  | 'require_admin_policy'
  | 'deny';

export type SecurityPolicyBrokerSurface =
  | 'tool'
  | 'llm-egress'
  | 'web-fetch'
  | 'desktop-automation'
  | 'workspace'
  | 'mcp'
  | 'plugin'
  | 'skill'
  | 'provider'
  | 'local-write'
  | 'http'
  | 'websocket'
  | 'channel';

export type SecurityPolicyBrokerProfile = {
  id: SecurityProfileId;
  label: string;
  source: string;
};

export type SecurityPolicyBrokerRedaction = {
  applied: boolean;
  findingCount: number;
};

export type SecurityPolicyBrokerReceipt = {
  receiptId: string;
  generatedAt: string;
  surface: SecurityPolicyBrokerSurface;
  operation: string;
  target: string;
  action: SecurityPolicyBrokerAction;
  allowed: boolean;
  rule: string;
  reasons: string[];
  profile: SecurityPolicyBrokerProfile;
  sourceTrust: string;
  redaction: SecurityPolicyBrokerRedaction;
  risk: string;
  riskBlocked: boolean;
  userConfirmationRequired: boolean;
  adminPolicyRequired: boolean;
};

export type SecurityPolicyBrokerDecision = {
  action: SecurityPolicyBrokerAction;
  allowed: boolean;
  rule: string;
  reasons: string[];
  profile: SecurityPolicyBrokerProfile;
  redactionApplied: boolean;
  riskBlocked: boolean;
  requiresUserConfirmation: boolean;
  requiresAdminPolicy: boolean;
  receipt: SecurityPolicyBrokerReceipt;
};

export type SecurityPolicyBrokerRequest = {
  surface: SecurityPolicyBrokerSurface;
  operation: string;
  target?: string;
  profile?: SecurityProfileId | string;
  workspace?: string | null;
  sourceTrust?: AgentInputTrust | string;
  metadata?: Record<string, unknown> | null;
  toolDecision?: AgentPolicyDecision | null;
  mcpDecision?: {
    allowed: boolean;
    profile?: string;
    reason?: string;
  } | null;
  redaction?: {
    applied?: boolean;
    findingCount?: number;
    reasons?: string[];
  } | null;
  blocked?: boolean;
  adminPolicyRequired?: boolean;
  userConfirmationRequired?: boolean;
  /**
   * Identifier of the active approval lease that already authorizes this
   * invocation (validated by the caller against subject, tool and workspace).
   * When present, a `require_user_confirmation` outcome is downgraded to an
   * auditable allow. Explicit denies, admin policy requirements and risk
   * blocks are never bypassed. Absent/null/empty values are neutral.
   */
  authorizedLeaseId?: string | null;
  risk?: AgentRiskLevel | string;
  rule?: string;
  reasons?: string[];
};

type BrokerRuntime = {
  now?: () => Date;
};

export function decideSecurityPolicy(
  request: SecurityPolicyBrokerRequest,
  runtime: BrokerRuntime = {},
): SecurityPolicyBrokerDecision {
  const profileResolution = resolveSecurityProfile({
    profile: request.profile || request.toolDecision?.securityProfile?.id,
    metadata: request.metadata || {},
    workspace: request.workspace || undefined,
  });
  const profile: SecurityPolicyBrokerProfile = {
    id: profileResolution.profile.id,
    label: profileResolution.profile.label,
    source: request.toolDecision?.securityProfile?.source || profileResolution.source,
  };
  const redaction = normalizeRedaction(request);
  const authorizedLeaseId = normalizeAuthorizedLeaseId(request);
  const preliminaryAction = chooseAction(request, redaction);
  const leaseSatisfiedConfirmation =
    preliminaryAction === 'require_user_confirmation' && authorizedLeaseId !== null;
  const action: SecurityPolicyBrokerAction = leaseSatisfiedConfirmation
    ? (redaction.applied ? 'allow_with_redaction' : 'allow')
    : preliminaryAction;
  const reasons = normalizeReasons(request);
  if (leaseSatisfiedConfirmation && authorizedLeaseId !== null) {
    reasons.push(
      `User confirmation requirement satisfied by active approval lease (${authorizedLeaseId}).`,
    );
  }
  const allowed = action === 'allow' || action === 'allow_with_redaction';
  const rule = normalizeRule(request, action, leaseSatisfiedConfirmation);
  const risk = normalizeRiskLabel(request);
  const now = runtime.now ? runtime.now() : new Date();
  const generatedAt = now.toISOString();
  const riskBlocked = !allowed && (request.blocked === true || risk === 'forbidden');
  const receipt: SecurityPolicyBrokerReceipt = {
    receiptId: buildReceiptId({
      generatedAt,
      surface: request.surface,
      operation: request.operation,
      target: normalizeTarget(request),
      action,
      rule,
      reasons,
      profile,
    }),
    generatedAt,
    surface: request.surface,
    operation: normalizeOperation(request.operation),
    target: normalizeTarget(request),
    action,
    allowed,
    rule,
    reasons,
    profile,
    sourceTrust: normalizeSourceTrust(request),
    redaction,
    risk,
    riskBlocked,
    userConfirmationRequired: action === 'require_user_confirmation',
    adminPolicyRequired: action === 'require_admin_policy',
  };

  return {
    action,
    allowed,
    rule,
    reasons,
    profile,
    redactionApplied: redaction.applied,
    riskBlocked,
    requiresUserConfirmation: action === 'require_user_confirmation',
    requiresAdminPolicy: action === 'require_admin_policy',
    receipt,
  };
}

export function decideSecurityPolicyForEffect(
  effect: Effect,
  context: EffectPolicyContext = {},
  runtime: BrokerRuntime = {},
): SecurityPolicyBrokerDecision {
  const effectDecision = decideEffectPolicy(effect, context);
  return decideSecurityPolicy(effectPolicyDecisionToBrokerRequest({
    effect,
    decision: effectDecision,
    context,
  }), runtime);
}

export function formatSecurityPolicyReceipt(receipt: SecurityPolicyBrokerReceipt): string {
  const redaction = receipt.redaction.applied ? `redaction applied (${receipt.redaction.findingCount} finding(s))`
    : 'no redaction';
  const blocked = receipt.riskBlocked ? 'risk blocked' : 'no risk block';
  return [
    `Receipt ${receipt.receiptId}: ${receipt.action} ${receipt.surface}/${receipt.operation} on ${receipt.target}.`,
    `Profile: ${receipt.profile.id} (${receipt.profile.source}).`,
    `Rule: ${receipt.rule}.`,
    `Evidence: ${redaction}; ${blocked}.`,
    `Why: ${receipt.reasons.join(' ')}`,
  ].join(' ');
}

function chooseAction(
  request: SecurityPolicyBrokerRequest,
  redaction: SecurityPolicyBrokerRedaction,
): SecurityPolicyBrokerAction {
  if (request.toolDecision) {
    if (request.toolDecision.action === 'deny') {
      return 'deny';
    }
    if (request.toolDecision.action === 'require_confirmation') {
      return 'require_user_confirmation';
    }
    return redaction.applied ? 'allow_with_redaction' : 'allow';
  }

  if (request.mcpDecision) {
    if (request.mcpDecision.allowed) {
      return redaction.applied ? 'allow_with_redaction' : 'allow';
    }
    return 'require_admin_policy';
  }

  if (request.adminPolicyRequired) {
    return 'require_admin_policy';
  }

  if (request.blocked || request.risk === 'forbidden') {
    return 'deny';
  }

  if (request.userConfirmationRequired || request.risk === 'review' || request.risk === 'dangerous') {
    return 'require_user_confirmation';
  }

  if (redaction.applied) {
    return 'allow_with_redaction';
  }

  return 'allow';
}

function normalizeReasons(request: SecurityPolicyBrokerRequest): string[] {
  const reasons = [
    ...(request.reasons || []),
    ...(request.redaction?.reasons || []),
    ...(request.toolDecision?.reasons || []),
    request.mcpDecision?.reason,
  ]
    .map((reason) => String(reason || '').trim())
    .filter(Boolean);

  if (reasons.length === 0) {
    reasons.push('SecurityPolicyBroker evaluated the action against the active policy.');
  }

  return Array.from(new Set(reasons));
}

function normalizeRedaction(request: SecurityPolicyBrokerRequest): SecurityPolicyBrokerRedaction {
  const findingCount = Math.max(0, Number(request.redaction?.findingCount || 0));
  return {
    applied: request.redaction?.applied === true || findingCount > 0,
    findingCount,
  };
}

function normalizeRule(
  request: SecurityPolicyBrokerRequest,
  action: SecurityPolicyBrokerAction,
  leaseSatisfiedConfirmation = false,
): string {
  if (request.rule) {
    return String(request.rule);
  }
  if (leaseSatisfiedConfirmation) {
    return 'LEASE_AUTHORIZED_ALLOW';
  }
  if (request.toolDecision?.rule) {
    return request.toolDecision.rule;
  }
  if (request.mcpDecision && !request.mcpDecision.allowed) {
    return 'MCP_ADMIN_POLICY_REQUIRED';
  }
  if (action === 'allow_with_redaction') {
    return 'ALLOW_WITH_REDACTION';
  }
  if (action === 'require_user_confirmation') {
    return 'USER_CONFIRMATION_REQUIRED';
  }
  if (action === 'require_admin_policy') {
    return 'ADMIN_POLICY_REQUIRED';
  }
  if (action === 'deny') {
    return 'BROKER_DENY';
  }
  return 'BROKER_ALLOW';
}

function normalizeRiskLabel(request: SecurityPolicyBrokerRequest): string {
  return String(request.risk || request.toolDecision?.risk || (request.blocked ? 'forbidden' : 'safe'));
}

function normalizeSourceTrust(request: SecurityPolicyBrokerRequest): string {
  const explicit = String(request.sourceTrust || '').trim();
  if (explicit) {
    return explicit;
  }

  const reasons = request.toolDecision?.reasons || [];
  return reasons.some((reason) => /untrusted content/i.test(reason)) ? 'untrusted-content' : 'unknown';
}

function normalizeAuthorizedLeaseId(request: SecurityPolicyBrokerRequest): string | null {
  if (typeof request.authorizedLeaseId !== 'string') {
    return null;
  }
  const trimmed = request.authorizedLeaseId.trim();
  return trimmed ? trimmed : null;
}

function normalizeOperation(operation: string): string {
  return String(operation || 'execute').trim() || 'execute';
}

function normalizeTarget(request: SecurityPolicyBrokerRequest): string {
  return String(request.target || request.toolDecision?.toolName || 'unknown').trim() || 'unknown';
}

function buildReceiptId(input: {
  generatedAt: string;
  surface: SecurityPolicyBrokerSurface;
  operation: string;
  target: string;
  action: SecurityPolicyBrokerAction;
  rule: string;
  reasons: string[];
  profile: SecurityPolicyBrokerProfile;
}): string {
  const digest = createHash('sha256')
    .update(JSON.stringify(input))
    .digest('hex')
    .slice(0, 16);
  return `spb_${digest}`;
}
