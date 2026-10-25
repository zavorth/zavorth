/**
 * Yjs SQLite Persistence Adapter (PLANO-N Phase 3 & 4 / Frente 2).
 * Stores CRDT deltas and compacted state snapshots directly as binary BLOBs.
 *
 * Implements Safeguard 3: State Compaction & Tombstone GC via Y.encodeStateAsUpdate.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 */

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import * as Y from 'yjs';
import type { CrdtCompactionPolicy } from '../../domain/surface/application/contracts/crdt/CanvasCrdtContract.js';
import { CrdtCompactionPolicySchema } from '../../domain/surface/application/contracts/crdt/CanvasCrdtContract.js';

export interface YjsSqlitePersistenceOptions {
  readonly db?: Database.Database;
  readonly dbPath?: string;
  readonly compactionPolicy?: Partial<CrdtCompactionPolicy>;
}

export class YjsSqlitePersistenceAdapter {
  private readonly db: Database.Database;
  private readonly ownsDb: boolean;
  private readonly compactionPolicy: CrdtCompactionPolicy;
  private readonly updateCounters = new Map<string, number>();

  public constructor(options: YjsSqlitePersistenceOptions = {}) {
    this.compactionPolicy = CrdtCompactionPolicySchema.parse(options.compactionPolicy ?? {});

    if (options.db) {
      this.db = options.db;
      this.ownsDb = false;
    } else {
      const targetPath = options.dbPath ?? path.resolve(process.cwd(), 'data/runtime/canvas-collab/collab.sqlite');
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      this.db = new Database(targetPath);
      this.ownsDb = true;
    }

    this.initializeSchema();
  }

  private initializeSchema(): void {
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS crdt_documents (
        document_name TEXT PRIMARY KEY,
        snapshot BLOB NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS crdt_updates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        document_name TEXT NOT NULL,
        update_data BLOB NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_crdt_updates_doc ON crdt_updates(document_name);
    `);
  }

  /**
   * Loads a document from persistent storage by applying snapshot and subsequent deltas.
   */
  public loadDocument(documentName: string, targetDoc: Y.Doc): Y.Doc {
    const docRow = this.db
      .prepare('SELECT snapshot FROM crdt_documents WHERE document_name = ?')
      .get(documentName) as { snapshot: Buffer } | undefined;

    if (docRow?.snapshot) {
      Y.applyUpdate(targetDoc, new Uint8Array(docRow.snapshot), 'persistence:load');
    }

    const updates = this.db
      .prepare('SELECT update_data FROM crdt_updates WHERE document_name = ? ORDER BY id ASC')
      .all(documentName) as Array<{ update_data: Buffer }>;

    for (const updateRow of updates) {
      if (updateRow.update_data) {
        Y.applyUpdate(targetDoc, new Uint8Array(updateRow.update_data), 'persistence:load');
      }
    }

    return targetDoc;
  }

  /**
   * Stores a binary delta update for a given document.
   * Periodically triggers compaction when update count exceeds the configured threshold.
   */
  public storeUpdate(documentName: string, update: Uint8Array, activeDoc?: Y.Doc): void {
    const now = new Date().toISOString();
    const buffer = Buffer.from(update.buffer, update.byteOffset, update.byteLength);

    this.db
      .prepare('INSERT INTO crdt_updates (document_name, update_data, created_at) VALUES (?, ?, ?)')
      .run(documentName, buffer, now);

    const currentCount = (this.updateCounters.get(documentName) ?? 0) + 1;
    this.updateCounters.set(documentName, currentCount);

    if (
      this.compactionPolicy.enabled &&
      activeDoc &&
      currentCount >= this.compactionPolicy.maxUpdateCountBeforeCompaction
    ) {
      this.compactDocument(documentName, activeDoc);
    }
  }

  /**
   * Compacts all accumulated delta updates into a single snapshot (Safeguard 3: Tombstone GC).
   */
  public compactDocument(documentName: string, doc: Y.Doc): void {
    const compacted = Y.encodeStateAsUpdate(doc);
    const buffer = Buffer.from(compacted.buffer, compacted.byteOffset, compacted.byteLength);
    const now = new Date().toISOString();

    const transaction = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO crdt_documents (document_name, snapshot, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(document_name) DO UPDATE SET snapshot = excluded.snapshot, updated_at = excluded.updated_at`,
        )
        .run(documentName, buffer, now);

      this.db.prepare('DELETE FROM crdt_updates WHERE document_name = ?').run(documentName);
    });

    transaction();
    this.updateCounters.set(documentName, 0);
  }

  public getStoredUpdatesCount(documentName: string): number {
    const result = this.db
      .prepare('SELECT COUNT(*) as count FROM crdt_updates WHERE document_name = ?')
      .get(documentName) as { count: number };
    return result?.count ?? 0;
  }

  public hasStoredSnapshot(documentName: string): boolean {
    const result = this.db
      .prepare('SELECT 1 FROM crdt_documents WHERE document_name = ?')
      .get(documentName);
    return Boolean(result);
  }

  public close(): void {
    if (this.ownsDb) {
      this.db.close();
    }
  }
}
