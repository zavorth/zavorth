import {
  buildUsageCostBreakdown,
  estimateUsageCostUsd,
} from '../../../src/domain/providers/infrastructure/protocols/ProviderCost';
import { parseOpenAiUsage } from '../../../src/domain/providers/infrastructure/adapters/OpenAICompatibleAdapter.js';
import { parseAnthropicUsage } from '../../../src/domain/providers/infrastructure/adapters/AnthropicAdapter.js';
import { parseGeminiUsage } from '../../../src/domain/providers/infrastructure/adapters/GeminiAdapter';

describe('ProviderCost', () => {
  const prices = {
    inputPerMillionUsd: 3,
    outputPerMillionUsd: 15,
    cacheReadPerMillionUsd: 0.3,
    cacheWritePerMillionUsd: 3.75,
  };

  it('returns null when usage or prices are absent', () => {
    expect(estimateUsageCostUsd(undefined, prices)).toBeNull();
    expect(estimateUsageCostUsd({ input: 1, output: 1 }, undefined)).toBeNull();
    expect(buildUsageCostBreakdown(undefined, prices)).toBeNull();
  });

  it('returns null when no price is set at all', () => {
    expect(estimateUsageCostUsd({ input: 10, output: 10 }, {})).toBeNull();
  });

  it('computes total backwards compatible without cache fields', () => {
    const breakdown = buildUsageCostBreakdown({ input: 1_000_000, output: 500_000 }, prices);
    expect(breakdown).not.toBeNull();
    expect(breakdown?.input).toBe(3);
    expect(breakdown?.output).toBe(7.5);
    expect(breakdown?.cacheRead).toBe(0);
    expect(breakdown?.cacheWrite).toBe(0);
    expect(breakdown?.total).toBe(10.5);
    expect(estimateUsageCostUsd({ input: 1_000_000, output: 500_000 }, prices)).toBe(10.5);
  });

  it('includes cache components in the total when prices are set', () => {
    const breakdown = buildUsageCostBreakdown(
      { input: 100_000, output: 50_000, cacheRead: 200_000, cacheWrite: 10_000 },
      prices,
    );
    expect(breakdown?.input).toBeCloseTo(0.3);
    expect(breakdown?.output).toBeCloseTo(0.75);
    expect(breakdown?.cacheRead).toBeCloseTo(0.06);
    expect(breakdown?.cacheWrite).toBeCloseTo(0.0375);
    expect(breakdown?.total).toBe(1.1475);
  });

  it('costs cache tokens at zero when cache prices are not set', () => {
    const breakdown = buildUsageCostBreakdown(
      { input: 1_000_000, output: 0, cacheRead: 1_000_000 },
      { inputPerMillionUsd: 1 },
    );
    expect(breakdown?.cacheRead).toBe(0);
    expect(breakdown?.total).toBe(1);
  });

  it('never yields NaN for non-finite token counts', () => {
    const breakdown = buildUsageCostBreakdown(
      { input: Number.NaN, output: -5, cacheRead: Number.NaN },
      prices,
    );
    expect(Number.isNaN(breakdown?.total)).toBe(false);
    expect(breakdown?.total).toBe(0);
  });
});

describe('usage parsing per provider shape', () => {
  it('maps OpenAI cached_tokens to cacheRead', () => {
    expect(
      parseOpenAiUsage({
        prompt_tokens: 100,
        completion_tokens: 20,
        prompt_tokens_details: { cached_tokens: 64 },
      }),
    ).toEqual({ input: 100, output: 20, cacheRead: 64, cacheWrite: 64 });
  });

  it('omits cacheRead when OpenAI does not report it', () => {
    expect(parseOpenAiUsage({ prompt_tokens: 10, completion_tokens: 5 })).toEqual({
      input: 10,
      output: 5,
    });
    expect(parseOpenAiUsage(undefined)).toEqual({ input: 0, output: 0 });
  });

  it('maps Anthropic cache tokens to cacheRead/cacheWrite', () => {
    expect(
      parseAnthropicUsage({
        input_tokens: 30,
        output_tokens: 10,
        cache_read_input_tokens: 12,
        cache_creation_input_tokens: 8,
      }),
    ).toEqual({ input: 30, output: 10, cacheRead: 12, cacheWrite: 8 });
  });

  it('omits Anthropic cache fields when absent', () => {
    expect(parseAnthropicUsage({ input_tokens: 3, output_tokens: 1 })).toEqual({
      input: 3,
      output: 1,
    });
  });

  it('maps Gemini cachedContentTokenCount to cacheRead', () => {
    expect(
      parseGeminiUsage({ promptTokenCount: 40, candidatesTokenCount: 9, cachedContentTokenCount: 15 }),
    ).toEqual({ input: 40, output: 9, cacheRead: 15 });
    expect(parseGeminiUsage(undefined)).toEqual({ input: 0, output: 0 });
  });
});
