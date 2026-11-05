import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';
import type { MemoryDatabase } from './MemoryService.js';

/**
 * A SQLite handle with the shape the memory path expects.
 *
 * The runtime uses the shared database; a test uses a private handle, so the
 * facts a test writes never reach the plane of the operator. The handle is
 * the same engine either way: there is no second kind of storage.
 */
export class SqliteMemoryDatabase implements MemoryDatabase {
  private readonly handle: SQLiteDatabase;

  constructor(handle: SQLiteDatabase = new DatabaseLib(':memory:')) {
    this.handle = handle;
  }

  /** The raw handle, for the callers that need the engine itself. */
  public get raw(): SQLiteDatabase {
    return this.handle;
  }

  public run(sql: string, params: unknown[] = []): void {
    this.handle.prepare(sql).run(...(params as never[]));
  }

  public get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T | undefined {
    return this.handle.prepare(sql).get(...(params as never[])) as T | undefined;
  }

  public all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    return this.handle.prepare(sql).all(...(params as never[])) as T[];
  }
}
