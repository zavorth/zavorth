/** Zavorth's reasoning levels, in ascending order — mirrors the backend's
 *  VALID_REASONING_EFFORTS. `none` is not a level: it's
 *  thinking disabled. */
export const REASONING_EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const

export type ReasoningEffort = (typeof REASONING_EFFORTS)[number]

/** The scale plus the off state — the full set a config value may hold. */
export const REASONING_EFFORT_VALUES = ['none', ...REASONING_EFFORTS] as const

export type ReasoningEffortValue = (typeof REASONING_EFFORT_VALUES)[number]

/** The backend's built-in level when neither the surface nor the profile config
 *  specifies one (mirrors the backend's own fallback). */
export const DEFAULT_REASONING_EFFORT: ReasoningEffort = 'medium'

/** True for a real level (case-insensitive, trimmed); `none` is not a level. */
export const isReasoningEffort = (value: string): value is ReasoningEffort =>
  REASONING_EFFORTS.includes(value.trim().toLowerCase() as ReasoningEffort)

// ── Effort governance law ───────────────────────────────────────────────────
// Mirrors the backend's ZavorthEffortGovernanceService (the authoritative
// law); a root drift-guard test keeps this copy identical. The desktop uses it
// to PREVIEW and explain verdicts — enforcement and receipts are the
// runtime's, so every surface meets the same clamp.

/** The user-facing ladder the cap compares on; `none` (thinking off) is 0. */
export const USER_REASONING_EFFORT_SCALE = ['none', ...REASONING_EFFORTS] as const

/** Runtime-scale and historical aliases ranked onto the user ladder. */
const EFFORT_ALIASES: Readonly<Record<string, number>> = {
  light: 2,
  fast: 2,
  deep: 4,
  heavy: 4,
  massive: 7,
  ultracode: 7,
  'ultra-code': 7,
  standard: 3,
}

export type ReasoningEffortDecisionReason = 'as-requested' | 'capped' | 'fallback'

export interface ReasoningEffortGovernedDecision {
  requested: string
  applied: string
  reason: ReasoningEffortDecisionReason
  cap: string
}

/** Cost rank on the user ladder; `none` is 0, unknown values are -1. */
export function reasoningEffortRank(effort: string): number {
  const normalized = String(effort || '').trim().toLowerCase()
  const scaleIndex = (USER_REASONING_EFFORT_SCALE as readonly string[]).indexOf(normalized)

  if (scaleIndex >= 0) {
    return scaleIndex
  }

  return EFFORT_ALIASES[normalized] ?? -1
}

/**
 * The law for one effort pick: `none` (thinking off) is never forced upward,
 * an unrecognized value falls back to the default, and a level above the cap
 * clamps down to it. Every verdict is explainable from `reason` alone.
 */
export function decideReasoningEffort(
  requested: string,
  options: { cap?: null | string; defaultEffort?: null | string } = {}
): ReasoningEffortGovernedDecision {
  const cap = String(options.cap ?? '').trim().toLowerCase()
  const defaultEffort = String(options.defaultEffort || 'medium').trim().toLowerCase()
  const value = String(requested || '').trim().toLowerCase() || defaultEffort

  if (value !== 'none' && reasoningEffortRank(value) < 0) {
    return { applied: defaultEffort, cap, reason: 'fallback', requested }
  }

  const capRank = reasoningEffortRank(cap)

  if (value !== 'none' && capRank > 0 && reasoningEffortRank(value) > capRank) {
    return { applied: cap, cap, reason: 'capped', requested }
  }

  return { applied: value, cap, reason: 'as-requested', requested }
}
