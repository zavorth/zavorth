import type { ActorRef, InstantMs } from '../../contracts';

/** How long an approval stays valid once it has been granted. */
export type ApprovalGrantScope = 'once' | 'session' | 'duration' | 'always';

/** The posture decision reached for a given action. */
export type ApprovalDecision = 'allow' | 'requires_approval' | 'blocked';

/** The risk tier an action was classified into. */
export type ApprovalRiskLevel = 'safe' | 'low' | 'medium' | 'high' | 'critical' | 'unknown';

/** Where the posture decision came from. */
export type ApprovalSource =
  | 'always_blocked'
  | 'user_lease'
  | 'autopilot'
  | 'profile_allow'
  | 'profile_risk_based'
  | 'autonomy_slider'
  | 'delegation_lineage'
  | 'effort_ceiling'
  | 'fail_closed_default';

/** How much autonomy the operator granted to the runtime. */
export type AutonomyLevel = 'conservative' | 'balanced' | 'advanced' | 'business' | 'owner';

/** How the risk budget is spent. */
export type RiskBudgetMode = 'observer' | 'operator' | 'autopilot';

/** When the runtime asks for approval. */
export type ApprovalMode = 'always' | 'risk-based' | 'minimal';

/** The answer an operator gave to an approval request. */
export type ApprovalChoice = 'allow' | 'deny' | 'other';

/**
 * A granted approval.
 *
 * A `duration` grant always carries the number of minutes it lasts; the
 * other scopes carry no duration because they are bounded by the action
 * itself, by the session, or by the profile.
 */
export type ApprovalGrant =
  | { readonly scope: 'once' | 'session' | 'always' }
  | { readonly scope: 'duration'; readonly durationMinutes: number };

/** The full posture of the approval layer for a given action. */
export interface ApprovalPosture {
  readonly decision: ApprovalDecision;
  readonly riskLevel: ApprovalRiskLevel;
  readonly source: ApprovalSource;
  readonly autonomyLevel: AutonomyLevel;
  readonly riskBudgetMode: RiskBudgetMode;
  readonly approvalMode: ApprovalMode;
}

/** The record of an approval that was answered by an operator. */
export interface ApprovalReceipt {
  readonly decision: ApprovalChoice;
  readonly decidedAt: InstantMs;
  readonly grant: ApprovalGrant;
  readonly actor: ActorRef;
}
