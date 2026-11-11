/**
 * The approval vocabulary of Zavorth.
 *
 * Postures, grant scopes, risk tiers and the time-to-live rules that keep a
 * pending request from turning into a stale approval.
 */

export type {
  ApprovalChoice,
  ApprovalDecision,
  ApprovalGrant,
  ApprovalGrantScope,
  ApprovalMode,
  ApprovalPosture,
  ApprovalReceipt,
  ApprovalRiskLevel,
  ApprovalSource,
  AutonomyLevel,
  RiskBudgetMode,
} from './approval-types';

export {
  PENDING_APPROVAL_TTL_MINUTES,
  RISK_MAX_DURATION_MINUTES,
  computeGrantExpiry,
  computePendingApprovalExpiry,
} from './ttl';

export { resolvePendingApproval } from './pending';
export type {
  PendingApprovalRequest,
  PendingApprovalResolution,
  PendingApprovalState,
} from './pending';
