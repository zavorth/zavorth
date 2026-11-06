import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type {
  IMemoryTrustLedger,
  MemoryTrustEntry,
} from '../../../../contracts/memory/MemoryTrustLedgerContract.js';
import { logger } from '../../../../logger.js';

export interface MemoryTrustLedgerOptions {
  readonly clock?: () => Date;
  readonly persistencePath?: string;
  readonly sqlitePath?: string;
}

interface SqliteTrustRow {
  memory_key: string;
  recall_count: number;
  helpful_count: number;
  unhelpful_count: number;
  trust_score: number;
  query_hashes_json: string;
  last_recalled_at: string | null;
  last_feedback_at: string | null;
  updated_at: string;
}

export class MemoryTrustLedger implements IMemoryTrustLedger {
  private readonly db: BetterSqlite3.Database;
  private readonly clock: () => Date;
  private readonly persistencePath?: string;
  private batchDepth = 0;
  private batchDirty = false;

  constructor(options: MemoryTrustLedgerOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.persistencePath = options.persistencePath;

    const resolvedDbPath = this.resolveDatabasePath(options);
    if (resolvedDbPath !== ':memory:') {
      const dbDir = path.dirname(resolvedDbPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
    }

    this.db = new BetterSqlite3(resolvedDbPath);
    this.configurePragmas();
    this.ensureSchema();
    this.seedFromJsonMirrorIfNeeded();
  }

  private resolveDatabasePath(options: MemoryTrustLedgerOptions): string {
    if (options.sqlitePath) {
      return options.sqlitePath;
    }
    if (!options.persistencePath) {
      return ':memory:';
    }
    if (options.persistencePath.endsWith('.sqlite') || options.persistencePath.endsWith('.db')) {
      return options.persistencePath;
    }
    const dir = path.dirname(options.persistencePath);
    const baseName = path.basename(options.persistencePath, path.extname(options.persistencePath));
    return path.join(dir, `${baseName}.sqlite`);
  }

  private configurePragmas(): void {
    try {
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
      this.db.pragma('busy_timeout = 5000');
    } catch (error: unknown) {
      logger.warn('[MemoryTrustLedger] Failed to apply SQLite pragmas:', error);
    }
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS zavorth_memory_trust (
        memory_key TEXT PRIMARY KEY,
        recall_count INTEGER NOT NULL DEFAULT 0,
        helpful_count INTEGER NOT NULL DEFAULT 0,
        unhelpful_count INTEGER NOT NULL DEFAULT 0,
        trust_score REAL NOT NULL DEFAULT 0.5,
        query_hashes_json TEXT NOT NULL DEFAULT '[]',
        last_recalled_at TEXT,
        last_feedback_at TEXT,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_zavorth_memory_trust_score ON zavorth_memory_trust(trust_score);
    `);
  }

  /**
   * Seeds the ledger from its JSON mirror.
   *
   * The mirror is written by this same class, so this is not a path from an
   * older system: it is the mirror that fills a fresh database.
   */
  private seedFromJsonMirrorIfNeeded(): void {
    if (!this.persistencePath || !fs.existsSync(this.persistencePath)) {
      return;
    }
    if (!this.persistencePath.endsWith('.json')) {
      return;
    }
    try {
      const raw = fs.readFileSync(this.persistencePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return;
      }

      const insertStmt = this.db.prepare(`
        INSERT INTO zavorth_memory_trust (
          memory_key,
          recall_count,
          helpful_count,
          unhelpful_count,
          trust_score,
          query_hashes_json,
          last_recalled_at,
          last_feedback_at,
          updated_at
        ) VALUES (
          @memory_key,
          @recall_count,
          @helpful_count,
          @unhelpful_count,
          @trust_score,
          @query_hashes_json,
          @last_recalled_at,
          @last_feedback_at,
          @updated_at
        )
        ON CONFLICT(memory_key) DO UPDATE SET
          recall_count = excluded.recall_count,
          helpful_count = excluded.helpful_count,
          unhelpful_count = excluded.unhelpful_count,
          trust_score = excluded.trust_score,
          query_hashes_json = excluded.query_hashes_json,
          last_recalled_at = excluded.last_recalled_at,
          last_feedback_at = excluded.last_feedback_at,
          updated_at = excluded.updated_at
        WHERE excluded.updated_at > zavorth_memory_trust.updated_at;
      `);

      const tx = this.db.transaction((items: unknown[]) => {
        for (const item of items) {
          if (item && typeof item === 'object' && 'memoryKey' in item) {
            const entry = item as Partial<MemoryTrustEntry>;
            if (typeof entry.memoryKey === 'string' && entry.memoryKey.trim()) {
              insertStmt.run({
                memory_key: entry.memoryKey,
                recall_count: typeof entry.recallCount === 'number' ? entry.recallCount : 0,
                helpful_count: typeof entry.helpfulCount === 'number' ? entry.helpfulCount : 0,
                unhelpful_count: typeof entry.unhelpfulCount === 'number' ? entry.unhelpfulCount : 0,
                trust_score: typeof entry.trustScore === 'number' ? entry.trustScore : 0.5,
                query_hashes_json: JSON.stringify(Array.isArray(entry.queryHashes) ? entry.queryHashes : []),
                last_recalled_at: entry.lastRecalledAt ?? null,
                last_feedback_at: entry.lastFeedbackAt ?? null,
                updated_at: entry.updatedAt ?? this.clock().toISOString(),
              });
            }
          }
        }
      });

      tx(parsed);
    } catch (error: unknown) {
      logger.warn('[MemoryTrustLedger] Failed to seed the ledger from its JSON mirror:', error);
    }
  }

  private mapRowToEntry(row: SqliteTrustRow): MemoryTrustEntry {
    let parsedHashes: string[] = [];
    try {
      const parsed: unknown = JSON.parse(row.query_hashes_json);
      if (Array.isArray(parsed)) {
        parsedHashes = parsed.filter((item): item is string => typeof item === 'string');
      }
    } catch {
      parsedHashes = [];
    }

    return {
      memoryKey: row.memory_key,
      recallCount: row.recall_count,
      helpfulCount: row.helpful_count,
      unhelpfulCount: row.unhelpful_count,
      trustScore: row.trust_score,
      queryHashes: parsedHashes,
      lastRecalledAt: row.last_recalled_at,
      lastFeedbackAt: row.last_feedback_at,
      updatedAt: row.updated_at,
    };
  }

  private async persistJsonMirror(): Promise<void> {
    if (!this.persistencePath || !this.persistencePath.endsWith('.json')) {
      return;
    }
    if (this.batchDepth > 0) {
      this.batchDirty = true;
      return;
    }
    try {
      const allRows = this.db.prepare('SELECT * FROM zavorth_memory_trust ORDER BY memory_key ASC').all() as SqliteTrustRow[];
      const entries = allRows.map((row) => this.mapRowToEntry(row));
      const dir = path.dirname(this.persistencePath);
      if (!fs.existsSync(dir)) {
        await fs.promises.mkdir(dir, { recursive: true });
      }
      const data = JSON.stringify(entries, null, 2);
      const tmpPath = `${this.persistencePath}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      await fs.promises.writeFile(tmpPath, data, 'utf8');
      await fs.promises.rename(tmpPath, this.persistencePath);
    } catch (error: unknown) {
      logger.warn('[MemoryTrustLedger] Failed to sync JSON mirror:', error);
    }
  }

  public async flush(): Promise<void> {
    await this.persistJsonMirror();
  }

  public getTrustSync(memoryKey: string): MemoryTrustEntry {
    const selectStmt = this.db.prepare('SELECT * FROM zavorth_memory_trust WHERE memory_key = ?');
    const existing = selectStmt.get(memoryKey) as SqliteTrustRow | undefined;
    if (existing) {
      return this.mapRowToEntry(existing);
    }

    const defaultEntry: MemoryTrustEntry = {
      memoryKey,
      recallCount: 0,
      helpfulCount: 0,
      unhelpfulCount: 0,
      trustScore: 0.5,
      queryHashes: [],
      lastRecalledAt: null,
      lastFeedbackAt: null,
      updatedAt: this.clock().toISOString(),
    };

    const insertStmt = this.db.prepare(`
      INSERT INTO zavorth_memory_trust (
        memory_key,
        recall_count,
        helpful_count,
        unhelpful_count,
        trust_score,
        query_hashes_json,
        last_recalled_at,
        last_feedback_at,
        updated_at
      ) VALUES (?, 0, 0, 0, 0.5, '[]', NULL, NULL, ?)
    `);

    insertStmt.run(memoryKey, defaultEntry.updatedAt);
    return defaultEntry;
  }

  public async getTrust(memoryKey: string): Promise<MemoryTrustEntry> {
    const entry = this.getTrustSync(memoryKey);
    await this.persistJsonMirror();
    return entry;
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
      await this.persistJsonMirror();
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

    const newRecallCount = current.recallCount + 1;
    const nowIso = this.clock().toISOString();
    const queryHashesJson = JSON.stringify(Array.from(hashes));

    const updateStmt = this.db.prepare(`
      UPDATE zavorth_memory_trust
      SET recall_count = ?,
          query_hashes_json = ?,
          last_recalled_at = ?,
          updated_at = ?
      WHERE memory_key = ?
    `);

    updateStmt.run(newRecallCount, queryHashesJson, nowIso, nowIso, memoryKey);
    await this.persistJsonMirror();

    return {
      ...current,
      recallCount: newRecallCount,
      queryHashes: Array.from(hashes),
      lastRecalledAt: nowIso,
      updatedAt: nowIso,
    };
  }

  public async recordGrounded(memoryKey: string): Promise<MemoryTrustEntry> {
    const current = await this.getTrust(memoryKey);
    const updatedTrust = Math.min(1.0, Math.round((current.trustScore + 0.05) * 100) / 100);
    const newHelpfulCount = current.helpfulCount + 1;
    const nowIso = this.clock().toISOString();

    const updateStmt = this.db.prepare(`
      UPDATE zavorth_memory_trust
      SET helpful_count = ?,
          trust_score = ?,
          last_feedback_at = ?,
          updated_at = ?
      WHERE memory_key = ?
    `);

    updateStmt.run(newHelpfulCount, updatedTrust, nowIso, nowIso, memoryKey);
    await this.persistJsonMirror();

    return {
      ...current,
      helpfulCount: newHelpfulCount,
      trustScore: updatedTrust,
      lastFeedbackAt: nowIso,
      updatedAt: nowIso,
    };
  }

  public async recordUnhelpful(memoryKey: string): Promise<MemoryTrustEntry> {
    const current = await this.getTrust(memoryKey);
    const updatedTrust = Math.max(0.0, Math.round((current.trustScore - 0.1) * 100) / 100);
    const newUnhelpfulCount = current.unhelpfulCount + 1;
    const nowIso = this.clock().toISOString();

    const updateStmt = this.db.prepare(`
      UPDATE zavorth_memory_trust
      SET unhelpful_count = ?,
          trust_score = ?,
          last_feedback_at = ?,
          updated_at = ?
      WHERE memory_key = ?
    `);

    updateStmt.run(newUnhelpfulCount, updatedTrust, nowIso, nowIso, memoryKey);
    await this.persistJsonMirror();

    return {
      ...current,
      unhelpfulCount: newUnhelpfulCount,
      trustScore: updatedTrust,
      lastFeedbackAt: nowIso,
      updatedAt: nowIso,
    };
  }

  public async recordRefuted(memoryKey: string, penalty = 0.25): Promise<MemoryTrustEntry> {
    const current = await this.getTrust(memoryKey);
    const updatedTrust = Math.max(0.0, Math.round((current.trustScore - penalty) * 100) / 100);
    const newUnhelpfulCount = current.unhelpfulCount + 1;
    const nowIso = this.clock().toISOString();

    const updateStmt = this.db.prepare(`
      UPDATE zavorth_memory_trust
      SET unhelpful_count = ?,
          trust_score = ?,
          last_feedback_at = ?,
          updated_at = ?
      WHERE memory_key = ?
    `);

    updateStmt.run(newUnhelpfulCount, updatedTrust, nowIso, nowIso, memoryKey);
    await this.persistJsonMirror();

    return {
      ...current,
      unhelpfulCount: newUnhelpfulCount,
      trustScore: updatedTrust,
      lastFeedbackAt: nowIso,
      updatedAt: nowIso,
    };
  }

  public async listAll(): Promise<readonly MemoryTrustEntry[]> {
    const allRows = this.db.prepare('SELECT * FROM zavorth_memory_trust ORDER BY memory_key ASC').all() as SqliteTrustRow[];
    return allRows.map((row) => this.mapRowToEntry(row));
  }

  public async purge(memoryKey: string): Promise<boolean> {
    const deleteStmt = this.db.prepare('DELETE FROM zavorth_memory_trust WHERE memory_key = ?');
    const result = deleteStmt.run(memoryKey);
    const deleted = (result.changes ?? 0) > 0;
    if (deleted) {
      await this.persistJsonMirror();
    }
    return deleted;
  }

  public close(): void {
    try {
      this.db.close();
    } catch (error: unknown) {
      logger.warn('[MemoryTrustLedger] Error closing database:', error);
    }
  }
}