import crypto from 'node:crypto';

export type SkillMutationKind = 'create' | 'update' | 'rollback';

export interface SkillMutationSnapshot {
  readonly skillMdContent: string;
  readonly implementationCode: string;
  readonly testFileContent: string;
}

export interface SkillMutationLedgerEntry {
  readonly entryId: string;
  readonly skillId: string;
  readonly kind: SkillMutationKind;
  readonly timestampIso: string;
  readonly reason: string;
  readonly snapshot: SkillMutationSnapshot;
  readonly prevHash: string;
  readonly entryHash: string;
}

export interface LedgerIntegrityResult {
  readonly valid: boolean;
  readonly brokenEntryId?: string;
}

const GENESIS_HASH = '0'.repeat(64);

/**
 * Append-only SHA-256 hash-chained ledger of skill mutations enabling
 * tamper detection and deterministic single-skill rollback.
 */
export class SkillMutationLedger {
  private readonly entries: SkillMutationLedgerEntry[] = [];

  private computeHash(payload: Omit<SkillMutationLedgerEntry, 'entryHash'>): string {
    return crypto
      .createHash('sha256')
      .update(JSON.stringify(payload))
      .digest('hex');
  }

  public append(input: {
    readonly skillId: string;
    readonly kind: SkillMutationKind;
    readonly reason: string;
    readonly snapshot: SkillMutationSnapshot;
  }): SkillMutationLedgerEntry {
    const prevHash =
      this.entries.length > 0 ? this.entries[this.entries.length - 1]!.entryHash : GENESIS_HASH;
    const base: Omit<SkillMutationLedgerEntry, 'entryHash'> = {
      entryId: `mut-${this.entries.length + 1}-${crypto.randomBytes(3).toString('hex')}`,
      skillId: input.skillId,
      kind: input.kind,
      timestampIso: new Date().toISOString(),
      reason: input.reason,
      snapshot: input.snapshot,
      prevHash,
    };
    const entry: SkillMutationLedgerEntry = {
      ...base,
      entryHash: this.computeHash(base),
    };
    this.entries.push(entry);
    return entry;
  }

  public getSkillHistory(skillId: string): readonly SkillMutationLedgerEntry[] {
    return this.entries.filter((entry) => entry.skillId === skillId);
  }

  public getRollbackSnapshot(skillId: string, targetEntryId?: string): SkillMutationSnapshot | null {
    const history = this.getSkillHistory(skillId);
    if (history.length === 0) return null;
    if (targetEntryId) {
      return history.find((e) => e.entryId === targetEntryId)?.snapshot ?? null;
    }
    if (history.length < 2) return null;
    return history[history.length - 2]!.snapshot;
  }

  public verifyChainIntegrity(): LedgerIntegrityResult {
    let expectedPrev = GENESIS_HASH;
    for (const entry of this.entries) {
      if (entry.prevHash !== expectedPrev) {
        return { valid: false, brokenEntryId: entry.entryId };
      }
      const { entryHash, ...base } = entry;
      if (this.computeHash(base) !== entryHash) {
        return { valid: false, brokenEntryId: entry.entryId };
      }
      expectedPrev = entryHash;
    }
    return { valid: true };
  }
}
