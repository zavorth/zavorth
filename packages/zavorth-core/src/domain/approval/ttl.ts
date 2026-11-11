import type { InstantMs } from '../../contracts';
import type { ApprovalRiskLevel } from './approval-types';

/** How many milliseconds one minute holds. */
const MINUTE_MS = 60_000;

/**
 * The longest a grant may last for each risk tier.
 *
 * A critical or unknown action may not be granted a standing duration at
 * all, which is why those tiers are zero.
 */
export const RISK_MAX_DURATION_MINUTES: Readonly<Record<ApprovalRiskLevel, number>> = {
  safe: 1440,
  low: 1440,
  medium: 120,
  high: 15,
  critical: 0,
  unknown: 0,
};

/**
 * How long a pending approval request stays answerable for each risk tier.
 *
 * Unlike grants, a pending request keeps a short window even for critical
 * and unknown actions, so that an operator can still answer it.
 */
export const PENDING_APPROVAL_TTL_MINUTES: Readonly<Record<ApprovalRiskLevel, number>> = {
  safe: 1440,
  low: 1440,
  medium: 120,
  high: 15,
  critical: 15,
  unknown: 15,
};

/**
 * Computes the instant at which a pending approval request expires.
 *
 * @param riskLevel - The risk tier of the request.
 * @param startedAt - The instant the request was raised.
 * @returns The instant the request stops being answerable.
 */
export function computePendingApprovalExpiry(
  riskLevel: ApprovalRiskLevel,
  startedAt: InstantMs,
): InstantMs {
  return startedAt + PENDING_APPROVAL_TTL_MINUTES[riskLevel] * MINUTE_MS;
}

/**
 * Computes the instant at which a time-boxed grant expires.
 *
 * @param riskLevel - The risk tier the grant was issued for.
 * @param startedAt - The instant the grant was issued.
 * @returns The instant the grant stops being valid.
 */
export function computeGrantExpiry(riskLevel: ApprovalRiskLevel, startedAt: InstantMs): InstantMs {
  return startedAt + RISK_MAX_DURATION_MINUTES[riskLevel] * MINUTE_MS;
}
