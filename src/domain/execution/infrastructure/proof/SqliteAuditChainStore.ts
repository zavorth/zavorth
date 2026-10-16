import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ChainedAuditEntry } from './AuditHashChain.js';

/**
 * SQLite persistence for the unified audit hash chain (Phase 5).
 * Opens with WAL journal mode and NORMAL synchronous level per the
 * architectural rule: crash-safe enough for an audit trail without
 * stalling writers on fsync. better-sqlite3 calls stay synchronous and
 * fast; hot-path non-blocking is owned by ChainedAuditLog's async
 * in-memory buffer on top of this store.
 */
export class SqliteAuditChainStore {
  private readonly db: SQLiteDatabase;
  private closed = false;

  public constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseLib(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.exec(
      `CREATE TABLE IF NOT EXISTS audit_chain (
        sequence INTEGER PRIMARY KEY,
        prev_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL,
        signature TEXT NOT NULL,
        event_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    );
  }

  public insert(entry: ChainedAuditEntry): void {
    this.assertOpen();
    this.db
      .prepare(
        'INSERT INTO audit_chain (sequence, prev_hash, entry_hash, signature, event_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        entry.sequence,
        entry.prevHash,
        entry.entryHash,
        entry.signature,
        JSON.stringify(entry),
        entry.timestamp,
      );
  }

  public insertBatch(entries: readonly ChainedAuditEntry[]): void {
    if (entries.length === 0) {
      return;
    }
    this.assertOpen();
    const insert = this.db.prepare(
      'INSERT INTO audit_chain (sequence, prev_hash, entry_hash, signature, event_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const batch = this.db.transaction((rows: readonly ChainedAuditEntry[]) => {
      for (const entry of rows) {
        insert.run(
          entry.sequence,
          entry.prevHash,
          entry.entryHash,
          entry.signature,
          JSON.stringify(entry),
          entry.timestamp,
        );
      }
    });
    batch(entries);
  }

  public maxSequence(): number {
    this.assertOpen();
    const row = this.db.prepare('SELECT MAX(sequence) AS maxSequence FROM audit_chain').get() as {
      maxSequence: number | null;
    };
    return row.maxSequence ?? 0;
  }

  public listAll(): ChainedAuditEntry[] {
    this.assertOpen();
    const rows = this.db
      .prepare('SELECT event_json FROM audit_chain ORDER BY sequence ASC')
      .all() as Array<{ event_json: string }>;
    return rows.map((row) => JSON.parse(row.event_json) as ChainedAuditEntry);
  }

  public close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new Error('Audit chain store is closed (fail-closed: refusing writes to a shut ledger).');
    }
  }
}
