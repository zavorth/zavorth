import fs from 'node:fs';
import path from 'node:path';
import DatabaseLib, { type Database as BetterSqliteDatabase, type Statement } from 'better-sqlite3';

export interface ISqliteStatement {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

/**
 * Agnostic SQLite connection port shared across decisions, grants/leases,
 * Value-Hub, and governance state stores.
 */
export interface ISqliteConnection {
  exec(sql: string): void;
  prepare(sql: string): ISqliteStatement;
  pragma(sql: string, options?: { simple?: boolean }): unknown;
  transaction<T>(fn: () => T): T;
  close(): void;
  readonly raw: BetterSqliteDatabase;
}

export class BetterSqliteConnectionAdapter implements ISqliteConnection {
  public readonly raw: BetterSqliteDatabase;
  private readonly ownsConnection: boolean;

  public constructor(db: BetterSqliteDatabase, ownsConnection = false) {
    this.raw = db;
    this.ownsConnection = ownsConnection;
  }

  public exec(sql: string): void {
    this.raw.exec(sql);
  }

  public prepare(sql: string): ISqliteStatement {
    const stmt: Statement = this.raw.prepare(sql);
    return {
      run: (...params: unknown[]) => stmt.run(...params),
      get: (...params: unknown[]) => stmt.get(...params),
      all: (...params: unknown[]) => stmt.all(...params),
    };
  }

  public pragma(sql: string, options?: { simple?: boolean }): unknown {
    return this.raw.pragma(sql, options);
  }

  public transaction<T>(fn: () => T): T {
    return this.raw.transaction(fn)();
  }

  public close(): void {
    if (this.ownsConnection && this.raw.open) {
      this.raw.close();
    }
  }
}

export function openUnifiedSqliteConnection(dbPath: string): BetterSqliteConnectionAdapter {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const raw = new DatabaseLib(dbPath);
  raw.pragma('busy_timeout = 5000');
  raw.pragma('journal_mode = WAL');
  raw.pragma('synchronous = NORMAL');
  raw.pragma('foreign_keys = ON');
  return new BetterSqliteConnectionAdapter(raw, true);
}
