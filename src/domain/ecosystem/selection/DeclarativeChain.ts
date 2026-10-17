/**
 * SelectionPlane primitive 3/5 (Phase P0).
 *
 * Deterministic, auditable candidate chain with explicit fallback. Ordering
 * never depends on time or randomness: 'manual' follows the declared order
 * and 'lowest-fee' sorts by the declared fee hint (missing hints sink last).
 * Every attempt — success, failure, or quarantine skip — is recorded as a
 * one-sentence reason so the whole execution reads like a log.
 */
export type SelectionStrategy = 'manual' | 'lowest-fee';

export interface ChainEntry<T> {
  readonly candidate: T;
  readonly capabilityId: string;
  readonly order: number;
  readonly feeHint?: number;
}

/** Structural contract so the chain can consume any circuit-breaker shape. */
export interface QuarantineCheck {
  isQuarantined(capabilityId: string): boolean;
}

export interface ChainAttempt {
  readonly capabilityId: string;
  readonly outcome: 'success' | 'failed' | 'skipped-quarantined';
  readonly reason: string;
}

export interface ChainResult<T> {
  readonly status: 'ok' | 'exhausted';
  readonly winner: T | null;
  readonly attempts: readonly ChainAttempt[];
}

export class DeclarativeChain<T> {
  private readonly ordered: readonly ChainEntry<T>[];

  constructor(entries: readonly ChainEntry<T>[], strategy: SelectionStrategy = 'manual') {
    this.ordered = [...entries].sort(compareEntries(strategy));
  }

  get orderedCapabilityIds(): readonly string[] {
    return this.ordered.map((entry) => entry.capabilityId);
  }

  async execute(
    executor: (entry: ChainEntry<T>) => Promise<void>,
    quarantine?: QuarantineCheck,
  ): Promise<ChainResult<T>> {
    const attempts: ChainAttempt[] = [];
    for (const entry of this.ordered) {
      if (quarantine?.isQuarantined(entry.capabilityId)) {
        attempts.push({
          capabilityId: entry.capabilityId,
          outcome: 'skipped-quarantined',
          reason: `Candidate '${entry.capabilityId}' skipped: circuit breaker quarantine.`,
        });
        continue;
      }
      try {
        await executor(entry);
        attempts.push({
          capabilityId: entry.capabilityId,
          outcome: 'success',
          reason: `Candidate '${entry.capabilityId}' succeeded after ${attempts.length + 1} attempt(s).`,
        });
        return { status: 'ok', winner: entry.candidate, attempts };
      } catch (error) {
        attempts.push({
          capabilityId: entry.capabilityId,
          outcome: 'failed',
          reason: `Candidate '${entry.capabilityId}' failed: ${describeError(error)}.`,
        });
      }
    }
    return { status: 'exhausted', winner: null, attempts };
  }
}

function compareEntries<T>(strategy: SelectionStrategy): (a: ChainEntry<T>, b: ChainEntry<T>) => number {
  return (a, b) => {
    if (strategy === 'lowest-fee') {
      const feeA = a.feeHint ?? Number.POSITIVE_INFINITY;
      const feeB = b.feeHint ?? Number.POSITIVE_INFINITY;
      if (feeA !== feeB) {
        return feeA - feeB;
      }
    }
    if (a.order !== b.order) {
      return a.order - b.order;
    }
    return a.capabilityId < b.capabilityId ? -1 : a.capabilityId > b.capabilityId ? 1 : 0;
  };
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
