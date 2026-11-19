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
import type { TokenPriceFreshness } from './TokenPricingPort.js';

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

function readCatalogModel(modelId: string, providerId?: string): ModelDefinition | null {
  try {
    return DynamicModelCatalogService.getModel(modelId, providerId);
  } catch (error) {
    logger.warn(`Dynamic cost estimator could not read model '${modelId}' from the catalog.`, error);
    return null;
  }
}

function overrideRate(value: number | undefined, field: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Dynamic cost estimator received an invalid '${field}' pricing override.`);
  }
  return value;
}

function categoryCost(tokens: number, rate: number | undefined): number | null {
  if (tokens === 0) return 0;
  if (rate === undefined) return null;
  return (tokens * rate) / 1_000_000;
}

export class DynamicCostEstimator {
  /** Calculates token cost in USD for a given model and token counts. */
  static calculate(params: CostCalculationParams): CostCalculationResult {
    const model = readCatalogModel(params.modelId, params.providerId);
    const providerName = model?.providerName || params.providerId || 'Unknown Provider';

    const quote = resolveTokenPricingPort().quote(params.modelId, params.providerId ?? null);
    const hasPublishedQuote = quote.status === 'priced' && quote.rates !== null;

    const inputOverride = overrideRate(params.pricingOverrides?.input, 'input');
    const outputOverride = overrideRate(params.pricingOverrides?.output, 'output');
    const cacheReadOverride = overrideRate(params.pricingOverrides?.cache_read, 'cache_read');
    const cacheWriteOverride = overrideRate(params.pricingOverrides?.cache_write, 'cache_write');
    const reasoningOverride = overrideRate(params.pricingOverrides?.reasoning, 'reasoning');

    const inputRate = inputOverride ?? quote.rates?.inputUsdPerMillion;
    const outputRate = outputOverride ?? quote.rates?.outputUsdPerMillion;
    const cacheReadRate = cacheReadOverride
      ?? quote.rates?.cacheReadUsdPerMillion
      ?? undefined;
    const cacheWriteRate = cacheWriteOverride
      ?? quote.rates?.cacheWriteUsdPerMillion
      ?? undefined;
    const reasoningRate = reasoningOverride
      ?? quote.rates?.reasoningUsdPerMillion
      ?? outputRate;

    const inputTokens = normalizeTokenCount(params.inputTokens);
    const outputTokens = normalizeTokenCount(params.outputTokens);
    const cacheReadTokens = normalizeTokenCount(params.cacheReadTokens);
    const cacheWriteTokens = normalizeTokenCount(params.cacheWriteTokens);
    const reasoningTokens = normalizeTokenCount(params.reasoningTokens);

    const effectiveRates: ModelCost = {
      input: inputRate ?? 0,
      output: outputRate ?? 0,
      ...(cacheReadRate !== undefined ? { cache_read: cacheReadRate } : {}),
      ...(cacheWriteRate !== undefined ? { cache_write: cacheWriteRate } : {}),
      ...(reasoningRate !== undefined ? { reasoning: reasoningRate } : {}),
    };

    const priced = quote.free || hasPublishedQuote || params.pricingOverrides !== undefined;
    let isFree = quote.free;
    let totalCostUsd: number | null = null;

    if (quote.free) {
      totalCostUsd = 0;
    } else if (priced) {
      const inputCost = categoryCost(inputTokens, inputRate);
      const outputCost = categoryCost(outputTokens, outputRate);
      const cacheReadCost = categoryCost(cacheReadTokens, cacheReadRate);
      const cacheWriteCost = categoryCost(cacheWriteTokens, cacheWriteRate);
      const reasoningCost = categoryCost(reasoningTokens, reasoningRate);
      if (
        inputCost !== null
        && outputCost !== null
        && cacheReadCost !== null
        && cacheWriteCost !== null
        && reasoningCost !== null
      ) {
        totalCostUsd = Number(
          (inputCost + outputCost + cacheReadCost + cacheWriteCost + reasoningCost).toFixed(6),
        );
      }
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
