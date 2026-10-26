/**
 * SQLite store for durable progress cards.
 *
 * One row per card with the full validated card as JSON so the schema can
 * evolve without migrations losing state. Follows the GrantVaultSqliteStore
 * pattern: injected db, optional dbPath, deterministic now for tests.
 */

import fs from 'fs';
import path from 'path';
import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';
import { v4 as randomUUID } from 'uuid';
import { logger } from '../../../logger.js';
import {
  DurableProgressCardZod,
  type DurableProgressCard,
} from '../../../domain/execution/domain/DurableProgressCard.js';

export interface DurableProgressCardSqliteStoreOptions {
  readonly db?: SQLiteDatabase;
  readonly dbPath?: string;
}

interface ProgressCardRow {
  card_id: string;
  task_id: string;
  session_id: string;
  status: string;
  updated_at: string;
  card_json: string;
}

const TABLE_DDL = `
CREATE TABLE IF NOT EXISTS durable_progress_cards (
  card_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  card_json TEXT NOT NULL
)`;

const TASK_INDEX_DDL =
  'CREATE INDEX IF NOT EXISTS idx_durable_progress_task ON durable_progress_cards (task_id)';
const SESSION_INDEX_DDL =
  'CREATE INDEX IF NOT EXISTS idx_durable_progress_session ON durable_progress_cards (session_id)';

export class DurableProgressCardSqliteStore {
  private static defaultStore: DurableProgressCardSqliteStore | null = null;
  private readonly db: SQLiteDatabase;
  private readonly ownsDb: boolean;

  constructor(options: DurableProgressCardSqliteStoreOptions = {}) {
    if (options.db) {
      this.db = options.db;
      this.ownsDb = false;
    } else {
      const dir = options.dbPath ? path.dirname(options.dbPath) : getDefaultDataDir();
      fs.mkdirSync(dir, { recursive: true });
      const file = options.dbPath ?? path.join(dir, 'progress-cards.db');
      this.db = new DatabaseLib(file);
      this.ownsDb = true;
    }
    this.db.exec(TABLE_DDL);
    this.db.exec(TASK_INDEX_DDL);
    this.db.exec(SESSION_INDEX_DDL);
  }

  public static getDefault(): DurableProgressCardSqliteStore {
    if (!this.defaultStore) {
      this.defaultStore = new DurableProgressCardSqliteStore();
    }
    return this.defaultStore;
  }

  public upsert(card: DurableProgressCard): void {
    const parsed = DurableProgressCardZod.safeParse(card);
    if (!parsed.success) {
      throw new Error(
        `Invalid durable progress card: ${parsed.error.issues
          .map((issue: { path: ReadonlyArray<string | number | symbol>; message: string }) =>
            `${String(issue.path.join('.'))}: ${issue.message}`)
          .join('; ')}`,
      );
    }
    this.db
      .prepare(
        `INSERT INTO durable_progress_cards (card_id, task_id, session_id, status, updated_at, card_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(card_id) DO UPDATE SET
           task_id = excluded.task_id,
           session_id = excluded.session_id,
           status = excluded.status,
           updated_at = excluded.updated_at,
           card_json = excluded.card_json`,
      )
      .run(card.id, card.taskId, card.sessionId, card.status, card.updatedAt, JSON.stringify(card));
  }

  public getByTaskId(taskId: string): DurableProgressCard | null {
    const row = this.db
      .prepare<[string], ProgressCardRow>('SELECT * FROM durable_progress_cards WHERE task_id = ?')
      .get(taskId);
    return row ? this.parseRow(row) : null;
  }

  public listBySession(sessionId: string, limit: number = 50): DurableProgressCard[] {
    const rows = this.db
      .prepare<[string, number], ProgressCardRow>(
        'SELECT * FROM durable_progress_cards WHERE session_id = ? ORDER BY updated_at DESC, rowid DESC LIMIT ?',
      )
      .all(sessionId, Math.max(1, Math.min(200, limit)));
    return rows.map((row) => this.parseRow(row)).filter((card): card is DurableProgressCard => card !== null);
  }

  public deleteByTaskId(taskId: string): boolean {
    const result = this
      .db.prepare('DELETE FROM durable_progress_cards WHERE task_id = ?')
      .run(taskId);
    return result.changes > 0;
  }

  public close(): void {
    if (this.ownsDb) {
      this.db.close();
    }
  }

  private parseRow(row: ProgressCardRow): DurableProgressCard | null {
    try {
      const parsed = DurableProgressCardZod.safeParse(JSON.parse(row.card_json));
      return parsed.success ? parsed.data : null;
    } catch (err: unknown) {
      logger.warn('Durable progress card row is unreadable', {
        cardId: row.card_id,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }
}

export function createProgressCardId(): string {
  return `progress-${randomUUID()}`;
}

function getDefaultDataDir(): string {
  const base = process.env.ZAVORTH_HOME ?? '';
  const root = base ? path.join(base, '.zavorth') : path.join(process.cwd(), '.zavorth');
  return path.join(root, 'data');
}
