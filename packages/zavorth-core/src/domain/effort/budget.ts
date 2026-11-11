import type { EffortLevel } from './effort-level';

/**
 * The budget a run may spend at a given effort level.
 *
 * `stopWhenExceeded` is always true: Zavorth stops a run that runs out of
 * budget instead of silently continuing past it.
 */
export interface EffortBudget {
  readonly maxCents: number;
  readonly approvalRequiredAboveCents: number;
  readonly maxSubagents: number;
  readonly maxToolCalls: number;
  readonly maxContextWindows: number;
  readonly stopWhenExceeded: true;
}

/** The default budget of every canonical effort level. */
export const EFFORT_BUDGET_DEFAULTS: Readonly<Record<EffortLevel, EffortBudget>> = {
  low: {
    maxCents: 10,
    approvalRequiredAboveCents: 10,
    maxSubagents: 1,
    maxToolCalls: 6,
    maxContextWindows: 1,
    stopWhenExceeded: true,
  },
  standard: {
    maxCents: 25,
    approvalRequiredAboveCents: 25,
    maxSubagents: 4,
    maxToolCalls: 20,
    maxContextWindows: 4,
    stopWhenExceeded: true,
  },
  high: {
    maxCents: 75,
    approvalRequiredAboveCents: 25,
    maxSubagents: 12,
    maxToolCalls: 60,
    maxContextWindows: 12,
    stopWhenExceeded: true,
  },
  'ultra-code': {
    maxCents: 150,
    approvalRequiredAboveCents: 25,
    maxSubagents: 30,
    maxToolCalls: 120,
    maxContextWindows: 30,
    stopWhenExceeded: true,
  },
};

/** The largest budget ceiling a caller may ask for, in cents. */
export const MAX_EFFORT_BUDGET_CENTS = 100_000;

/**
 * Resolves the spend ceiling of a budget.
 *
 * A caller-supplied value is accepted only when it parses to a finite number
 * greater than zero. The accepted value is rounded to whole cents and capped
 * at {@link MAX_EFFORT_BUDGET_CENTS}; anything else falls back to the default
 * of the level.
 *
 * @param level - The canonical effort level that owns the fallback.
 * @param candidate - The caller-supplied ceiling, if any.
 * @returns The ceiling, in cents, that the budget should carry.
 */
export function resolveMaxCents(
  level: EffortLevel,
  candidate: number | string | null | undefined,
): number {
  const fallback = EFFORT_BUDGET_DEFAULTS[level].maxCents;
  if (candidate === null || candidate === undefined) {
    return fallback;
  }
  const parsed = typeof candidate === 'number' ? candidate : Number(candidate.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.min(Math.round(parsed), MAX_EFFORT_BUDGET_CENTS);
}

/** The budget overrides a caller may supply on top of the level defaults. */
export interface EffortBudgetOverride {
  readonly maxCents?: number | string | null | undefined;
}

/**
 * Builds the effective budget of an effort level.
 *
 * Only the spend ceiling is overridable; every other limit stays at the
 * default of the level so that a caller cannot quietly widen the fanout or
 * the tool budget.
 *
 * @param level - The canonical effort level.
 * @param override - The optional caller overrides.
 * @returns The effective budget for the level.
 */
export function resolveEffortBudget(level: EffortLevel, override?: EffortBudgetOverride): EffortBudget {
  const defaults = EFFORT_BUDGET_DEFAULTS[level];
  const maxCents =
    override === undefined ? defaults.maxCents : resolveMaxCents(level, override.maxCents);
  return { ...defaults, maxCents };
}
