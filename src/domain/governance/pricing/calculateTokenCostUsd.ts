/**
 * Token cost arithmetic.
 *
 * One pure function, shared by every consumer that turns token counts into
 * money: the cost estimator and the session token meter. Keeping the rule in
 * one place is what makes two different surfaces report the same cost.
 *
 * The token categories are mutually exclusive:
 * - input is the uncached prompt and is priced directly;
 * - output is non-reasoning generated output and is priced directly;
 * - reasoning is priced separately when published, otherwise at the output rate;
 * - cache reads and cache writes are priced at their published cache rates.
 *
 * A used cache category without a published rate makes the full cost unknown.
 */

import { normalizeTokenUsage } from '../../providers/domain/ports/TokenUsage.js';
import type { TokenPriceRates } from './TokenPricingPort.js';

export type TokenUsageForPricing = {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens?: number;
  readonly cacheWriteTokens?: number;
  readonly reasoningTokens?: number;
};

/**
 * Cost of one turn in USD from the published rates, or null when a used cache
 * category has no published cache rate.
 */
export function calculateTokenCostUsd(
  rates: TokenPriceRates,
  usage: TokenUsageForPricing,
): number | null {
  const canonical = normalizeTokenUsage({
    input: usage.inputTokens,
    output: usage.outputTokens,
    cacheRead: usage.cacheReadTokens,
    cacheWrite: usage.cacheWriteTokens,
    reasoning: usage.reasoningTokens,
  });
  const cacheReadTokens = canonical.cacheRead ?? 0;
  const cacheWriteTokens = canonical.cacheWrite ?? 0;
  const cacheReadRate = rates.cacheReadUsdPerMillion;
  const cacheWriteRate = rates.cacheWriteUsdPerMillion;

  if (cacheReadTokens > 0 && cacheReadRate === null) {
    return null;
  }
  if (cacheWriteTokens > 0 && cacheWriteRate === null) {
    return null;
  }

  const inputCost = (canonical.input * rates.inputUsdPerMillion) / 1_000_000;
  const outputCost = (canonical.output * rates.outputUsdPerMillion) / 1_000_000;
  const reasoningRate = rates.reasoningUsdPerMillion ?? rates.outputUsdPerMillion;
  const reasoningCost = ((canonical.reasoning ?? 0) * reasoningRate) / 1_000_000;
  const cacheReadCost = cacheReadRate === null
    ? 0
    : (cacheReadTokens * cacheReadRate) / 1_000_000;
  const cacheWriteCost = cacheWriteRate === null
    ? 0
    : (cacheWriteTokens * cacheWriteRate) / 1_000_000;

  return Number(
    (inputCost + outputCost + reasoningCost + cacheReadCost + cacheWriteCost).toFixed(6),
  );
}
