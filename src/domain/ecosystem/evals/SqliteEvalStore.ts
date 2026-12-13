import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runSqliteMigrations } from '../../../shared/persistence/SqliteSchemaMigrator.js';

export interface PersistentEvalScheduleRecord {
  readonly id: string;
  readonly suiteId: string;
  readonly cronExpression: string;
  readonly enabled: boolean;
  readonly updatedAt: string;
}

export interface PersistentEvalRunRecord {
  readonly runId: string;
  readonly suiteId: string;
  readonly status: 'pass' | 'fail' | 'blocked';
  readonly score: number;
  readonly summary: string;
  readonly detailsJson: string;
  readonly createdAt: string;
}

/**
 * Durable SQLite-backed store for ADR-012 stateful evaluations and schedules,
 * replacing volatile in-memory scheduler state across server restarts.
 */
export class SqliteEvalStore {
  readonly #db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.#db = new DatabaseSync(dbPath);
    this.#db.exec('PRAGMA journal_mode = WAL;');
    runSqliteMigrations(this.#db, [
      {
        version: 1,
        name: 'eval_core_schema',
        upSql: `
      CREATE TABLE IF NOT EXISTS eval_schedules (
        id TEXT PRIMARY KEY,
        suite_id TEXT NOT NULL,
        cron_expression TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS eval_runs (
        run_id TEXT PRIMARY KEY,
        suite_id TEXT NOT NULL,
        status TEXT NOT NULL,
        score REAL NOT NULL,
        summary TEXT NOT NULL,
        details_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_eval_runs_suite ON eval_runs(suite_id, created_at DESC);
    `,
      },
    ]);
  }

  public upsertSchedule(record: PersistentEvalScheduleRecord): void {
    this.#db
      .prepare(
        `INSERT INTO eval_schedules (id, suite_id, cron_expression, enabled, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           suite_id = excluded.suite_id,
           cron_expression = excluded.cron_expression,
           enabled = excluded.enabled,
           updated_at = excluded.updated_at`,
      )
      .run(
        record.id,
        record.suiteId,
        record.cronExpression,
        record.enabled ? 1 : 0,
        record.updatedAt,
      );
  }

  public listSchedules(): readonly PersistentEvalScheduleRecord[] {
    const rows = this.#db
      .prepare('SELECT id, suite_id, cron_expression, enabled, updated_at FROM eval_schedules ORDER BY updated_at DESC')
      .all() as Array<{
      id: string;
      suite_id: string;
      cron_expression: string;
      enabled: number;
      updated_at: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      suiteId: row.suite_id,
      cronExpression: row.cron_expression,
      enabled: row.enabled === 1,
      updatedAt: row.updated_at,
    }));
  }

  public recordRun(run: PersistentEvalRunRecord): void {
    this.#db
      .prepare(
        `INSERT INTO eval_runs (run_id, suite_id, status, score, summary, details_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        run.runId,
        run.suiteId,
        run.status,
        run.score,
        run.summary,
        run.detailsJson,
        run.createdAt,
      );
  }

  public listRuns(suiteId?: string, limit = 50): readonly PersistentEvalRunRecord[] {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = (
      suiteId
        ? this.#db
            .prepare(
              'SELECT run_id, suite_id, status, score, summary, details_json, created_at FROM eval_runs WHERE suite_id = ? ORDER BY created_at DESC LIMIT ?',
            )
            .all(suiteId, safeLimit)
        : this.#db
            .prepare(
              'SELECT run_id, suite_id, status, score, summary, details_json, created_at FROM eval_runs ORDER BY created_at DESC LIMIT ?',
            )
            .all(safeLimit)
    ) as Array<{
      run_id: string;
      suite_id: string;
      status: 'pass' | 'fail' | 'blocked';
      score: number;
      summary: string;
      details_json: string;
      created_at: string;
    }>;
    return rows.map((row) => ({
      runId: row.run_id,
      suiteId: row.suite_id,
      status: row.status,
      score: row.score,
      summary: row.summary,
      detailsJson: row.details_json,
      createdAt: row.created_at,
    }));
  }

  public close(): void {
    this.#db.close();
  }
}
