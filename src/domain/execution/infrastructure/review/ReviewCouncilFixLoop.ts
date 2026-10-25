import type { GovernedReviewSeverity } from './GovernedReviewTypes.js';
import type { ReviewCouncilReconciliation } from './ReviewCouncilTypes.js';

export const REVIEW_COUNCIL_MAX_FIX_ROUNDS = 5;

const BLOCKING_SEVERITIES = new Set<GovernedReviewSeverity>(['critical', 'high']);

export type ReviewCouncilFixRoundInput = {
  round: number;
  reconciliation: ReviewCouncilReconciliation;
  previousSurvivingSeverities: GovernedReviewSeverity[] | null;
  approvalAvailable: boolean;
  maxRounds?: number | null;
};

export type ReviewCouncilFixDecision =
  | { action: 'request-fixes'; reason: string; blockingCount: number }
  | { action: 'stop'; reason: string; blockingCount: number }
  | { action: 'complete'; reason: string; blockingCount: number };

function countBlocking(severities: GovernedReviewSeverity[]): number {
  return severities.filter((severity) => BLOCKING_SEVERITIES.has(severity)).length;
}

/**
 * Decides what happens after a council round. Approved means done. A revise
 * keeps the loop only while the operator can approve fixes and the severity is
 * actually declining; a round that repeats prior critical findings means the
 * fix missed the cause and the loop stops instead of burning another round.
 */
export function decideCouncilFixRound(input: ReviewCouncilFixRoundInput): ReviewCouncilFixDecision {
  const maxRounds = input.maxRounds ?? REVIEW_COUNCIL_MAX_FIX_ROUNDS;
  const blockingCount = countBlocking(input.reconciliation.survivingSeverities);

  if (input.reconciliation.verdict === 'approved') {
    return { action: 'complete', reason: 'no critical or high findings survive', blockingCount };
  }

  if (input.round >= maxRounds) {
    return {
      action: 'stop',
      reason: `maximum council rounds reached (${maxRounds}); unresolved findings stay reported`,
      blockingCount,
    };
  }

  if (input.previousSurvivingSeverities !== null) {
    const previousBlocking = countBlocking(input.previousSurvivingSeverities);
    if (blockingCount >= previousBlocking) {
      return {
        action: 'stop',
        reason: 'severity did not decline across rounds; the fix missed the cause, report instead of another patch',
        blockingCount,
      };
    }
  }

  if (!input.approvalAvailable) {
    return {
      action: 'stop',
      reason: 'no operator approval available for fixes; findings stay reported',
      blockingCount,
    };
  }

  return {
    action: 'request-fixes',
    reason: `${blockingCount} critical or high finding(s) survive round ${input.round}; operator approval can apply fixes and re-review`,
    blockingCount,
  };
}
