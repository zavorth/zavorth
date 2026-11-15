import {
  buildUsageCostBreakdown,
  estimateUsageCostUsd,
} from '../../../src/domain/providers/infrastructure/protocols/ProviderCost';
import {
  normalizeTokenUsage,
  totalTokenCount,
} from '../../../src/domain/providers/domain/ports/TokenUsage';
import { parseOpenAiUsage } from '../../../src/domain/providers/infrastructure/adapters/OpenAICompatibleAdapter.js';
import { parseAnthropicUsage } from '../../../src/domain/providers/infrastructure/adapters/AnthropicAdapter.js';
import { parseGeminiUsage } from '../../../src/domain/providers/infrastructure/adapters/GeminiAdapter';

describe('ProviderCost', () => {
  const prices = {
    inputPerMillionUsd: 3,
    outputPerMillionUsd: 15,
    cacheReadPerMillionUsd: 0.3,
    cacheWritePerMillionUsd: 3.75,
    reasoningPerMillionUsd: 30,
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
    expect(breakdown?.reasoning).toBe(0);
    expect(breakdown?.total).toBe(10.5);
    expect(estimateUsageCostUsd({ input: 1_000_000, output: 500_000 }, prices)).toBe(10.5);
  });

  it('prices exclusive input, output, cache, and reasoning categories directly', () => {
    const breakdown = buildUsageCostBreakdown(
      { input: 100_000, output: 50_000, cacheRead: 200_000, cacheWrite: 10_000, reasoning: 5_000 },
      prices,
    );
    expect(breakdown?.input).toBeCloseTo(0.3);
    expect(breakdown?.output).toBeCloseTo(0.75);
    expect(breakdown?.cacheRead).toBeCloseTo(0.06);
    expect(breakdown?.cacheWrite).toBeCloseTo(0.0375);
    expect(breakdown?.reasoning).toBeCloseTo(0.15);
    expect(breakdown?.total).toBeCloseTo(1.2975);
  });

  it('bills reasoning at the output rate when no separate rate is published', () => {
    const breakdown = buildUsageCostBreakdown(
      { input: 0, output: 50_000, reasoning: 50_000 },
      { inputPerMillionUsd: 3, outputPerMillionUsd: 15 },
    );
    expect(breakdown?.output).toBeCloseTo(0.75);
    expect(breakdown?.reasoning).toBeCloseTo(0.75);
    expect(breakdown?.total).toBeCloseTo(1.5);
  });

  it('returns unknown when a used cache category has no published price', () => {
    expect(
      buildUsageCostBreakdown(
        { input: 1_000_000, output: 0, cacheRead: 1_000_000 },
        { inputPerMillionUsd: 1 },
      ),
    ).toBeNull();
    expect(
      estimateUsageCostUsd(
        { input: 1_000_000, output: 0, cacheWrite: 1_000_000 },
        { inputPerMillionUsd: 1 },
      ),
    ).toBeNull();
  });

  it('never yields NaN for non-finite or negative token counts', () => {
    const breakdown = buildUsageCostBreakdown(
      { input: Number.NaN, output: -5, cacheRead: Number.NaN },
      prices,
    );
    expect(Number.isNaN(breakdown?.total)).toBe(false);
    expect(breakdown?.total).toBe(0);
  });
});

describe('canonical token usage', () => {
  it('normalizes every category to a finite nonnegative count', () => {
    expect(
      normalizeTokenUsage({
        input: -1,
        output: Number.NaN,
        cacheRead: Number.POSITIVE_INFINITY,
        cacheWrite: 4,
        reasoning: -2,
      }),
    ).toEqual({
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 4,
      reasoning: 0,
    });
  });

  it('totals all five mutually exclusive categories', () => {
    expect(
      totalTokenCount({
        input: 1,
        output: 2,
        cacheRead: 3,
        cacheWrite: 4,
        reasoning: 5,
      }),
    ).toBe(15);
  });
});

describe('usage parsing per provider shape', () => {
  it('subtracts OpenAI cached prompt tokens from input', () => {
    expect(
      parseOpenAiUsage({
        prompt_tokens: 100,
        completion_tokens: 20,
        prompt_tokens_details: { cached_tokens: 64 },
      }),
    ).toEqual({ input: 36, output: 20, cacheRead: 64 });
  });

  it('subtracts OpenAI reasoning tokens from output and preserves reasoning', () => {
    expect(
      parseOpenAiUsage({
        prompt_tokens: 100,
        completion_tokens: 20,
        completion_tokens_details: { reasoning_tokens: 8 },
      }),
    ).toEqual({ input: 100, output: 12, reasoning: 8 });
  });

  it('omits optional categories when OpenAI does not report them', () => {
    expect(parseOpenAiUsage({ prompt_tokens: 10, completion_tokens: 5 })).toEqual({
      input: 10,
      output: 5,
    });
    expect(parseOpenAiUsage(undefined)).toEqual({ input: 0, output: 0 });
  });

  it('keeps Anthropic input uncached and maps cache tokens separately', () => {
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

  it('subtracts Gemini cached prompt tokens from input and preserves thoughts', () => {
    expect(
      parseGeminiUsage({
        promptTokenCount: 40,
        candidatesTokenCount: 9,
        cachedContentTokenCount: 15,
        thoughtsTokenCount: 6,
      }),
    ).toEqual({ input: 25, output: 9, cacheRead: 15, reasoning: 6 });
  });

  it('omits optional Gemini categories when absent', () => {
    expect(parseGeminiUsage({ promptTokenCount: 40, candidatesTokenCount: 9 })).toEqual({
      input: 40,
      output: 9,
    });
    expect(parseGeminiUsage(undefined)).toEqual({ input: 0, output: 0 });
  });
});
