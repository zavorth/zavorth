export const APPROVAL_POSTURE_CONTRACT_VERSION = '2026-09-12.approval-posture-v1' as const;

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
  | 'subagent_role'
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

export type ApprovalPostureAgentKind =
  | 'main'
  | 'subagent:leaf'
  | 'subagent:coder'
  | 'subagent:general'
  | 'external';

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
  agentKind?: ApprovalPostureAgentKind | null;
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
