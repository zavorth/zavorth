/**
 * ModeDivergenceLog — the rollout's observability gate (MIGRATION-MAP §2).
 *
 * Steps 1–2 (shadow + dual-write) pass only when divergences are zero for a
 * week. Every divergence between the legacy tier and the modern effective
 * tier lands here with enough context to explain it — an unexplained
 * divergence is a rollout blocker, never noise to ignore.
 */
import type { SecurityTier } from '../SecurityTier.js';

export interface ModeDivergenceRecord {
  readonly sessionId: string;
  readonly at: string;
  /** Tier the legacy system enforced — null when the source has no reading. */
  readonly legacyTier: SecurityTier | null;
  /** Tier the modern system composed — null when unknown at record time. */
  readonly modernTier: SecurityTier | null;
  readonly source: 'shadow-compare' | 'dual-write-verify' | 'turn-boundary' | 'authority-change';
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
