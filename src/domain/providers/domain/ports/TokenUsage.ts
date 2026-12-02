/**
 * Canonical provider token usage.
 *
 * The five categories are mutually exclusive:
 * - `input` is the uncached prompt;
 * - `output` is generated, non-reasoning output;
 * - `cacheRead` and `cacheWrite` are separate prompt categories; and
 * - `reasoning` is generated reasoning output.
 *
 * Provider adapters must normalize their wire formats to these semantics
 * before usage crosses the provider boundary. Optional categories mean that
 * a provider did not report that category; they count as zero when totaled.
 */

/** Canonical token categories used throughout provider responses and pricing. */
export interface TokenUsage {
  readonly input: number;
  readonly output: number;
  readonly cacheRead?: number;
  readonly cacheWrite?: number;
  readonly reasoning?: number;
}

/** Normalize one provider-reported count to a finite, nonnegative number. */
export function normalizeTokenCount(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value;
}

/**
 * Normalize usage without changing which optional categories were reported.
 * Invalid counts become zero instead of leaking negative, NaN, or infinity.
 */
export function normalizeTokenUsage(usage: TokenUsage): TokenUsage {
  return {
    input: normalizeTokenCount(usage.input),
    output: normalizeTokenCount(usage.output),
    ...(usage.cacheRead !== undefined
      ? { cacheRead: normalizeTokenCount(usage.cacheRead) }
      : {}),
    ...(usage.cacheWrite !== undefined
      ? { cacheWrite: normalizeTokenCount(usage.cacheWrite) }
      : {}),
    ...(usage.reasoning !== undefined
      ? { reasoning: normalizeTokenCount(usage.reasoning) }
      : {}),
  };
}

/** Sum all five mutually exclusive token categories. */
export function totalTokenCount(usage: TokenUsage): number {
  const normalized = normalizeTokenUsage(usage);
  return normalized.input
    + normalized.output
    + (normalized.cacheRead ?? 0)
    + (normalized.cacheWrite ?? 0)
    + (normalized.reasoning ?? 0);
}

/**
 * Convert an aggregate provider count into its exclusive remainder.
 * For example, OpenAI completion tokens include reasoning tokens.
 */
export function exclusiveTokenCount(total: number, included: number): number {
  return Math.max(
    0,
    normalizeTokenCount(total) - normalizeTokenCount(included),
  );
}
