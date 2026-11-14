/**
 * Dynamic Token Cost Estimator.
 * Calculates exact token-based costs from dynamic model schemas without hardcoded tables.
 *
 * The rates come from the pricing port (the governed pricing subsystem, and
 * the model catalog behind it). The result says whether the price was
 * **known**: an unpriced model yields a zero cost for compatibility, but
 * `priced: false` — the difference between "free" and "unknown" is never
 * lost.
 */

import { logger } from '../../../logger.js';
import {
  DynamicModelCatalogService,
  type ModelCost,
  type ModelDefinition,
} from '../../providers/catalog/DynamicModelCatalogService.js';
import { resolveTokenPricingPort } from './TokenPricingRuntime.js';
import { calculateTokenCostUsd } from './calculateTokenCostUsd.js';
import type { TokenPriceFreshness, TokenPriceRates } from './TokenPricingPort.js';

export interface CostCalculationParams {
  modelId: string;
  providerId?: string;
  inputTokens: number;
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
  rates: ModelCost;
  totalCostUsd: number;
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
  cache_read: 0,
  cache_write: 0,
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
    cache_read: rates.cacheReadUsdPerMillion ?? undefined,
    cache_write: rates.cacheWriteUsdPerMillion ?? undefined,
  };
}

export class DynamicCostEstimator {
  /** Calculates token cost in USD for a given model and token counts. */
  static calculate(params: CostCalculationParams): CostCalculationResult {
    const model = readCatalogModel(params.modelId, params.providerId);
    const providerName = model?.providerName || params.providerId || 'Unknown Provider';

    const quote = resolveTokenPricingPort().quote(params.modelId, params.providerId ?? null);
    const baseRates = quote.rates ? quoteRates(quote.rates) : ZERO_RATES;

    const effectiveRates: ModelCost = {
      input: params.pricingOverrides?.input ?? baseRates.input,
      output: params.pricingOverrides?.output ?? baseRates.output,
      cache_read: params.pricingOverrides?.cache_read ?? baseRates.cache_read ?? 0,
      cache_write: params.pricingOverrides?.cache_write ?? baseRates.cache_write ?? 0,
    };

    const inputTokens = Math.max(0, params.inputTokens || 0);
    const outputTokens = Math.max(0, params.outputTokens || 0);
    const cacheReadTokens = Math.max(0, params.cacheReadTokens || 0);
    const cacheWriteTokens = Math.max(0, params.cacheWriteTokens || 0);
    const reasoningTokens = Math.max(0, params.reasoningTokens || 0);

    // The caller supplied the rates: the price is known by definition.
    const priced = quote.status === 'priced' || params.pricingOverrides !== undefined;
    const isFree =
      quote.free ||
      (params.pricingOverrides !== undefined &&
        effectiveRates.input === 0 &&
        effectiveRates.output === 0);

    let totalCostUsd = 0;
    if (priced && !isFree) {
      totalCostUsd = calculateTokenCostUsd(
        {
          inputUsdPerMillion: effectiveRates.input,
          outputUsdPerMillion: effectiveRates.output,
          cacheReadUsdPerMillion:
            params.pricingOverrides?.cache_read ?? quote.rates?.cacheReadUsdPerMillion ?? null,
          cacheWriteUsdPerMillion:
            params.pricingOverrides?.cache_write ?? quote.rates?.cacheWriteUsdPerMillion ?? null,
          reasoningUsdPerMillion: quote.rates?.reasoningUsdPerMillion ?? null,
        },
        {
          inputTokens,
          outputTokens,
          cacheReadTokens,
          cacheWriteTokens,
          reasoningTokens,
        },
      );
    }

    return {
      modelId: params.modelId,
      providerName,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      rates: effectiveRates,
      totalCostUsd,
      isFree,
      priced,
      pricingSource: params.pricingOverrides !== undefined ? 'caller-override' : quote.source,
      pricingFreshness: quote.freshness,
    };
  }

  /** Helper to estimate numeric USD cost directly. */
  static estimateCost(
    modelId: string,
    tokens: {
      inputTokens?: number;
      outputTokens?: number;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      cacheWriteTokens?: number;
    } = {},
  ): number {
    return this.calculate({
      modelId,
      inputTokens: tokens.inputTokens || 0,
      outputTokens: (tokens.outputTokens || 0) + (tokens.reasoningTokens || 0),
      cacheReadTokens: tokens.cacheReadTokens || 0,
      cacheWriteTokens: tokens.cacheWriteTokens || 0,
    }).totalCostUsd;
  }

  /** Helper to format USD cost string (e.g. $0.0042 or $0.00). */
  static formatUsd(amount: number): string {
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
