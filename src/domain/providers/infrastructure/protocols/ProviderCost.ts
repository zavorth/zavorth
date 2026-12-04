/** Token usage for one completed provider call. */
export interface TokenUsage {
  readonly input: number;
  readonly output: number;
  readonly cacheRead?: number;
  readonly cacheWrite?: number;
  readonly reasoning?: number;
}

/** Per-million-token USD prices for one provider. Cache fields price cache tokens separately. */
export interface TokenUnitPrices {
  readonly inputPerMillionUsd?: number;
  readonly outputPerMillionUsd?: number;
  readonly cacheReadPerMillionUsd?: number;
  readonly cacheWritePerMillionUsd?: number;
}

/** USD cost breakdown. `total` equals the sum of populated components, rounded to micro-dollars. */
export interface UsageCostBreakdown {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly total: number;
}

function perMillionCost(tokens: number, perMillionUsd: number | undefined): number | null {
  if (perMillionUsd === undefined) {
    return null;
  }
  const safeTokens = Number.isFinite(tokens) && tokens > 0 ? tokens : 0;
  return (safeTokens / 1_000_000) * perMillionUsd;
}

/**
 * Builds the cost breakdown for a provider call. Returns null when pricing is
 * absent so callers can distinguish "free" from "unpriced" without inventing numbers.
 */
export function buildUsageCostBreakdown(
  usage: TokenUsage | undefined,
  prices: TokenUnitPrices | undefined,
): UsageCostBreakdown | null {
  if (!usage || !prices) {
    return null;
  }
  const components = {
    input: perMillionCost(usage.input, prices.inputPerMillionUsd),
    output: perMillionCost(usage.output, prices.outputPerMillionUsd),
    cacheRead: perMillionCost(usage.cacheRead ?? 0, prices.cacheReadPerMillionUsd),
    cacheWrite: perMillionCost(usage.cacheWrite ?? 0, prices.cacheWritePerMillionUsd),
  };
  const values = Object.values(components);
  if (values.every((value) => value === null)) {
    return null;
  }
  const resolved = {
    input: components.input ?? 0,
    output: components.output ?? 0,
    cacheRead: components.cacheRead ?? 0,
    cacheWrite: components.cacheWrite ?? 0,
  };
  const total =
    Math.round((resolved.input + resolved.output + resolved.cacheRead + resolved.cacheWrite) * 1_000_000) / 1_000_000;
  return { ...resolved, total };
}

/**
 * Total USD cost for a provider call, or null when pricing is unavailable.
 * `estimatedCostUsd` in ProviderMetrics stays a plain number; use buildUsageCostBreakdown for components.
 */
export function estimateUsageCostUsd(
  usage: TokenUsage | undefined,
  prices: TokenUnitPrices | undefined,
): number | null {
  return buildUsageCostBreakdown(usage, prices)?.total ?? null;
}
