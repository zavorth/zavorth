import { beforeEach, describe, expect, it } from 'vitest';
import {
  calculateTokenCostUsd,
  hasKnownModelPricing,
  loadSessionTokenomicsSummary,
  recordGatewaySessionUsage,
  resetTokenomicsForTests,
} from '../src/core/tokens/tokenomicsStore';

const USAGE = {
  inputTokens: 1_000,
  outputTokens: 1_000,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  totalTokens: 2_000,
};

const BASE = { sessionId: 'truth-session', ...USAGE };

describe('tokenomics truth contract', () => {
  beforeEach(() => resetTokenomicsForTests());

  it('returns null cost for a model without price evidence', () => {
    expect(hasKnownModelPricing('mystery-model-9000')).toBe(false);
    expect(calculateTokenCostUsd(USAGE, 'mystery-model-9000')).toBeNull();
  });

  it('returns a numeric estimate for a model with reference pricing', () => {
    const cost = calculateTokenCostUsd(USAGE, 'gpt-4o');
    expect(cost).not.toBeNull();
    expect(cost ?? 0).toBeGreaterThan(0);
  });

  it('does not treat an empty model name as a free local runtime', () => {
    expect(hasKnownModelPricing('')).toBe(false);
    expect(calculateTokenCostUsd(USAGE, '')).toBeNull();
  });

  it('treats local runtimes as known and free', () => {
    expect(hasKnownModelPricing('ollama/llama3')).toBe(true);
    expect(calculateTokenCostUsd(USAGE, 'ollama/llama3')).toBe(0);
  });

  it('keeps an explicit provider cost even when the model price is unknown', () => {
    const record = recordGatewaySessionUsage({
      ...BASE,
      model: 'mystery-model-9000',
      estimatedCostUsd: 0.05,
    });
    expect(record.costUsd).toBe(0.05);
  });

  it('marks the session total unavailable when any turn lacks price evidence', () => {
    recordGatewaySessionUsage({ ...BASE, model: 'gpt-4o' });
    recordGatewaySessionUsage({ ...BASE, model: 'mystery-model-9000' });
    const summary = loadSessionTokenomicsSummary('truth-session');
    expect(summary.totalCostUsd).toBeNull();
  });

  it('sums the estimate only when every turn has price evidence', () => {
    recordGatewaySessionUsage({ ...BASE, model: 'gpt-4o' });
    recordGatewaySessionUsage({ ...BASE, model: 'gpt-4o-mini' });
    const summary = loadSessionTokenomicsSummary('truth-session');
    expect(summary.totalCostUsd).not.toBeNull();
    expect(summary.totalCostUsd ?? 0).toBeGreaterThan(0);
  });
});
