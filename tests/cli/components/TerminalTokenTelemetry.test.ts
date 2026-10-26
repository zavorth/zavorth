import {
  estimateTokensFromChars,
  formatTokenBadge,
  lookupModelPrice,
  TerminalTokenMeter,
} from '../../../src/presentation/cli/components/TerminalTokenTelemetry.js';

describe('TerminalTokenTelemetry', () => {
  it('estimates tokens from characters', () => {
    expect(estimateTokensFromChars(0)).toBe(0);
    expect(estimateTokensFromChars(-5)).toBe(0);
    expect(estimateTokensFromChars(400)).toBe(100);
    expect(estimateTokensFromChars(401)).toBe(101);
  });

  it('matches known models case-insensitively', () => {
    expect(lookupModelPrice('GPT-4o-mini')?.key).toBe('gpt-4o-mini');
    expect(lookupModelPrice('mystery-model-9')).toBeNull();
    expect(lookupModelPrice(undefined)).toBeNull();
  });

  it('accumulates samples and prices known models', () => {
    const meter = new TerminalTokenMeter();
    meter.recordSample({ inputChars: 400, outputChars: 800, latencyMs: 1200, model: 'gpt-4o-mini' });
    meter.recordSample({ inputChars: 400, outputChars: 0, latencyMs: 800 });
    const snapshot = meter.snapshot();
    expect(snapshot.estimatedInputTokens).toBe(200);
    expect(snapshot.estimatedOutputTokens).toBe(200);
    expect(snapshot.measuredRuns).toBe(2);
    expect(snapshot.lastLatencyMs).toBe(800);
    expect(snapshot.averageLatencyMs).toBe(1000);
    expect(snapshot.estimatedCostUsd).toBeCloseTo((200 / 1000) * 0.00015 + (200 / 1000) * 0.0006, 8);
    expect(snapshot.costBasisModel).toBe('gpt-4o-mini');
  });

  it('reports null cost for unknown models', () => {
    const meter = new TerminalTokenMeter();
    meter.recordSample({ inputChars: 100 });
    expect(meter.snapshot().estimatedCostUsd).toBeNull();
    expect(formatTokenBadge(meter.snapshot())).toContain('cost n/a');
  });

  it('formats a compact badge', () => {
    const meter = new TerminalTokenMeter();
    meter.recordSample({ inputTokens: 1500, outputTokens: 250, latencyMs: 1500, model: 'gpt-4o' });
    const badge = formatTokenBadge(meter.snapshot());
    expect(badge).toContain('~1.5k in');
    expect(badge).toContain('~250 out');
    expect(badge).toContain('1.5s');
    expect(badge).toContain('~$');
  });
});
