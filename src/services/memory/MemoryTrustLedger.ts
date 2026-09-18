import type {
  IMemoryTrustLedger,
  MemoryTrustEntry,
} from '../../contracts/memory/MemoryTrustLedgerContract.js';

export interface MemoryTrustLedgerOptions {
  readonly clock?: () => Date;
  readonly persistencePath?: string;
}

export class MemoryTrustLedger implements IMemoryTrustLedger {
  private readonly entries = new Map<string, MemoryTrustEntry>();
  private readonly clock: () => Date;

  constructor(options: MemoryTrustLedgerOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
  }

  public async getTrust(memoryKey: string): Promise<MemoryTrustEntry> {
    const existing = this.entries.get(memoryKey);
    if (existing) {
      return existing;
    }

    const defaultEntry: MemoryTrustEntry = {
      memoryKey,
      recallCount: 0,
      helpfulCount: 0,
      unhelpfulCount: 0,
      trustScore: 0.5, // Neutral-first default
      queryHashes: [],
      lastRecalledAt: null,
      lastFeedbackAt: null,
      updatedAt: this.clock().toISOString(),
    };

    this.entries.set(memoryKey, defaultEntry);
    return defaultEntry;
  }

  public async recordRecall(
    memoryKey: string,
    queryHash?: string,
  ): Promise<MemoryTrustEntry> {
    const current = await this.getTrust(memoryKey);
    const hashes = new Set(current.queryHashes);
    if (queryHash && queryHash.trim()) {
      hashes.add(queryHash.trim());
    }

    const updated: MemoryTrustEntry = {
      ...current,
      recallCount: current.recallCount + 1,
      queryHashes: Array.from(hashes),
      lastRecalledAt: this.clock().toISOString(),
      updatedAt: this.clock().toISOString(),
    };

    this.entries.set(memoryKey, updated);
    return updated;
  }

  public async recordGrounded(memoryKey: string): Promise<MemoryTrustEntry> {
    const current = await this.getTrust(memoryKey);
    const updatedTrust = Math.min(1.0, Math.round((current.trustScore + 0.05) * 100) / 100);

    const updated: MemoryTrustEntry = {
      ...current,
      helpfulCount: current.helpfulCount + 1,
      trustScore: updatedTrust,
      lastFeedbackAt: this.clock().toISOString(),
      updatedAt: this.clock().toISOString(),
    };

    this.entries.set(memoryKey, updated);
    return updated;
  }

  public async recordUnhelpful(memoryKey: string): Promise<MemoryTrustEntry> {
    const current = await this.getTrust(memoryKey);
    const updatedTrust = Math.max(0.0, Math.round((current.trustScore - 0.1) * 100) / 100);

    const updated: MemoryTrustEntry = {
      ...current,
      unhelpfulCount: current.unhelpfulCount + 1,
      trustScore: updatedTrust,
      lastFeedbackAt: this.clock().toISOString(),
      updatedAt: this.clock().toISOString(),
    };

    this.entries.set(memoryKey, updated);
    return updated;
  }

  public async listAll(): Promise<readonly MemoryTrustEntry[]> {
    return Array.from(this.entries.values());
  }

  public async purge(memoryKey: string): Promise<boolean> {
    return this.entries.delete(memoryKey);
  }
}