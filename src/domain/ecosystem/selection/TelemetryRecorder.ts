/**
 * SelectionPlane primitive 5/5 (Phase P0).
 *
 * Execution telemetry with risk-plane awareness: the deterministic plane
 * (value/money) never explores — telemetry feeds circuit breaking only;
 * the adaptive plane (tools/transports) may explore via epsilon-greedy using
 * a seeded PRNG so test sequences are fully reproducible.
 */
export type SelectionRiskPlane = 'deterministic' | 'adaptive';

export interface ExecutionSample {
  readonly capabilityId: string;
  readonly success: boolean;
  readonly latencyMs: number;
}

export interface CandidateTelemetry {
  readonly capabilityId: string;
  readonly attempts: number;
  readonly successes: number;
  readonly failures: number;
  readonly successRate: number;
  readonly averageLatencyMs: number;
}

export interface TelemetryRecorderOptions {
  readonly plane: SelectionRiskPlane;
  readonly epsilon?: number;
  readonly seed?: number;
}

export class TelemetryRecorder {
  public readonly plane: SelectionRiskPlane;
  private readonly epsilon: number;
  private readonly random: () => number;
  private readonly samples = new Map<string, ExecutionSample[]>();

  constructor(options: TelemetryRecorderOptions) {
    this.plane = options.plane;
    this.epsilon = options.epsilon ?? 0.05;
    this.random = createSeededRandom(options.seed ?? 42);
  }

  public record(sample: ExecutionSample): void {
    const list = this.samples.get(sample.capabilityId) ?? [];
    list.push(sample);
    this.samples.set(sample.capabilityId, list);
  }

  public getTelemetry(capabilityId: string): CandidateTelemetry {
    const list = this.samples.get(capabilityId) ?? [];
    const attempts = list.length;
    const successes = list.filter((sample) => sample.success).length;
    const totalLatency = list.reduce((sum, sample) => sum + sample.latencyMs, 0);
    return {
      capabilityId,
      attempts,
      successes,
      failures: attempts - successes,
      successRate: attempts === 0 ? 0 : successes / attempts,
      averageLatencyMs: attempts === 0 ? 0 : totalLatency / attempts,
    };
  }

  /** Deterministic ranking: success rate desc, average latency asc, id asc. */
  public topCandidate(capabilityIds: readonly string[]): string | null {
    const ranked = capabilityIds
      .filter((id) => (this.samples.get(id) ?? []).length > 0)
      .map((id) => this.getTelemetry(id));
    if (ranked.length === 0) {
      return null;
    }
    ranked.sort((a, b) => {
      if (a.successRate !== b.successRate) {
        return b.successRate - a.successRate;
      }
      if (a.averageLatencyMs !== b.averageLatencyMs) {
        return a.averageLatencyMs - b.averageLatencyMs;
      }
      return a.capabilityId < b.capabilityId ? -1 : a.capabilityId > b.capabilityId ? 1 : 0;
    });
    return ranked[0]?.capabilityId ?? null;
  }

  /**
   * Epsilon-greedy exploration gate. Always null on the deterministic plane
   * (money never explores). On the adaptive plane, returns a uniformly random
   * candidate id with probability epsilon, else null — the PRNG is seeded so
   * the same seed reproduces the same sequence.
   */
  public shouldExplore(capabilityIds: readonly string[]): string | null {
    if (this.plane === 'deterministic' || capabilityIds.length === 0) {
      return null;
    }
    if (this.random() >= this.epsilon) {
      return null;
    }
    const index = Math.floor(this.random() * capabilityIds.length);
    return capabilityIds[index] ?? null;
  }
}

/** mulberry32: small, fast, fully deterministic seeded PRNG. */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
