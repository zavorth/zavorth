import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import { ModelCatalogPricingAdapter } from '../../src/domain/governance/pricing/ModelCatalogPricingAdapter.js';
import { DynamicCostEstimator } from '../../src/domain/governance/pricing/DynamicCostEstimator.js';
import { bindTokenPricingPort, resetTokenPricingRuntime } from '../../src/domain/governance/pricing/TokenPricingRuntime.js';
import { calculateTokenCostUsd } from '../../src/domain/governance/pricing/calculateTokenCostUsd.js';
import type {
  TokenPriceQuote,
  TokenPricingPort,
} from '../../src/domain/governance/pricing/TokenPricingPort.js';
import { ModelPricingSubsystem } from '../../src/domain/governance/infrastructure/self-modification/subsystems/ModelPricingSubsystem.js';
import { ModelPricingSubsystemPricingAdapter } from '../../src/domain/governance/infrastructure/self-modification/subsystems/ModelPricingSubsystemPricingAdapter.js';
import type { ModelDefinition } from '../../src/domain/providers/catalog/DynamicModelCatalogService.js';

function pricedQuote(overrides: Partial<TokenPriceQuote> = {}): TokenPriceQuote {
  return {
    status: 'priced',
    modelId: 'model-1',
    providerId: 'provider-1',
    source: 'test-pricing',
    rates: {
      inputUsdPerMillion: 2,
      outputUsdPerMillion: 10,
      cacheReadUsdPerMillion: 1,
      cacheWriteUsdPerMillion: 2.5,
      reasoningUsdPerMillion: null,
    },
    updatedAt: '2026-11-14T00:00:00.000Z',
    free: false,
    freshness: 'fresh',
    ...overrides,
  };
}

function catalogModel(cost: ModelDefinition['cost'], openWeights = false): ModelDefinition {
  return {
    id: 'model-1',
    name: 'Model One',
    description: 'A model whose metadata must survive a pricing override',
    limit: { context: 200_000, output: 16_000 },
    reasoning: true,
    open_weights: openWeights,
    cost,
    providerId: 'provider-1',
    providerName: 'Provider One',
  };
}

describe('token pricing', () => {
  afterEach(() => {
    resetTokenPricingRuntime();
  });

  it('quotes catalog rates and exposes the catalog freshness', () => {
    const adapter = new ModelCatalogPricingAdapter({
      lookup: () => catalogModel({ input: 2, output: 10, cache_read: 1, cache_write: 2.5 }),
      readHealth: () => ({
        cachePath: 'models.json',
        exists: true,
        ageMs: 1_000,
        version: 'model-catalog-cache/v2',
        current: true,
      }),
    });

    const quote = adapter.quote('model-1', 'provider-1');

    expect(quote.status).toBe('priced');
    expect(quote.rates).toEqual({
      inputUsdPerMillion: 2,
      outputUsdPerMillion: 10,
      cacheReadUsdPerMillion: 1,
      cacheWriteUsdPerMillion: 2.5,
      reasoningUsdPerMillion: null,
    });
    expect(quote.freshness).toBe('fresh');
    expect(adapter.describe?.().status).toBe('ready');
  });

  it('treats an unmetered model as unpriced instead of free', () => {
    const adapter = new ModelCatalogPricingAdapter({
      lookup: () => catalogModel({ input: 0, output: 0 }),
      readHealth: () => ({
        cachePath: 'models.json',
        exists: true,
        ageMs: 1_000,
        version: 'model-catalog-cache/v2',
        current: true,
      }),
    });

    const quote = adapter.quote('model-1', 'provider-1');

    expect(quote.status).toBe('unpriced');
    expect(quote.free).toBe(false);
    expect(quote.rates).toBeNull();
  });

  it('keeps open-weight models free even when their catalog rates are zero', () => {
    const adapter = new ModelCatalogPricingAdapter({
      lookup: () => catalogModel({ input: 0, output: 0 }, true),
      readHealth: () => ({
        cachePath: 'models.json',
        exists: true,
        ageMs: 1_000,
        version: 'model-catalog-cache/v2',
        current: true,
      }),
    });

    const quote = adapter.quote('model-1', 'provider-1');

    expect(quote.status).toBe('priced');
    expect(quote.free).toBe(true);
  });

  it('uses a governed override before the catalog and falls back to the catalog', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-token-pricing-'));
    const persistencePath = path.join(directory, 'model-pricing.json');
    const subsystem = new ModelPricingSubsystem({ persistencePath });
    subsystem.apply({
      operation: 'set',
      providerId: 'provider-1',
      modelId: 'model-1',
      inputPerMillionUsd: 3,
      outputPerMillionUsd: 12,
    });

    const fallback: TokenPricingPort = {
      quote: (modelId, providerId) => pricedQuote({
        modelId,
        providerId: providerId ?? null,
        source: 'catalog-fallback',
      }),
      describe: () => ({
        status: 'ready',
        source: 'catalog-fallback',
        freshness: 'fresh',
        updatedAt: null,
      }),
    };
    const adapter = new ModelPricingSubsystemPricingAdapter(subsystem, fallback);

    expect(adapter.quote('model-1', 'provider-1')).toMatchObject({
      status: 'priced',
      source: 'user_override',
      rates: {
        inputUsdPerMillion: 3,
        outputUsdPerMillion: 12,
      },
    });
    expect(adapter.quote('other-model', 'provider-1')).toMatchObject({
      status: 'priced',
      source: 'catalog-fallback',
    });

    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('reports an unknown model as unpriced and not free in the cost estimator', () => {
    const pricing: TokenPricingPort = {
      quote: (modelId, providerId) => ({
        status: 'unpriced',
        modelId,
        providerId: providerId ?? null,
        source: 'missing-price',
        rates: null,
        updatedAt: null,
        free: false,
        freshness: 'unknown',
      }),
    };
    bindTokenPricingPort(pricing);

    const result = DynamicCostEstimator.calculate({
      modelId: 'unknown-model',
      inputTokens: 1_000,
      outputTokens: 100,
    });

    expect(result.priced).toBe(false);
    expect(result.isFree).toBe(false);
    expect(result.totalCostUsd).toBeNull();
    expect(result.rates).toEqual({
      input: 0,
      output: 0,
    });
    expect(result.pricingSource).toBe('missing-price');
  });

  it('prices canonical categories directly without deducting cache from input', () => {
    const cost = calculateTokenCostUsd(
      {
        inputUsdPerMillion: 2,
        outputUsdPerMillion: 10,
        cacheReadUsdPerMillion: 1,
        cacheWriteUsdPerMillion: 2.5,
        reasoningUsdPerMillion: null,
      },
      {
        inputTokens: 1_000,
        outputTokens: 0,
        cacheReadTokens: 500,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
      },
    );

    expect(cost).toBeCloseTo(0.0025);
  });

  it('prices reasoning separately or at the output rate when no reasoning rate is published', () => {
    const separatelyPriced = calculateTokenCostUsd(
      {
        inputUsdPerMillion: 2,
        outputUsdPerMillion: 10,
        cacheReadUsdPerMillion: null,
        cacheWriteUsdPerMillion: null,
        reasoningUsdPerMillion: 20,
      },
      {
        inputTokens: 0,
        outputTokens: 1_000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 1_000,
      },
    );
    const outputRateFallback = calculateTokenCostUsd(
      {
        inputUsdPerMillion: 2,
        outputUsdPerMillion: 10,
        cacheReadUsdPerMillion: null,
        cacheWriteUsdPerMillion: null,
        reasoningUsdPerMillion: null,
      },
      {
        inputTokens: 0,
        outputTokens: 1_000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 1_000,
      },
    );

    expect(separatelyPriced).toBeCloseTo(0.03);
    expect(outputRateFallback).toBeCloseTo(0.02);
  });

  it('returns unknown instead of applying a cache fallback ratio', () => {
    const cost = calculateTokenCostUsd(
      {
        inputUsdPerMillion: 2,
        outputUsdPerMillion: 10,
        cacheReadUsdPerMillion: null,
        cacheWriteUsdPerMillion: null,
        reasoningUsdPerMillion: null,
      },
      {
        inputTokens: 1_000_000,
        outputTokens: 0,
        cacheReadTokens: 1_000_000,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
      },
    );

    expect(cost).toBeNull();
  });

  it('reports an unknown dynamic cost when a used cache category is unpriced', () => {
    bindTokenPricingPort({
      quote: (modelId, providerId) => pricedQuote({
        modelId,
        providerId: providerId ?? null,
        rates: {
          inputUsdPerMillion: 2,
          outputUsdPerMillion: 10,
          cacheReadUsdPerMillion: null,
          cacheWriteUsdPerMillion: null,
          reasoningUsdPerMillion: null,
        },
      }),
    });

    const result = DynamicCostEstimator.calculate({
      modelId: 'model-1',
      inputTokens: 1_000,
      outputTokens: 100,
      cacheReadTokens: 500,
    });

    expect(result.priced).toBe(true);
    expect(result.isFree).toBe(false);
    expect(result.totalCostUsd).toBeNull();
    expect(result.rates.cache_read).toBeUndefined();
  });
});
