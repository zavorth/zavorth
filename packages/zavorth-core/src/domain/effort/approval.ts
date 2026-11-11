import { EFFORT_BUDGET_DEFAULTS, type EffortBudget } from './budget';
import type { EffortLevel } from './effort-level';
import { getEffortRouting } from './routing';

/** The reasons that make an effort level require an approval before it runs. */
export type EffortApprovalReason =
  | 'premium synthesis tier'
  | 'large fanout route'
  | 'budget above quiet lane';

/** The approval verdict of an effort level together with the reasons behind it. */
export interface EffortApprovalDecision {
  readonly required: boolean;
  readonly reasons: readonly EffortApprovalReason[];
}

/** A fanout wider than this many subagents is a large fanout route. */
const LARGE_FANOUT_SUBAGENT_THRESHOLD = 16;

/**
 * Decides whether an effort level requires an approval, and why.
 *
 * The reasons are produced in a fixed order — premium synthesis, large
 * fanout, budget above the quiet lane — so that a host can render them
 * without sorting.
 *
 * @param level - The canonical effort level.
 * @param budget - The effective budget the level runs with.
 * @returns The approval verdict and its ordered reasons.
 */
export function resolveEffortApproval(
  level: EffortLevel,
  budget: EffortBudget,
): EffortApprovalDecision {
  const routing = getEffortRouting(level);
  const reasons: EffortApprovalReason[] = [];

  if (routing.synthesisModelClass === 'premium') {
    reasons.push('premium synthesis tier');
  }
  if (budget.maxSubagents > LARGE_FANOUT_SUBAGENT_THRESHOLD) {
    reasons.push('large fanout route');
  }
  if (budget.maxCents > EFFORT_BUDGET_DEFAULTS[level].approvalRequiredAboveCents) {
    reasons.push('budget above quiet lane');
  }

  return { required: reasons.length > 0, reasons };
}
