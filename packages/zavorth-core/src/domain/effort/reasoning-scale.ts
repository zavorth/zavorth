/**
 * The reasoning SCALE that providers and users talk about.
 *
 * The scale is a separate concept from the Zavorth effort ladder and from the
 * provider reasoning-effort vocabulary: it is the ordered list of "how hard
 * should the model think" values that a user may request and that a host may
 * cap. Keeping it apart avoids collapsing three different questions into one
 * enum.
 */
export type ProviderReasoningScale =
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'ultra';

/** Why a reasoning scale decision landed on the value it did. */
export type ReasoningScaleDecisionReason = 'as-requested' | 'capped' | 'fallback';

/** The outcome of resolving a requested reasoning scale. */
export interface ReasoningScaleDecision {
  /** The normalised request, or `null` when the request was not understood. */
  readonly requested: ProviderReasoningScale | null;
  /** The scale that should actually be used. */
  readonly scale: ProviderReasoningScale;
  /** Why that scale was chosen. */
  readonly reason: ReasoningScaleDecisionReason;
  /** The ceiling that was applied, when the decision was capped. */
  readonly cap: ProviderReasoningScale;
}

/** Every reasoning scale value, ordered from the weakest to the strongest. */
export const REASONING_SCALE_ORDER: readonly ProviderReasoningScale[] = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultra',
];

/** The reasoning scale used when a request cannot be understood. */
export const DEFAULT_REASONING_SCALE: ProviderReasoningScale = 'medium';

/** The default ceiling applied to a reasoning scale request. */
export const DEFAULT_REASONING_SCALE_CAP: ProviderReasoningScale = 'ultra';

/**
 * Returns the position of a reasoning scale value in the ordered scale.
 *
 * @param scale - The scale value to rank.
 * @returns The zero-based position of the value, `0` when it is unknown.
 */
export function rankReasoningScale(scale: ProviderReasoningScale): number {
  const index = REASONING_SCALE_ORDER.indexOf(scale);
  return index === -1 ? 0 : index;
}

/**
 * Normalises a raw reasoning request into a scale value.
 *
 * @param input - The raw value coming from a caller.
 * @returns The scale value, or `null` when the value is not part of the scale.
 */
function parseReasoningScale(input: string | null | undefined): ProviderReasoningScale | null {
  if (typeof input !== 'string') {
    return null;
  }
  const key = input.trim().toLowerCase().replace(/[_-]/g, '');
  return REASONING_SCALE_ORDER.find((scale) => scale === key) ?? null;
}

/**
 * Decides which reasoning scale should be used for a request.
 *
 * The rules are:
 * - an unknown request falls back to {@link DEFAULT_REASONING_SCALE};
 * - a request above the cap is lowered to the cap;
 * - every other request is honoured as it was asked for.
 *
 * `none` is never raised: a request for no reasoning at all stays `none`,
 * even when the cap sits above it.
 *
 * @param input - The raw reasoning request.
 * @param cap - The ceiling that may lower the request.
 * @returns The decision describing the scale to use and why.
 */
export function decideReasoningScale(
  input: string | null | undefined,
  cap: ProviderReasoningScale = DEFAULT_REASONING_SCALE_CAP,
): ReasoningScaleDecision {
  const requested = parseReasoningScale(input);

  if (requested === null) {
    const fallback =
      rankReasoningScale(DEFAULT_REASONING_SCALE) <= rankReasoningScale(cap)
        ? DEFAULT_REASONING_SCALE
        : cap;
    return { requested: null, scale: fallback, reason: 'fallback', cap };
  }

  if (requested === 'none') {
    return { requested, scale: 'none', reason: 'as-requested', cap };
  }

  if (rankReasoningScale(requested) > rankReasoningScale(cap)) {
    return { requested, scale: cap, reason: 'capped', cap };
  }

  return { requested, scale: requested, reason: 'as-requested', cap };
}
