/**
 * Spend Ledger Store (PLANO-5 L5).
 *
 * Persists and aggregates external agent spend records and token accounting.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import type {
  SpendRecord,
  SpendSummary,
} from '../../../domain/governance/domain/actors/SpendLedger.js';

export class SpendLedgerStore {
  private readonly records: SpendRecord[] = [];

  public record(spend: SpendRecord): void {
    this.records.push(spend);
  }

  public getRecords(actorId?: string): SpendRecord[] {
    if (!actorId) {
      return [...this.records];
    }
    return this.records.filter((r) => r.actorId === actorId);
  }

  public getSummary(actorId: string, now: Date = new Date()): SpendSummary {
    const actorRecords = this.getRecords(actorId);
    const todayPrefix = now.toISOString().slice(0, 10);

    let totalOwnerUsd = 0;
    let totalByokUsd = 0;
    let todayUsd = 0;

    for (const rec of actorRecords) {
      if (rec.source === 'owner_key') {
        totalOwnerUsd += rec.amountUsd;
      } else {
        totalByokUsd += rec.amountUsd;
      }
      if (rec.timestamp.startsWith(todayPrefix)) {
        todayUsd += rec.amountUsd;
      }
    }

    return {
      actorId,
      totalOwnerUsd: Math.round(totalOwnerUsd * 1_000_000) / 1_000_000,
      totalByokUsd: Math.round(totalByokUsd * 1_000_000) / 1_000_000,
      todayUsd: Math.round(todayUsd * 1_000_000) / 1_000_000,
    };
  }

  public clear(): void {
    this.records.length = 0;
  }
}
