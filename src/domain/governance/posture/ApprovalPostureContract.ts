import { CONTRACTS } from '../../../contracts/registry.js';
export const APPROVAL_POSTURE_CONTRACT_VERSION = CONTRACTS.APPROVAL_POSTURE;

export type ApprovalPostureDecision = 'allow' | 'requires_approval' | 'blocked';

export type ApprovalPostureRiskLevel =
  | 'safe'
  | 'low'
  | 'medium'
  | 'high'
  | 'critical'
  | 'unknown';

export type ApprovalPostureSource =
  | 'always_blocked'
  | 'user_lease'
  | 'autopilot'
  | 'profile_allow'
  | 'profile_risk_based'
  | 'autonomy_slider'
  | 'delegation_lineage'
  | 'effort_ceiling'
  | 'fail_closed_default';

export type ApprovalPostureProfilePolicy = {
  profileId: string;
  approvalMode?: 'always' | 'risk-based' | 'minimal';
  allowedCapabilities?: string[];
  requireApprovalCapabilities?: string[];
  deniedCapabilities?: string[];
};

export type ApprovalPostureAutonomyLevel =
  | 'conservative'
  | 'balanced'
  | 'advanced'
  | 'business'
  | 'owner';

export type ApprovalPostureRiskBudgetMode =
  | 'observer'
  | 'operator'
  | 'autopilot';

/**
 * One link of the real agentic delegation chain, ordered from the delegating
 * root to the acting agent. `attenuatedCapabilities` holds the capability
 * patterns this link holds AFTER attenuation from its parent — a child link
 * may only restrict or keep the parent subset, never widen it.
 */
export type ApprovalPostureAgentLineageLink = {
  agentId: string;
  attenuatedCapabilities: readonly string[];
};

export type ApprovalPostureAgentLineage = readonly ApprovalPostureAgentLineageLink[];

/**
 * Delegation-of-mandate card descriptor emitted when a delegated agent
 * requests a capability outside the attenuated subset granted by its chain.
 * The card replaces the legacy dry veto: the caller must register it on an
 * approval spine (OrderedApprovalQueueService / harness) so an operator can
 * explicitly delegate the widened mandate or deny it.
 */
export type ApprovalPostureDelegationCard = {
  childAgentId: string;
  parentAgentId: string | null;
  requestedCapability: string;
  reason: 'attenuation_exceeded' | 'lineage_amplified';
};

export type ApprovalPostureActiveLease = {
  leaseId: string;
  subjectId: string;
  workspaceId: string;
  toolQualifiedName: string;
  durationMs: number;
  expiresAt: string;
  revokedAt?: string | null;
  riskClass?: ApprovalPostureRiskLevel;
};

export type ApprovalPostureEvaluationInput = {
  toolName: string;
  toolAliases?: string[];
  riskLevel?: ApprovalPostureRiskLevel;
  profile?: ApprovalPostureProfilePolicy | null;
  autonomyLevel?: ApprovalPostureAutonomyLevel | null;
  riskBudgetMode?: ApprovalPostureRiskBudgetMode | null;
  riskBudgetFrozen?: boolean;
  agentLineage?: ApprovalPostureAgentLineage | null;
  activeLease?: ApprovalPostureActiveLease | null;
  estimatedCostCents?: number;
  effortApprovalAboveCents?: number;
  currentTimeIso?: string;
};

export type ApprovalPostureEvaluationResult = {
  contractVersion: typeof APPROVAL_POSTURE_CONTRACT_VERSION;
  toolName: string;
  decision: ApprovalPostureDecision;
  reason: string;
  source: ApprovalPostureSource;
  riskLevel: ApprovalPostureRiskLevel;
  receiptId: string;
  generatedAt: string;
  lease?: {
    leaseId: string;
    expiresAt: string;
    durationMs: number;
  } | null;
  /** Present only when the delegation lineage rule fired (requires_approval). */
  delegationCard?: ApprovalPostureDelegationCard | null;
};

export const ALWAYS_BLOCKED_TOOL_IDENTIFIERS: ReadonlySet<string> = new Set([
  'provider.secret',
  'provider_secret',
  'credential.raw_key',
  'raw_secret_leak',
  'policy.bypass',
  'policy_bypass',
  'security.disable',
  'destroy_host',
  'format_disk',
  'rmdir_root',
  'kernel.panic',
]);

export const ALWAYS_BLOCKED_TOOL_PATTERNS: readonly string[] = [
  'secret.raw*',
  'policy.bypass*',
  'security.kill*',
  'host.destroy*',
];
