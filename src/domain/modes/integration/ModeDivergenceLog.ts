/**
 * ModeDivergenceLog — the dual-write observability gate.
 *
 * The mode system composes per-session effective tiers; the global tier state
 * is what the ExecutionGateway's guard enforces. The dual-write keeps them
 * aligned, and every divergence between the two lands here with enough
 * context to explain it — an unexplained divergence is a blocker, never
 * noise to ignore.
 */
import type { SecurityTier } from '../../../../packages/code/shared/src/modes/SecurityTier.js';

export interface ModeDivergenceRecord {
  readonly sessionId: string;
  readonly at: string;
  /** Tier the global state enforced — null when the source has no reading. */
  readonly globalTier: SecurityTier | null;
  /** Tier the mode system composed — null when unknown at record time. */
  readonly composedTier: SecurityTier | null;
  readonly source: 'dual-write-verify' | 'turn-boundary' | 'authority-change';
  readonly detail: string;
}

export class ModeDivergenceLog {
  private readonly records: ModeDivergenceRecord[] = [];
  private readonly limit: number;

  constructor(limit: number = 1000) {
    this.limit = Math.max(1, limit);
  }

  add(record: ModeDivergenceRecord): void {
    this.records.push(record);
    if (this.records.length > this.limit) this.records.shift();
  }

  list(): readonly ModeDivergenceRecord[] {
    return [...this.records];
  }

  /** The rollout gate: every divergence must carry an explanation. */
  unexplained(): readonly ModeDivergenceRecord[] {
    return this.list().filter((record) => record.detail.trim().length === 0);
  }

  clear(): void {
    this.records.length = 0;
  }
}
