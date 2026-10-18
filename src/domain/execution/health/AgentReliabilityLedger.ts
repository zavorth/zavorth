import type { ExecutionOutcomeKind, ReliabilityOutcomeRecord } from './ExecutionOutcomeKind.js';
import { parseReliabilityOutcomeRecord } from './ExecutionOutcomeKind.js';

/**
 * Agent reliability ledger (Phase P7.a.1 — "harness as armor, LLM as pilot").
 *
 * A lean book of records, NOT a reputation engine: the harness keeps the
 * last N objective outcomes per agent (timestamped and categorized) and
 * derives a single honest badge the pilot can read — 'ok', 'degraded' or
 * 'offline'. No equations, no floats pretending to be judgment: the LLM
 * reads the badge, the last failure and the raw facts, then decides.
 * 'governed-refusal' outcomes stay in the raw history but NEVER influence
 * the technical badge — security blocks are not agent failures.
 */

export type AgentHealthBadge = 'ok' | 'degraded' | 'offline';

export interface AgentHealthAssessment {
  readonly health: AgentHealthBadge;
  /** The most recent technical failure (governed refusals never appear here). */
  readonly lastTechnicalFailure: Readonly<{
    kind: ExecutionOutcomeKind;
    at: number;
    summary: string;
  }> | null;
}

/** What the capability catalog exposes for pilot inspection. */
export interface CapabilityHealthFacet {
  readonly agentId: string;
  readonly health: AgentHealthBadge;
  readonly lastFailure: Readonly<{ kind: ExecutionOutcomeKind; at: number; summary: string }> | null;
  /** How many retained technical facts back this badge. */
  readonly observedTechnicalOutcomes: number;
}

export interface AgentReliabilityLedgerRuntime {
  /** Retained outcomes per agent (default 20; bounded by design). */
  readonly retentionLimit?: number;
  /** Consecutive trailing technical failures that read as 'offline' (default 3). */
  readonly offlineStreakThreshold?: number;
  /** Injectable clock in epoch ms so Jest stays fully deterministic. */
  readonly now?: () => number;
}

export interface RecordOutcomeInput {
  readonly agentId: string;
  readonly kind: ExecutionOutcomeKind;
  readonly summary: string;
  readonly source?: string;
  /** Defaults to the injected clock. */
  readonly at?: number;
}

const DEFAULT_RETENTION_LIMIT = 20;
const DEFAULT_OFFLINE_STREAK_THRESHOLD = 3;

export class AgentReliabilityLedger {
  private readonly retentionLimit: number;
  private readonly offlineStreakThreshold: number;
  private readonly now: () => number;
  private readonly outcomes = new Map<string, ReliabilityOutcomeRecord[]>();

  constructor(runtime: AgentReliabilityLedgerRuntime = {}) {
    if (
      runtime.retentionLimit !== undefined &&
      (!Number.isInteger(runtime.retentionLimit) || runtime.retentionLimit < 1)
    ) {
      throw new Error('agent reliability ledger retention limit must be a positive integer');
    }
    if (
      runtime.offlineStreakThreshold !== undefined &&
      (!Number.isInteger(runtime.offlineStreakThreshold) || runtime.offlineStreakThreshold < 1)
    ) {
      throw new Error('agent reliability offline streak threshold must be a positive integer');
    }
    this.retentionLimit = runtime.retentionLimit ?? DEFAULT_RETENTION_LIMIT;
    this.offlineStreakThreshold = runtime.offlineStreakThreshold ?? DEFAULT_OFFLINE_STREAK_THRESHOLD;
    this.now = runtime.now ?? (() => Date.now());
  }

  /** Appends one objective fact, fail-closed on malformed input. */
  public recordOutcome(input: RecordOutcomeInput): ReliabilityOutcomeRecord {
    const candidate: Record<string, unknown> = {
      agentId: String(input.agentId || '').trim(),
      kind: input.kind,
      at: input.at ?? this.now(),
      summary: String(input.summary || '').trim(),
      ...(input.source ? { source: String(input.source).trim() } : {}),
    };
    const record = parseReliabilityOutcomeRecord(candidate);
    if (!record) {
      throw new Error('agent reliability ledger rejected a malformed outcome record; fail-closed');
    }
    const history = this.outcomes.get(record.agentId) ?? [];
    history.push(record);
    // Bounded retention: only the newest N facts survive — no unbounded growth.
    if (history.length > this.retentionLimit) {
      history.splice(0, history.length - this.retentionLimit);
    }
    this.outcomes.set(record.agentId, history);
    return record;
  }

  /** Raw facts for the pilot, most recent first. */
  public recentOutcomes(agentId: string, limit?: number): readonly ReliabilityOutcomeRecord[] {
    const history = this.outcomes.get(String(agentId || '').trim()) ?? [];
    const wanted = limit !== undefined ? Math.max(1, Math.min(history.length, limit)) : history.length;
    return history.slice(-wanted).reverse();
  }

  /**
   * Objective badge derivation — zero mathematics beyond counting:
   *  - no technical facts yet -> 'ok' (nothing happened);
   *  - a trailing streak of consecutive technical failures -> 'offline';
   *  - any deterministic failure still inside the retained window -> 'degraded';
   *  - otherwise -> 'ok' (transient failures followed by recovery are history
   *    the pilot can read in recentOutcomes, not a lasting mark).
   * Governed refusals never participate: security blocks are not failures.
   */
  public deriveHealthBadge(agentId: string): AgentHealthAssessment {
    const technical = this.technicalOutcomes(agentId);
    if (technical.length === 0) {
      return { health: 'ok', lastTechnicalFailure: null };
    }
    const lastFailure = this.mostRecentTechnicalFailure(technical);

    let trailingStreak = 0;
    for (let index = technical.length - 1; index >= 0; index -= 1) {
      const record = technical[index];
      if (record && record.kind !== 'succeeded') {
        trailingStreak += 1;
      } else {
        break;
      }
    }
    if (trailingStreak >= this.offlineStreakThreshold) {
      return { health: 'offline', lastTechnicalFailure: lastFailure };
    }
    const hasDeterministicFailure = technical.some((record) => record.kind === 'deterministic-failure');
    return { health: hasDeterministicFailure ? 'degraded' : 'ok', lastTechnicalFailure: lastFailure };
  }

  /** The catalog-facing health facet the pilot inspects. */
  public healthFacetForAgent(agentId: string): CapabilityHealthFacet {
    const assessment = this.deriveHealthBadge(agentId);
    return {
      agentId: String(agentId || '').trim(),
      health: assessment.health,
      lastFailure: assessment.lastTechnicalFailure,
      observedTechnicalOutcomes: this.technicalOutcomes(agentId).length,
    };
  }

  /** Deterministic agent listing (sorted) for observability. */
  public listAgents(): readonly string[] {
    return [...this.outcomes.keys()].sort((left, right) => left.localeCompare(right));
  }

  private technicalOutcomes(agentId: string): readonly ReliabilityOutcomeRecord[] {
    const history = this.outcomes.get(String(agentId || '').trim()) ?? [];
    return history.filter((record) => record.kind !== 'governed-refusal');
  }

  /** Scans from the newest fact backwards — the pilot reads the LATEST failure. */
  private mostRecentTechnicalFailure(
    technical: readonly ReliabilityOutcomeRecord[],
  ): AgentHealthAssessment['lastTechnicalFailure'] {
    for (let index = technical.length - 1; index >= 0; index -= 1) {
      const record = technical[index];
      if (record && record.kind !== 'succeeded') {
        return { kind: record.kind, at: record.at, summary: record.summary };
      }
    }
    return null;
  }
}

/** Renders one facet as a single legible line for chat surfaces. */
export function formatCapabilityHealthFacet(
  facet: CapabilityHealthFacet,
  options: { now?: () => number } = {},
): string {
  const now = options.now ?? (() => Date.now());
  if (facet.health === 'ok' && !facet.lastFailure) {
    return `Health: ok — no recent technical failures (${facet.observedTechnicalOutcomes} fact(s) retained).`;
  }
  const failure = facet.lastFailure;
  if (!failure) {
    return `Health: ${facet.health}.`;
  }
  return `Health: ${facet.health} — last failure ${formatAge(Math.max(0, now() - failure.at))} ago (${failure.kind}): ${failure.summary}`;
}

function formatAge(ageMs: number): string {
  if (ageMs < 60_000) {
    return `${Math.max(1, Math.round(ageMs / 1_000))}s`;
  }
  if (ageMs < 3_600_000) {
    return `${Math.round(ageMs / 60_000)}min`;
  }
  return `${Math.round(ageMs / 3_600_000)}h`;
}
