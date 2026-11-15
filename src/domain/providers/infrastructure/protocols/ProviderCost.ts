import {
  normalizeTokenUsage,
  type TokenUsage,
} from '../../domain/ports/TokenUsage.js';

export type { TokenUsage } from '../../domain/ports/TokenUsage.js';

/** Per-million-token USD prices for one provider. Cache fields price cache tokens separately. */
export interface TokenUnitPrices {
  readonly inputPerMillionUsd?: number;
  readonly outputPerMillionUsd?: number;
  readonly cacheReadPerMillionUsd?: number;
  readonly cacheWritePerMillionUsd?: number;
  /** Price of reasoning tokens when the provider publishes a separate rate. */
  readonly reasoningPerMillionUsd?: number;
}

/** USD cost breakdown. `total` equals the sum of all five exclusive categories. */
export interface UsageCostBreakdown {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly reasoning: number;
  readonly total: number;
}

function publishedRate(value: number | undefined): number | null {
  if (value === undefined || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

function perMillionCost(tokens: number, rate: number): number {
  const safeTokens = Number.isFinite(tokens) && tokens > 0 ? tokens : 0;
  return (safeTokens / 1_000_000) * rate;
}

/**
 * Builds the cost breakdown for a provider call.
 *
 * Usage categories are already exclusive: input is uncached prompt, output is
 * non-reasoning generation, and cache/reasoning are separate categories.
 * Returns null when a used category has no published rate, so callers can
 * distinguish "free" from "unpriced" without inventing numbers.
 */
export function buildUsageCostBreakdown(
  usage: TokenUsage | undefined,
  prices: TokenUnitPrices | undefined,
): UsageCostBreakdown | null {
  if (!usage || !prices) {
    return null;
  }

  const canonical = normalizeTokenUsage(usage);
  const inputRate = publishedRate(prices.inputPerMillionUsd);
  const outputRate = publishedRate(prices.outputPerMillionUsd);
  const cacheReadRate = publishedRate(prices.cacheReadPerMillionUsd);
  const cacheWriteRate = publishedRate(prices.cacheWritePerMillionUsd);
  const reasoningRate = publishedRate(prices.reasoningPerMillionUsd) ?? outputRate;

  if (
    (canonical.input > 0 && inputRate === null)
    || (canonical.output > 0 && outputRate === null)
    || (canonical.cacheRead !== undefined && canonical.cacheRead > 0 && cacheReadRate === null)
    || (canonical.cacheWrite !== undefined && canonical.cacheWrite > 0 && cacheWriteRate === null)
    || (canonical.reasoning !== undefined && canonical.reasoning > 0 && reasoningRate === null)
  ) {
    return null;
  }

  if (
    inputRate === null
    && outputRate === null
    && cacheReadRate === null
    && cacheWriteRate === null
    && reasoningRate === null
  ) {
    return null;
  }

  const resolved = {
    input: inputRate === null ? 0 : perMillionCost(canonical.input, inputRate),
    output: outputRate === null ? 0 : perMillionCost(canonical.output, outputRate),
    cacheRead: cacheReadRate === null
      ? 0
      : perMillionCost(canonical.cacheRead ?? 0, cacheReadRate),
    cacheWrite: cacheWriteRate === null
      ? 0
      : perMillionCost(canonical.cacheWrite ?? 0, cacheWriteRate),
    reasoning: reasoningRate === null
      ? 0
      : perMillionCost(canonical.reasoning ?? 0, reasoningRate),
  };
  const total = Math.round(
    (resolved.input
      + resolved.output
      + resolved.cacheRead
      + resolved.cacheWrite
      + resolved.reasoning)
      * 1_000_000,
  ) / 1_000_000;

  return { ...resolved, total };
}

/**
 * Total USD cost for a provider call, or null when pricing is unavailable.
 * `estimatedCostUsd` in ProviderMetrics stays a plain number; use
 * buildUsageCostBreakdown for components.
 */
export function estimateUsageCostUsd(
  usage: TokenUsage | undefined,
  prices: TokenUnitPrices | undefined,
): number | null {
  return buildUsageCostBreakdown(usage, prices)?.total ?? null;
}
