import { afterEach, describe, expect, it } from '@jest/globals';
import { DynamicCostEstimator } from '../../src/domain/governance/pricing/DynamicCostEstimator.js';
import {
  bindTokenPricingPort,
  resetTokenPricingRuntime,
} from '../../src/domain/governance/pricing/TokenPricingRuntime.js';
import type {
  TokenPriceQuote,
  TokenPricingPort,
} from '../../src/domain/governance/pricing/TokenPricingPort.js';

function quote(overrides: Partial<TokenPriceQuote> = {}): TokenPriceQuote {
  return {
    status: 'priced',
    modelId: 'test-model',
    providerId: null,
    source: 'test-pricing',
    rates: {
      inputUsdPerMillion: 3,
      outputUsdPerMillion: 15,
      cacheReadUsdPerMillion: null,
      cacheWriteUsdPerMillion: null,
      reasoningUsdPerMillion: null,
    },
    updatedAt: '2026-11-15T00:00:00.000Z',
    free: false,
    freshness: 'fresh',
    ...overrides,
  };
}

function bindQuote(quoteValue: TokenPriceQuote): void {
  const pricing: TokenPricingPort = {
    quote: (modelId, providerId) => quote({
      ...quoteValue,
      modelId,
      providerId: providerId ?? null,
    }),
  };
  bindTokenPricingPort(pricing);
}

describe('DynamicCostEstimator', () => {
  afterEach(() => {
    resetTokenPricingRuntime();
  });

  it('should calculate exact token costs for cloud models', () => {
    bindQuote(quote());

    const result = DynamicCostEstimator.calculate({
      modelId: 'test-model',
      inputTokens: 10_000,
      outputTokens: 2_000,
    });

    expect(result.isFree).toBe(false);
    expect(result.totalCostUsd).not.toBeNull();
    expect(result.totalCostUsd).toBeGreaterThan(0);
    expect(result.totalCostUsd).toBeCloseTo(0.06, 2);
  });

  it('should calculate zero cost for local / open-weights models', () => {
    bindQuote(quote({
      free: true,
      rates: {
        inputUsdPerMillion: 0,
        outputUsdPerMillion: 0,
        cacheReadUsdPerMillion: null,
        cacheWriteUsdPerMillion: null,
        reasoningUsdPerMillion: null,
      },
    }));

    const result = DynamicCostEstimator.calculate({
      modelId: 'test-model',
      inputTokens: 50_000,
      outputTokens: 10_000,
    });

    expect(result.isFree).toBe(true);
    expect(result.totalCostUsd).toBe(0);
    expect(DynamicCostEstimator.formatUsd(result.totalCostUsd)).toBe('$0.00');
  });

  it('prices reasoning separately without folding it into output', () => {
    bindQuote(quote({
      rates: {
        inputUsdPerMillion: 3,
        outputUsdPerMillion: 15,
        cacheReadUsdPerMillion: null,
        cacheWriteUsdPerMillion: null,
        reasoningUsdPerMillion: 20,
      },
    }));

    const result = DynamicCostEstimator.calculate({
      modelId: 'test-model',
      inputTokens: 0,
      outputTokens: 1_000,
      reasoningTokens: 1_000,
    });

    expect(result.outputTokens).toBe(1_000);
    expect(result.reasoningTokens).toBe(1_000);
    expect(result.totalCostUsd).toBeCloseTo(0.035);
    expect(DynamicCostEstimator.estimateCost('test-model', {
      outputTokens: 1_000,
      reasoningTokens: 1_000,
    })).toBeCloseTo(0.035);
  });

  it('should respect custom pricing overrides', () => {
    const result = DynamicCostEstimator.calculate({
      modelId: 'custom-model',
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      pricingOverrides: {
        input: 5.0,
        output: 20.0,
      },
    });

    expect(result.totalCostUsd).toBe(25.0);
    expect(DynamicCostEstimator.formatUsd(result.totalCostUsd)).toBe('$25.00');
  });

  it('keeps a partial override unknown when a used category has no price', () => {
    const result = DynamicCostEstimator.calculate({
      modelId: 'custom-model-without-a-quote',
      inputTokens: 1_000,
      outputTokens: 1_000,
      pricingOverrides: { input: 5 },
    });

    expect(result.totalCostUsd).toBeNull();
    expect(result.pricingSource).toBe('caller-override');
  });

  it('accepts a partial override when every used category is priced', () => {
    const result = DynamicCostEstimator.calculate({
      modelId: 'custom-model-without-a-quote',
      inputTokens: 1_000_000,
      outputTokens: 0,
      pricingOverrides: { input: 5 },
    });

    expect(result.totalCostUsd).toBe(5);
  });

  it('rejects invalid pricing overrides', () => {
    expect(() => DynamicCostEstimator.calculate({
      modelId: 'custom-model',
      inputTokens: 1,
      outputTokens: 1,
      pricingOverrides: { input: Number.NaN },
    })).toThrow("invalid 'input' pricing override");
  });

  it('prices reasoning at the output rate when no separate rate is published', () => {
    bindQuote(quote());

    const result = DynamicCostEstimator.calculate({
      modelId: 'test-model',
      inputTokens: 0,
      outputTokens: 1_000,
      reasoningTokens: 1_000,
    });

    expect(result.totalCostUsd).toBeCloseTo(0.03);
    expect(result.rates.reasoning).toBe(15);
  });
});
