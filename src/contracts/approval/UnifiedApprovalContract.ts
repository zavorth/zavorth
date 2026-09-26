import type { ApprovalPostureRiskLevel } from '../../domain/governance/posture/ApprovalPostureContract.js';

export type ApprovalChoice = 'allow' | 'deny' | 'other';

export type GrantScope = 'once' | 'session' | 'duration' | 'always';

export type ActorType = 'human' | 'agent' | 'subagent' | 'system';

export interface ActorContext {
  readonly actorId: string;
  readonly actorType: ActorType;
  readonly channel: string;
  readonly sessionProfile?: string;
}

export interface ConfigSemanticDiff {
  readonly before: Record<string, unknown>;
  readonly after: Record<string, unknown>;
  readonly modifiedKeys: readonly string[];
}

export type ConfigProposalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'applied'
  | 'rolled_back';

export interface ConfigChangeProposal {
  readonly id: string;
  readonly subsystemId: string;
  readonly target: string;
  readonly change: Record<string, unknown>;
  readonly rationale: string;
  readonly expectedOutcome: string;
  readonly semanticDiff: ConfigSemanticDiff;
  readonly riskLevel: ApprovalPostureRiskLevel;
  readonly status: ConfigProposalStatus;
  readonly createdAt: string;
  readonly proposer?: ActorContext;
}

export interface BatchConfigStep {
  readonly subsystemId: string;
  readonly change: Record<string, unknown>;
}

export interface BatchConfigChangeProposal {
  readonly id: string;
  readonly steps: readonly BatchConfigStep[];
  readonly rationale: string;
  readonly expectedOutcome: string;
  readonly riskLevel: ApprovalPostureRiskLevel;
  readonly status: ConfigProposalStatus;
  readonly createdAt: string;
  readonly proposer?: ActorContext;
}

export interface ApprovalReceipt {
  readonly receiptId: string;
  readonly approvalId: string;
  readonly target: string;
  readonly choice: ApprovalChoice;
  readonly scope: GrantScope;
  readonly durationMinutes?: number;
  readonly resolvedBy: string;
  readonly resolvedAt: string;
  readonly expiresAt?: string;
  readonly reason?: string;
  readonly actorContext?: ActorContext;
  readonly grantId?: string | null;
}

export interface UnifiedStandingGrant {
  readonly grantId: string;
  readonly namespace: string;
  readonly scope: GrantScope;
  readonly grantedAt: string;
  readonly grantedBy: string;
  readonly expiresAt?: string;
  readonly sessionId?: string;
}

export interface EvaluateApprovalInput {
  readonly actionName: string;
  readonly sessionId?: string;
  readonly riskLevel?: ApprovalPostureRiskLevel;
  readonly actorContext?: ActorContext;
}

export interface EvaluateApprovalResult {
  readonly autoApproved: boolean;
  readonly receipt?: ApprovalReceipt;
  readonly activeGrant?: UnifiedStandingGrant;
  readonly reason?: string;
}

export interface AdvanceUnifiedApprovalInput {
  readonly approvalId: string;
  readonly choice: ApprovalChoice;
  readonly scope?: GrantScope;
  readonly durationMinutes?: number;
  readonly freeformText?: string;
  readonly actorContext?: ActorContext;
  readonly reason?: string;
}
