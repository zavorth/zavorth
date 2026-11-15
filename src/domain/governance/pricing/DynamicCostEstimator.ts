/**
 * Dynamic Token Cost Estimator.
 * Calculates exact token-based costs from dynamic model schemas without hardcoded tables.
 *
 * The rates come from the pricing port (the governed pricing subsystem, and
 * the model catalog behind it). The result says whether the price was
 * **known**: an unpriced model or an unpriced used cache category yields a
 * null cost, never a zero that pretends to be free.
 */

import { logger } from '../../../logger.js';
import {
  DynamicModelCatalogService,
  type ModelCost,
  type ModelDefinition,
} from '../../providers/catalog/DynamicModelCatalogService.js';
import { normalizeTokenCount } from '../../providers/domain/ports/TokenUsage.js';
import { resolveTokenPricingPort } from './TokenPricingRuntime.js';
import { calculateTokenCostUsd } from './calculateTokenCostUsd.js';
import type { TokenPriceFreshness, TokenPriceRates } from './TokenPricingPort.js';

export interface CostCalculationParams {
  modelId: string;
  providerId?: string;
  /** Uncached prompt tokens. */
  inputTokens: number;
  /** Generated, non-reasoning output tokens. */
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  pricingOverrides?: Partial<ModelCost>;
}

export interface CostCalculationResult {
  modelId: string;
  providerName: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  rates: ModelCost;
  /** Null when the full cost is unknown. */
  totalCostUsd: number | null;
  isFree: boolean;
  /** Whether a price was published for this model (false means unknown). */
  priced: boolean;
  /** Where the rates came from (`model-catalog`, `user_override`, ...). */
  pricingSource: string;
  /** Whether the pricing source was current when it was read. */
  pricingFreshness: TokenPriceFreshness;
}

const ZERO_RATES: ModelCost = {
  input: 0,
  output: 0,
};

function readCatalogModel(modelId: string, providerId?: string): ModelDefinition | null {
  try {
    return DynamicModelCatalogService.getModel(modelId, providerId);
  } catch (error) {
    logger.warn(`Dynamic cost estimator could not read model '${modelId}' from the catalog.`, error);
    return null;
  }
}

function quoteRates(rates: TokenPriceRates): ModelCost {
  return {
    input: rates.inputUsdPerMillion,
    output: rates.outputUsdPerMillion,
    ...(rates.cacheReadUsdPerMillion !== null
      ? { cache_read: rates.cacheReadUsdPerMillion }
      : {}),
    ...(rates.cacheWriteUsdPerMillion !== null
      ? { cache_write: rates.cacheWriteUsdPerMillion }
      : {}),
    ...(rates.reasoningUsdPerMillion !== null
      ? { reasoning: rates.reasoningUsdPerMillion }
      : {}),
  };
}

export class DynamicCostEstimator {
  /** Calculates token cost in USD for a given model and token counts. */
  static calculate(params: CostCalculationParams): CostCalculationResult {
    const model = readCatalogModel(params.modelId, params.providerId);
    const providerName = model?.providerName || params.providerId || 'Unknown Provider';

    const quote = resolveTokenPricingPort().quote(params.modelId, params.providerId ?? null);
    const baseRates = quote.rates ? quoteRates(quote.rates) : ZERO_RATES;

    const inputRate = params.pricingOverrides?.input ?? baseRates.input;
    const outputRate = params.pricingOverrides?.output ?? baseRates.output;
    const cacheReadRate = params.pricingOverrides?.cache_read
      ?? quote.rates?.cacheReadUsdPerMillion
      ?? undefined;
    const cacheWriteRate = params.pricingOverrides?.cache_write
      ?? quote.rates?.cacheWriteUsdPerMillion
      ?? undefined;
    const reasoningRate = params.pricingOverrides?.reasoning
      ?? quote.rates?.reasoningUsdPerMillion
      ?? undefined;
    const effectiveRates: ModelCost = {
      input: inputRate,
      output: outputRate,
      ...(cacheReadRate !== undefined ? { cache_read: cacheReadRate } : {}),
      ...(cacheWriteRate !== undefined ? { cache_write: cacheWriteRate } : {}),
      ...(reasoningRate !== undefined ? { reasoning: reasoningRate } : {}),
    };

    const inputTokens = normalizeTokenCount(params.inputTokens);
    const outputTokens = normalizeTokenCount(params.outputTokens);
    const cacheReadTokens = normalizeTokenCount(params.cacheReadTokens);
    const cacheWriteTokens = normalizeTokenCount(params.cacheWriteTokens);
    const reasoningTokens = normalizeTokenCount(params.reasoningTokens);

    const hasPublishedQuote = quote.status === 'priced' && quote.rates !== null;
    const priced = quote.free || hasPublishedQuote || params.pricingOverrides !== undefined;
    let isFree = quote.free;

    let totalCostUsd: number | null = null;
    if (quote.free) {
      totalCostUsd = 0;
    } else if (priced) {
      totalCostUsd = calculateTokenCostUsd(
        {
          inputUsdPerMillion: effectiveRates.input,
          outputUsdPerMillion: effectiveRates.output,
          cacheReadUsdPerMillion: cacheReadRate ?? null,
          cacheWriteUsdPerMillion: cacheWriteRate ?? null,
          reasoningUsdPerMillion: reasoningRate ?? null,
        },
        {
          inputTokens,
          outputTokens,
          cacheReadTokens,
          cacheWriteTokens,
          reasoningTokens,
        },
      );
      isFree = params.pricingOverrides !== undefined
        && inputRate === 0
        && outputRate === 0
        && cacheReadTokens === 0
        && cacheWriteTokens === 0
        && reasoningTokens === 0;
    }

    return {
      modelId: params.modelId,
      providerName,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      rates: effectiveRates,
      totalCostUsd,
      isFree,
      priced,
      pricingSource: params.pricingOverrides !== undefined ? 'caller-override' : quote.source,
      pricingFreshness: quote.freshness,
    };
  }

  /** Helper to estimate numeric USD cost directly, or null when unknown. */
  static estimateCost(
    modelId: string,
    tokens: {
      inputTokens?: number;
      outputTokens?: number;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      cacheWriteTokens?: number;
    } = {},
  ): number | null {
    return this.calculate({
      modelId,
      inputTokens: tokens.inputTokens || 0,
      outputTokens: tokens.outputTokens || 0,
      reasoningTokens: tokens.reasoningTokens || 0,
      cacheReadTokens: tokens.cacheReadTokens || 0,
      cacheWriteTokens: tokens.cacheWriteTokens || 0,
    }).totalCostUsd;
  }

  /** Helper to format USD cost string (e.g. $0.0042 or $0.00). */
  static formatUsd(amount: number | null): string {
    if (amount === null) return 'Unknown';
    if (amount <= 0) return '$0.00';
    if (amount < 0.01) return `$${amount.toFixed(4)}`;
    return `$${amount.toFixed(2)}`;
  }

  /** Canonical rough token estimation from text characters (~4 chars per token). */
  static estimateTextTokens(text?: string | null): number {
    if (!text || typeof text !== 'string') return 0;
    return Math.ceil(text.length / 4);
  }
}

/** Standalone canonical token estimator function. */
export function estimateTextTokens(text?: string | null): number {
  return DynamicCostEstimator.estimateTextTokens(text);
}
