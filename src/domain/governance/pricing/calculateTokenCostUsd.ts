/**
 * Token cost arithmetic.
 *
 * One pure function, shared by every consumer that turns token counts into
 * money: the cost estimator and the session token meter. Keeping the rule in
 * one place is what makes two different surfaces report the same cost.
 *
 * The rules (already used by the cost estimator):
 *
 * - Cached tokens are billed at their own rate and deducted from the input,
 *   so a cached prompt is never billed twice.
 * - A cache rate that the origin does not publish falls back to a share of
 *   the input rate (read: half, write: one and a quarter).
 * - Reasoning tokens are billed as output tokens unless the origin prices
 *   them separately.
 */

import type { TokenPriceRates } from './TokenPricingPort.js';

export type TokenUsageForPricing = {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens?: number;
  readonly cacheWriteTokens?: number;
  readonly reasoningTokens?: number;
};

const CACHE_READ_FALLBACK_RATIO = 0.5;
const CACHE_WRITE_FALLBACK_RATIO = 1.25;

function nonNegative(value: number | undefined): number {
  if (value === undefined || value === null || !Number.isFinite(value) || value < 0) return 0;
  return value;
}

/** Cost of one turn in USD, from the published rates. */
export function calculateTokenCostUsd(rates: TokenPriceRates, usage: TokenUsageForPricing): number {
  const inputTokens = nonNegative(usage.inputTokens);
  const outputTokens = nonNegative(usage.outputTokens);
  const cacheReadTokens = nonNegative(usage.cacheReadTokens);
  const cacheWriteTokens = nonNegative(usage.cacheWriteTokens);
  const reasoningTokens = nonNegative(usage.reasoningTokens);

  const uncachedInputTokens = Math.max(0, inputTokens - cacheReadTokens - cacheWriteTokens);
  const inputCost = (uncachedInputTokens * rates.inputUsdPerMillion) / 1_000_000;

  const outputRate =
    reasoningTokens > 0 && rates.reasoningUsdPerMillion !== null
      ? rates.reasoningUsdPerMillion
      : rates.outputUsdPerMillion;
  const outputCost = ((outputTokens + reasoningTokens) * outputRate) / 1_000_000;

  const cacheReadRate =
    rates.cacheReadUsdPerMillion ?? rates.inputUsdPerMillion * CACHE_READ_FALLBACK_RATIO;
  const cacheReadCost = (cacheReadTokens * cacheReadRate) / 1_000_000;

  const cacheWriteRate =
    rates.cacheWriteUsdPerMillion ?? rates.inputUsdPerMillion * CACHE_WRITE_FALLBACK_RATIO;
  const cacheWriteCost = (cacheWriteTokens * cacheWriteRate) / 1_000_000;

  return Number((inputCost + outputCost + cacheReadCost + cacheWriteCost).toFixed(6));
}
