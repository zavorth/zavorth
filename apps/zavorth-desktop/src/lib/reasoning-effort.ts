import { DEFAULT_REASONING_EFFORT, isReasoningEffort, REASONING_EFFORT_VALUES } from '@zavorth/shared'

import { normalize } from '@/lib/text'

/** Compact labels for chrome where space is tight (pill, picker rows). Menus
 *  and settings use the translated `shell.modelOptions` strings instead. */
const SHORT_LABELS: Record<string, string> = {
  none: 'Off',
  minimal: 'Min',
  low: 'Low',
  medium: 'Med',
  high: 'High',
  xhigh: 'XHigh',
  max: 'Max',
  ultra: 'Ultra'
}

export function reasoningEffortLabel(effort: string): string {
  const key = normalize(effort)

  return key ? (SHORT_LABELS[key] ?? effort) : ''
}

/** Thinking is on unless a level explicitly says otherwise; an empty value
 *  means "inherit", so it resolves through `fallback` first. */
export const isThinkingEnabled = (effort: string, fallback: string = DEFAULT_REASONING_EFFORT): boolean =>
  normalize(effort || fallback) !== 'none'

/** The level a scale control should show. Empty inherits `fallback`; `none`
 *  (thinking off) selects nothing; anything unrecognized clamps to the default. */
export function resolveReasoningEffort(effort: string, fallback: string = DEFAULT_REASONING_EFFORT): string {
  const value = normalize(effort || fallback)

  if (value === 'none') {
    return ''
  }

  return isReasoningEffort(value) ? value : DEFAULT_REASONING_EFFORT
}

/** Cost rank on the shared scale (`none` = 0, unknown = -1). The cap compares
 *  ranks, so a future level appended to REASONING_EFFORT_VALUES joins the
 *  ordering without a table edit here. */
export function reasoningEffortRank(effort: string): number {
  return (REASONING_EFFORT_VALUES as readonly string[]).indexOf(normalize(effort))
}

export type ReasoningEffortDecisionReason = 'as-requested' | 'capped' | 'fallback'

export interface ReasoningEffortDecision {
  requested: string
  applied: string
  reason: ReasoningEffortDecisionReason
  cap: string
}

/** Governance verdict for one reasoning-effort pick: `none` (thinking off) is
 *  never capped upward, an unrecognized value falls back to the profile
 *  default, and a level above the user's cap is clamped down to it. Every
 *  outcome is explainable from `reason` alone. */
export function decideReasoningEffort(
  requested: string,
  options: { cap?: string; defaultEffort?: string } = {}
): ReasoningEffortDecision {
  const cap = normalize(options.cap ?? '')
  const defaultEffort = normalize(options.defaultEffort || DEFAULT_REASONING_EFFORT)
  const value = normalize(requested || defaultEffort)

  if (value !== 'none' && !isReasoningEffort(value)) {
    return { applied: defaultEffort, cap, reason: 'fallback', requested }
  }

  if (value !== 'none' && isReasoningEffort(cap) && reasoningEffortRank(value) > reasoningEffortRank(cap)) {
    return { applied: cap, cap, reason: 'capped', requested }
  }

  return { applied: value, cap, reason: 'as-requested', requested }
}
