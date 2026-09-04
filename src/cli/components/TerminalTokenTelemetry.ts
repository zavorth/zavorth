/**
 * TerminalTokenTelemetry — session token and cost estimates for the CLI footer.
 *
 * Concept ported from xai-token-estimation (grok build): provider token counts
 * are estimates unless recorded through recordUsage(). The CLI records what it
 * can measure locally (prompt/response characters, run latency) and labels
 * everything it did not measure as an estimate. No invented provider data.
 */

export interface TokenUsageSample {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly inputChars?: number;
  readonly outputChars?: number;
  readonly latencyMs?: number;
  readonly model?: string;
}

export interface TokenTelemetrySnapshot {
  readonly estimatedInputTokens: number;
  readonly estimatedOutputTokens: number;
  readonly measuredRuns: number;
  readonly lastLatencyMs: number | null;
  readonly averageLatencyMs: number | null;
  readonly estimatedCostUsd: number | null;
  readonly costBasisModel: string | null;
}

/** Rough heuristic shared by CLIs: ~4 characters per token for latin text. */
export function estimateTokensFromChars(chars: number): number {
  if (!Number.isFinite(chars) || chars <= 0) return 0;
  return Math.ceil(chars / 4);
}

interface ModelPrice {
  readonly inputPer1k: number;
  readonly outputPer1k: number;
}

const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  'gpt-4o': { inputPer1k: 0.0025, outputPer1k: 0.01 },
  'gpt-4o-mini': { inputPer1k: 0.00015, outputPer1k: 0.0006 },
  'claude-sonnet-4': { inputPer1k: 0.003, outputPer1k: 0.015 },
  'claude-haiku': { inputPer1k: 0.00025, outputPer1k: 0.00125 },
  'gemini-2.0-flash': { inputPer1k: 0.0001, outputPer1k: 0.0004 },
  'deepseek-chat': { inputPer1k: 0.00027, outputPer1k: 0.0011 },
};

export function lookupModelPrice(model: string | undefined): { price: ModelPrice; key: string } | null {
  if (!model) return null;
  const normalized = model.trim().toLowerCase();
  const ordered = Object.entries(MODEL_PRICES).sort((a, b) => b[0].length - a[0].length);
  for (const [key, price] of ordered) {
    if (normalized.includes(key)) return { price, key };
  }
  return null;
}

export class TerminalTokenMeter {
  private inputTokens = 0;
  private outputTokens = 0;
  private latencies: number[] = [];
  private lastModel: string | null = null;

  public recordSample(sample: TokenUsageSample): void {
    const input = sample.inputTokens ?? estimateTokensFromChars(sample.inputChars ?? 0);
    const output = sample.outputTokens ?? estimateTokensFromChars(sample.outputChars ?? 0);
    this.inputTokens += input;
    this.outputTokens += output;
    if (typeof sample.latencyMs === 'number' && Number.isFinite(sample.latencyMs) && sample.latencyMs >= 0) {
      this.latencies.push(sample.latencyMs);
      if (this.latencies.length > 50) this.latencies = this.latencies.slice(-50);
    }
    if (sample.model) this.lastModel = sample.model;
  }

  public snapshot(): TokenTelemetrySnapshot {
    const priced = lookupModelPrice(this.lastModel ?? undefined);
    const cost =
      priced === null
        ? null
        : (this.inputTokens / 1000) * priced.price.inputPer1k + (this.outputTokens / 1000) * priced.price.outputPer1k;
    const lastLatency = this.latencies.length > 0 ? this.latencies[this.latencies.length - 1] ?? null : null;
    const averageLatency =
      this.latencies.length > 0 ? Math.round(this.latencies.reduce((sum, value) => sum + value, 0) / this.latencies.length) : null;
    return {
      estimatedInputTokens: this.inputTokens,
      estimatedOutputTokens: this.outputTokens,
      measuredRuns: this.latencies.length,
      lastLatencyMs: lastLatency,
      averageLatencyMs: averageLatency,
      estimatedCostUsd: cost,
      costBasisModel: priced?.key ?? null,
    };
  }
}

function formatCount(tokens: number): string {
  if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}k`;
  return String(tokens);
}

export function formatTokenBadge(snapshot: TokenTelemetrySnapshot): string {
  const parts = [`~${formatCount(snapshot.estimatedInputTokens)} in`, `~${formatCount(snapshot.estimatedOutputTokens)} out`];
  if (snapshot.lastLatencyMs !== null) parts.push(`${(snapshot.lastLatencyMs / 1000).toFixed(1)}s`);
  if (snapshot.estimatedCostUsd !== null) parts.push(`~$${snapshot.estimatedCostUsd.toFixed(4)}`);
  else parts.push('cost n/a');
  return parts.join(' · ');
}
