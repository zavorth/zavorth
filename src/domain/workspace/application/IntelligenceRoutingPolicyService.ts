import {
  intelligenceRoutingPolicyIsInert,
  loadIntelligenceRoutingPolicySettings,
  type IntelligenceRoutingPolicySettings,
} from '../../../shared/config/intelligenceRoutingGate.js';
import type { IntelligenceModelPerformanceEntry } from '../../../contracts/native/IntelligenceFabricContract.js';

export type { IntelligenceModelPerformanceEntry };

export interface IntelligenceRoutingCandidate {
  readonly modelId: string | null;
  readonly providerId: string | null;
  readonly routeId: string | null;
  readonly ready: boolean;
}

export interface IntelligenceRoutingAdvice {
  readonly applied: boolean;
  readonly reason: string;
  readonly ranked: readonly IntelligenceRoutingCandidate[];
  readonly preferred: IntelligenceRoutingCandidate | null;
  readonly fallbackOrder: readonly string[];
  readonly explanation: readonly string[];
}

export interface IntelligenceRoutingRankInput {
  readonly taskKind: string;
  readonly candidates: readonly IntelligenceRoutingCandidate[];
  readonly settings?: IntelligenceRoutingPolicySettings;
}

export type IntelligencePerformanceReader = (
  input: { readonly taskKind: string },
) => readonly IntelligenceModelPerformanceEntry[];

export interface IntelligenceRoutingPolicyRuntime {
  readonly settings?: IntelligenceRoutingPolicySettings;
  readonly performance?: IntelligencePerformanceReader;
  readonly now?: () => Date;
}

interface ScoredCandidate {
  readonly candidate: IntelligenceRoutingCandidate;
  readonly score: number;
  readonly latencyMs: number;
  readonly recordedAtMs: number;
}

/**
 * Turns the recorded performance ledger into routing advice.
 *
 * The service is inert until at least one switch is enabled: with every switch
 * off it returns the candidates untouched, so the runtime behaves exactly as
 * before. Candidates without evidence are never dropped and never promoted;
 * they simply keep their relative order behind evidenced ones.
 */
export class IntelligenceRoutingPolicyService {
  private readonly settings: IntelligenceRoutingPolicySettings;
  private readonly performance: IntelligencePerformanceReader | null;
  private readonly now: () => Date;

  constructor(runtime: IntelligenceRoutingPolicyRuntime = {}) {
    this.settings = runtime.settings ?? loadIntelligenceRoutingPolicySettings();
    this.performance = runtime.performance ?? null;
    this.now = runtime.now ?? (() => new Date());
  }

  public isInert(): boolean {
    return intelligenceRoutingPolicyIsInert(this.settings);
  }

  public describeState(): {
    readonly inert: boolean;
    readonly settings: IntelligenceRoutingPolicySettings;
    readonly scoreboardWired: boolean;
  } {
    return {
      inert: this.isInert(),
      settings: this.settings,
      scoreboardWired: this.performance !== null,
    };
  }

  public rank(input: IntelligenceRoutingRankInput): IntelligenceRoutingAdvice {
    const settings = input.settings ?? this.settings;
    const candidates = input.candidates;

    if (intelligenceRoutingPolicyIsInert(settings)) {
      return {
        applied: false,
        reason: 'Scoreboard routing is inert: every switch is disabled.',
        ranked: candidates,
        preferred: null,
        fallbackOrder: [],
        explanation: ['Scoreboard routing skipped: all switches disabled.'],
      };
    }

    if (!this.performance) {
      return {
        applied: false,
        reason: 'Scoreboard routing is enabled but no performance reader is wired.',
        ranked: candidates,
        preferred: null,
        fallbackOrder: [],
        explanation: ['Scoreboard routing skipped: performance reader not wired.'],
      };
    }

    const eligible = this.eligibleEntries(input.taskKind, settings);
    if (eligible.length === 0) {
      return {
        applied: false,
        reason: 'Scoreboard routing found no eligible sample for this task kind.',
        ranked: candidates,
        preferred: null,
        fallbackOrder: [],
        explanation: [
          `Scoreboard routing skipped: no sample with at least ${settings.minSamples} runs in the last ${settings.recencyDays} days.`,
        ],
      };
    }

    const scored = this.scoreCandidates(candidates, eligible);
    const ranked = this.rankCandidates(candidates, scored, settings);
    const preferred = settings.autoSelectEnabled ? this.pickPreferred(ranked, scored) : null;
    const fallbackOrder = settings.fallbackOrderEnabled
      ? ranked.filter((candidate) => candidate.ready && candidate.modelId).map((c) => c.modelId as string)
      : [];

    const reordered = ranked.some((candidate, index) => candidate !== candidates[index]);
    if (!reordered && !preferred) {
      return {
        applied: false,
        reason: 'Scoreboard evidence did not change the ranking.',
        ranked: candidates,
        preferred: null,
        fallbackOrder,
        explanation: ['Scoreboard routing observed evidence but the ranking stayed identical.'],
      };
    }

    return {
      applied: true,
      reason: reordered
        ? 'Scoreboard evidence reordered the ready candidates.'
        : 'Scoreboard evidence selected a preferred candidate.',
      ranked,
      preferred,
      fallbackOrder,
      explanation: [
        reordered
          ? `Scoreboard ranking applied for ${input.taskKind} (min ${settings.minSamples} samples, last ${settings.recencyDays} days).`
          : `Scoreboard preference applied for ${input.taskKind}.`,
      ],
    };
  }

  private eligibleEntries(
    taskKind: string,
    settings: IntelligenceRoutingPolicySettings,
  ): readonly IntelligenceModelPerformanceEntry[] {
    if (!this.performance) return [];
    const oldestAllowed = this.now().getTime() - settings.recencyDays * 24 * 60 * 60 * 1000;
    return this.performance({ taskKind }).filter((entry) => {
      if (entry.total < settings.minSamples) return false;
      if (entry.securityIssueRate > settings.securityIssueRateLimit) return false;
      if (!entry.latestRecordedAt) return true;
      const recordedAtMs = Date.parse(entry.latestRecordedAt);
      return Number.isFinite(recordedAtMs) ? recordedAtMs >= oldestAllowed : true;
    });
  }

  private scoreCandidates(
    candidates: readonly IntelligenceRoutingCandidate[],
    eligible: readonly IntelligenceModelPerformanceEntry[],
  ): ReadonlyMap<string, ScoredCandidate> {
    const scores = new Map<string, ScoredCandidate>();
    for (const candidate of candidates) {
      if (!candidate.modelId || !candidate.ready) continue;
      const match = eligible.find((entry) => entry.modelId === candidate.modelId);
      if (!match) continue;
      scores.set(candidate.modelId, {
        candidate,
        score: match.total > 0 ? match.success / match.total : 0,
        latencyMs: Number.isFinite(match.averageLatencyMs) ? match.averageLatencyMs : Number.MAX_SAFE_INTEGER,
        recordedAtMs: match.latestRecordedAt ? Date.parse(match.latestRecordedAt) || 0 : 0,
      });
    }
    return scores;
  }

  private rankCandidates(
    candidates: readonly IntelligenceRoutingCandidate[],
    scored: ReadonlyMap<string, ScoredCandidate>,
    settings: IntelligenceRoutingPolicySettings,
  ): readonly IntelligenceRoutingCandidate[] {
    const evidenceOrder = settings.tieBreakEnabled || settings.autoSelectEnabled;
    if (!evidenceOrder) return candidates;
    const decorated = candidates.map((candidate, index) => ({
      candidate,
      index,
      evidence: candidate.modelId ? scored.get(candidate.modelId) ?? null : null,
    }));
    return decorated
      .slice()
      .sort((left, right) => {
        if (Boolean(left.evidence) !== Boolean(right.evidence)) return left.evidence ? -1 : 1;
        if (left.evidence && right.evidence) {
          if (right.evidence.score !== left.evidence.score) return right.evidence.score - left.evidence.score;
          if (right.evidence.latencyMs !== left.evidence.latencyMs) return left.evidence.latencyMs - right.evidence.latencyMs;
          return right.evidence.recordedAtMs - left.evidence.recordedAtMs;
        }
        return left.index - right.index;
      })
      .map((entry) => entry.candidate);
  }

  private pickPreferred(
    ranked: readonly IntelligenceRoutingCandidate[],
    scored: ReadonlyMap<string, ScoredCandidate>,
  ): IntelligenceRoutingCandidate | null {
    const first = ranked.find((candidate) => candidate.ready && candidate.modelId && scored.has(candidate.modelId));
    return first ?? null;
  }
}
