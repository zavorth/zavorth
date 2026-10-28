import type {
  MemoryOriginClass,
  ZavorthLearningMemoryEntry,
  ZavorthLearningMemoryReceipt,
} from '../../../../contracts/memory/ZavorthMemoryLearningLoopContract.js';
import type { ZavorthMemoryLearningLoopService } from '../ZavorthMemoryLearningLoopService.js';

export type MemoryCurationExport = {
  readonly version: 'memory-curation-export/1';
  readonly exportedAt: string;
  readonly entries: readonly ZavorthLearningMemoryEntry[];
};

export type MemoryCurationImportResult = {
  readonly imported: number;
  readonly rejected: number;
  readonly receipts: readonly ZavorthLearningMemoryReceipt[];
};

export type MemoryCurationSummary = {
  readonly layer: string;
  readonly total: number;
  readonly byOrigin: Record<string, number>;
  readonly dreamPromoted: number;
};

/**
 * Safe memory curation surface: export, inspect and import through the SAME
 * loop that manages runtime memory — every import goes through the receipt
 * system, origin classification and the technical scanner. No bypass, no raw
 * SQL, no unreviewed writes.
 */
export class MemoryCurationService {
  private readonly memoryLoop: ZavorthMemoryLearningLoopService;
  private readonly now: () => Date;

  constructor(options: {
    memoryLoop: ZavorthMemoryLearningLoopService;
    now?: () => Date;
  }) {
    this.memoryLoop = options.memoryLoop;
    this.now = options.now ?? (() => new Date());
  }

  /** Exports every entry of a layer (or all layers) as portable JSON. */
  public async exportLayer(
    layer?: 'session' | 'persistent' | 'skill',
    options?: { userId?: string | null; limit?: number },
  ): Promise<MemoryCurationExport> {
    const layers = layer ? [layer] : (['session', 'persistent', 'skill'] as const);
    const entries: ZavorthLearningMemoryEntry[] = [];
    for (const targetLayer of layers) {
      const found = await this.memoryLoop.listEntries(targetLayer, {
        limit: Math.max(1, Math.min(Number(options?.limit ?? 500), 2000)),
      });
      if (options?.userId !== undefined && options.userId !== null) {
        entries.push(...found.filter((entry) => entry.userId === options.userId));
      } else {
        entries.push(...found);
      }
    }
    return {
      version: 'memory-curation-export/1',
      exportedAt: this.now().toISOString(),
      entries,
    };
  }

  /** Inspects one entry by id, returning it with its metadata and origin. */
  public async inspectEntry(entryId: string): Promise<ZavorthLearningMemoryEntry | null> {
    const all = await this.memoryLoop.listEntries('persistent', { limit: 2000 });
    const session = await this.memoryLoop.listEntries('session', { limit: 2000 });
    const skill = await this.memoryLoop.listEntries('skill', { limit: 2000 });
    return [...all, ...session, ...skill].find((entry) => entry.id === entryId) ?? null;
  }

  /** Summarizes a layer: counts by origin, dream promotions, total entries. */
  public async summarizeLayer(layer: 'session' | 'persistent' | 'skill'): Promise<MemoryCurationSummary> {
    const entries = await this.memoryLoop.listEntries(layer, { limit: 2000 });
    const byOrigin: Record<string, number> = {};
    let dreamPromoted = 0;
    for (const entry of entries) {
      const origin: MemoryOriginClass | undefined = entry.originClass
        ?? (entry.metadata?.originClass as MemoryOriginClass | undefined);
      const key = origin ?? 'unclassified';
      byOrigin[key] = (byOrigin[key] ?? 0) + 1;
      if (entry.metadata?.promotedFromSession === true) {
        dreamPromoted += 1;
      }
    }
    return { layer, total: entries.length, byOrigin, dreamPromoted };
  }

  /**
   * Imports entries from a curation export. Every write goes through the
   * loop's `remember()` — receiving origin classification, technical
   * scanning and a receipt. Entries that the loop rejects (e.g. risk) are
   * counted but never forced through.
   */
  public async importEntries(
    export_: MemoryCurationExport,
    options?: { defaultOrigin?: MemoryOriginClass },
  ): Promise<MemoryCurationImportResult> {
    const receipts: ZavorthLearningMemoryReceipt[] = [];
    let imported = 0;
    let rejected = 0;
    for (const entry of export_.entries ?? []) {
      try {
        const receipt = await this.memoryLoop.remember({
          layer: entry.layer,
          key: entry.key,
          content: entry.content,
          userId: entry.userId,
          sessionId: entry.sessionId,
          workspace: entry.workspace,
          source: 'memory-curation-import',
          confidence: entry.confidence,
          risk: entry.risk,
          metadata: {
            ...(entry.metadata ?? {}),
            ...(options?.defaultOrigin ? { originClass: options.defaultOrigin } : {}),
            curatedAt: this.now().toISOString(),
          },
        });
        receipts.push(receipt);
        if (receipt.decision === 'accepted' || receipt.decision === 'accepted_session_only') {
          imported += 1;
        } else {
          rejected += 1;
        }
      } catch {
        rejected += 1;
      }
    }
    return { imported, rejected, receipts };
  }
}
