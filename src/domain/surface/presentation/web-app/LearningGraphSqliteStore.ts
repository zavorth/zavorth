import * as fs from 'node:fs';
import * as path from 'node:path';
import Database from 'better-sqlite3';
import type { GraphSnapshotStore, LearningGraphPayload } from './WebAppRuntimeLearningGraphService.js';
import { logger } from '../../../../logger.js';

/**
 * Local-first SQLite store (WAL mode) persisting knowledge graph snapshots
 * and cached neural embedding vectors without external database servers.
 */
export class LearningGraphSqliteStore implements GraphSnapshotStore {
  private readonly dbPath: string;
  private db: Database.Database | null = null;

  public constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  private ensureDb(): Database.Database | null {
    if (this.db) return this.db;
    try {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
      const instance = new Database(this.dbPath);
      instance.pragma('journal_mode = WAL');
      instance.exec(`
        CREATE TABLE IF NOT EXISTS graph_snapshots (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          payload TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS semantic_vectors (
          doc_id TEXT PRIMARY KEY,
          content_hash TEXT NOT NULL,
          vector_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);
      this.db = instance;
      return instance;
    } catch {
      return null;
    }
  }

  public saveSnapshot(payload: LearningGraphPayload): void {
    const db = this.ensureDb();
    if (!db) return;
    try {
      const stmt = db.prepare(`
        INSERT INTO graph_snapshots (id, payload, updated_at)
        VALUES (1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          payload = excluded.payload,
          updated_at = excluded.updated_at
      `);
      stmt.run(JSON.stringify(payload), Date.now());
    } catch (error) { logger.debug('Non-fatal persistence failure', error); }
  }

  public loadSnapshot(): LearningGraphPayload | null {
    const db = this.ensureDb();
    if (!db) return null;
    try {
      const row = db
        .prepare('SELECT payload FROM graph_snapshots WHERE id = 1')
        .get() as { payload?: string } | undefined;
      if (!row?.payload) return null;
      const parsed: unknown = JSON.parse(row.payload);
      if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as LearningGraphPayload).nodes) &&
        Array.isArray((parsed as LearningGraphPayload).edges)
      ) {
        return parsed as LearningGraphPayload;
      }
      return null;
    } catch {
      return null;
    }
  }

  public getCachedVector(docId: string, contentHash: string): number[] | null {
    const db = this.ensureDb();
    if (!db) return null;
    try {
      const row = db
        .prepare('SELECT content_hash, vector_json FROM semantic_vectors WHERE doc_id = ?')
        .get(docId) as { content_hash?: string; vector_json?: string } | undefined;
      if (!row || row.content_hash !== contentHash || !row.vector_json) {
        return null;
      }
      const parsed: unknown = JSON.parse(row.vector_json);
      return Array.isArray(parsed) && parsed.every((n) => typeof n === 'number')
        ? (parsed as number[])
        : null;
    } catch {
      return null;
    }
  }

  public saveCachedVector(docId: string, contentHash: string, vector: readonly number[]): void {
    const db = this.ensureDb();
    if (!db) return;
    try {
      db.prepare(`
        INSERT INTO semantic_vectors (doc_id, content_hash, vector_json, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(doc_id) DO UPDATE SET
          content_hash = excluded.content_hash,
          vector_json = excluded.vector_json,
          updated_at = excluded.updated_at
      `).run(docId, contentHash, JSON.stringify(vector), Date.now());
    } catch (error) { logger.debug('Non-fatal cache write failure', error); }
  }

  public close(): void {
    if (this.db) {
      try {
        this.db.close();
      } catch (error) { logger.debug('Ignore close errors', error); }
      this.db = null;
    }
  }
}
