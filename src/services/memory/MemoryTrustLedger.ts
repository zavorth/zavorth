import fs from 'node:fs';
import path from 'node:path';
import type {
  IMemoryTrustLedger,
  MemoryTrustEntry,
} from '../../contracts/memory/MemoryTrustLedgerContract.js';
import { logger } from '../../logger.js';

export interface MemoryTrustLedgerOptions {
  readonly clock?: () => Date;
  readonly persistencePath?: string;
}

export class MemoryTrustLedger implements IMemoryTrustLedger {
  private readonly entries = new Map<string, MemoryTrustEntry>();
  private readonly clock: () => Date;
  private readonly persistencePath?: string;
  private batchDepth = 0;
  private batchDirty = false;

  constructor(options: MemoryTrustLedgerOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.persistencePath = options.persistencePath;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!this.persistencePath || !fs.existsSync(this.persistencePath)) {
      return;
    }
    try {
      const raw = fs.readFileSync(this.persistencePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.memoryKey === 'string') {
            this.entries.set(item.memoryKey, item);
          }
        }
      }
    } catch (error: unknown) {
      logger.warn('[MemoryTrustLedger] Failed to load existing ledger from disk, continuing with fresh state:', error);
    }
  }

  public async flush(): Promise<void> {
    await this.persistToDisk();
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

  public beginBatch(): void {
    this.batchDepth += 1;
  }

  public async endBatch(): Promise<void> {
    if (this.batchDepth > 0) {
      this.batchDepth -= 1;
    }
    if (this.batchDepth === 0 && this.batchDirty) {
      this.batchDirty = false;
      await this.persistToDisk();
    }
  }

  private async persistToDisk(): Promise<void> {
    if (!this.persistencePath) {
      return;
    }
    if (this.batchDepth > 0) {
      this.batchDirty = true;
      return;
    }
    try {
      const dir = path.dirname(this.persistencePath);
      if (!fs.existsSync(dir)) {
        await fs.promises.mkdir(dir, { recursive: true });
      }
      const data = JSON.stringify(Array.from(this.entries.values()), null, 2);
      const tmpPath = `${this.persistencePath}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      await fs.promises.writeFile(tmpPath, data, 'utf8');
      await fs.promises.rename(tmpPath, this.persistencePath);
    } catch (error: unknown) {
      logger.warn('[MemoryTrustLedger] Failed to persist ledger to disk:', error);
    }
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
    await this.persistToDisk();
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
    await this.persistToDisk();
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
    await this.persistToDisk();
    return updated;
  }

  public async recordRefuted(memoryKey: string, penalty = 0.25): Promise<MemoryTrustEntry> {
    const current = await this.getTrust(memoryKey);
    const updatedTrust = Math.max(0.0, Math.round((current.trustScore - penalty) * 100) / 100);

    const updated: MemoryTrustEntry = {
      ...current,
      unhelpfulCount: current.unhelpfulCount + 1,
      trustScore: updatedTrust,
      lastFeedbackAt: this.clock().toISOString(),
      updatedAt: this.clock().toISOString(),
    };

    this.entries.set(memoryKey, updated);
    await this.persistToDisk();
    return updated;
  }

  public async listAll(): Promise<readonly MemoryTrustEntry[]> {
    return Array.from(this.entries.values());
  }

  public async purge(memoryKey: string): Promise<boolean> {
    const deleted = this.entries.delete(memoryKey);
    if (deleted) {
      await this.persistToDisk();
    }
    return deleted;
  }
}