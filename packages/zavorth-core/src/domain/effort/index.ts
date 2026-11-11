/**
 * The Zavorth effort ladder.
 *
 * Four canonical levels, one budget per level, one routing table per level
 * and the reasoning vocabulary that connects them to the outside world.
 */

export { EFFORT_LEVELS, normalizeEffortLevel } from './effort-level';
export type { EffortLevel } from './effort-level';

export type { ModelClass } from './model-class';

export { mapEffortToProviderReasoning } from './provider-effort';
export type { ProviderReasoningEffort } from './provider-effort';

export { mapEffortToInternalEffort } from './internal-effort';
export type { InternalEffort } from './internal-effort';

export {
  EFFORT_BUDGET_DEFAULTS,
  MAX_EFFORT_BUDGET_CENTS,
  resolveEffortBudget,
  resolveMaxCents,
} from './budget';
export type { EffortBudget, EffortBudgetOverride } from './budget';

export {
  EFFORT_REASONING_SUMMARIES,
  EFFORT_ROUTINGS,
  getEffortReasoningSummary,
  getEffortRouting,
} from './routing';
export type { EffortRouting } from './routing';

export { resolveEffortApproval } from './approval';
export type { EffortApprovalDecision, EffortApprovalReason } from './approval';

export {
  DEFAULT_REASONING_SCALE,
  DEFAULT_REASONING_SCALE_CAP,
  REASONING_SCALE_ORDER,
  decideReasoningScale,
  rankReasoningScale,
} from './reasoning-scale';
export type {
  ProviderReasoningScale,
  ReasoningScaleDecision,
  ReasoningScaleDecisionReason,
} from './reasoning-scale';
