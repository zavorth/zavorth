import type { Database as SQLiteDatabase } from 'better-sqlite3';
import type { UniversalAgentRun } from '../UniversalAgentRuntimeTypes.js';
import {
  AgentRuntimeSqliteDatabase,
  type AgentRuntimeSqliteDatabaseOptions,
} from '../AgentRuntimeSqliteDatabase.js';
import {
  getAgentRunVersion,
  hasSameAgentRunData,
  isTerminalAgentRun,
  type AgentRunListOptions,
  type AgentRunStore,
  type AgentRunUpsertOptions,
} from './AgentRunStore.js';

export type SqliteAgentRunStoreOptions = AgentRuntimeSqliteDatabaseOptions & {
  maxRuns?: number;
};

type AgentRunRow = {
  id: string;
  version: number;
  status: UniversalAgentRun['status'];
  updated_at: string;
  run_json: string;
};

const RUN_COLUMNS = 'id, version, status, updated_at, run_json';
const MAX_RUN_PAGE_SIZE = 1000;

export class SqliteAgentRunStore implements AgentRunStore {
  private readonly database: AgentRuntimeSqliteDatabase;
  private readonly maxRuns: number;

  public constructor(options: SqliteAgentRunStoreOptions = {}) {
    this.database = new AgentRuntimeSqliteDatabase(options);
    this.maxRuns = Math.max(1, options.maxRuns || 200);
  }

  public loadRuns(): UniversalAgentRun[] {
    return this.listRuns({ limit: this.maxRuns });
  }

  public listRuns(options: AgentRunListOptions = {}): UniversalAgentRun[] {
    const limit = Math.min(MAX_RUN_PAGE_SIZE, Math.max(1, options.limit || this.maxRuns));
    const cursor = options.cursor;
    const where = cursor
      ? 'WHERE updated_at < ? OR (updated_at = ? AND id > ?)'
      : '';
    const params: Array<string | number> = cursor
      ? [cursor.updatedAt, cursor.updatedAt, cursor.id, limit]
      : [limit];
    const rows = this.database.get().prepare(`
      SELECT ${RUN_COLUMNS}
      FROM agent_runs
      ${where}
      ORDER BY updated_at DESC, id ASC
      LIMIT ?
    `).all(...params) as AgentRunRow[];
    return rows.map((row) => this.mapRow(row));
  }

  public getRun(runId: string): UniversalAgentRun | null {
    const row = this.database.get().prepare(`
      SELECT ${RUN_COLUMNS} FROM agent_runs WHERE id = ?
    `).get(runId) as AgentRunRow | undefined;
    return row ? this.mapRow(row) : null;
  }

  public saveRuns(runs: UniversalAgentRun[]): void {
    const save = this.database.get().transaction(() => {
      for (const run of runs) {
        if (!this.upsertRunInTransaction(run, {})) {
          throw new Error(`Could not persist agent run ${run.id} during the legacy bulk import.`);
        }
      }
    });
    save.immediate();
  }

  public upsertRun(
    run: UniversalAgentRun,
    options: AgentRunUpsertOptions = {},
  ): UniversalAgentRun | null {
    const upsert = this.database.get().transaction(() => this.upsertRunInTransaction(run, options));
    return upsert.immediate();
  }

  public importLegacyRuns(runs: UniversalAgentRun[]): void {
    const importRuns = this.database.get().transaction(() => {
      const markerVersion = 'agent-runtime-json/runs/001';
      const migrated = this.database.get().prepare(
        'SELECT version FROM _zavorth_migrations WHERE version = ?',
      ).get(markerVersion);
      if (migrated) {
        return;
      }
      const target = this.database.get().prepare(
        'SELECT COUNT(*) AS count FROM agent_runs',
      ).get() as { count: number };
      if (target.count > 0 && runs.length > 0) {
        throw new Error('Cannot import JSON runs into a non-empty SQLite run store without a migration receipt.');
      }
      for (const run of runs) {
        if (!this.upsertRunInTransaction(run, {})) {
          throw new Error(`Could not import legacy agent run ${run.id}.`);
        }
      }
      this.database.get().prepare(
        'INSERT INTO _zavorth_migrations (version, name) VALUES (?, ?)',
      ).run(markerVersion, 'agent_runtime_json_runs_cutover');
    });
    importRuns.immediate();
  }

  public close(): void {
    this.database.close();
  }

  public usesAgentRuntimeDatabase(database: SQLiteDatabase): boolean {
    return this.database.get() === database;
  }

  public upsertRunInTransaction(
    run: UniversalAgentRun,
    options: AgentRunUpsertOptions,
  ): UniversalAgentRun | null {
    const db = this.database.get();
    if (!db.inTransaction) {
      throw new Error('Agent run transaction participation requires an active SQLite transaction.');
    }
    const currentRow = db.prepare(`
      SELECT ${RUN_COLUMNS} FROM agent_runs WHERE id = ?
    `).get(run.id) as AgentRunRow | undefined;
    if (!currentRow) {
      if (options.expectedVersion !== undefined) {
        return null;
      }
      const inserted = { ...run, version: getAgentRunVersion(run) };
      db.prepare(`
        INSERT INTO agent_runs (
          id, version, status, updated_at, session_id, trace_id, run_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        inserted.id,
        inserted.version,
        inserted.status,
        inserted.updatedAt,
        inserted.sessionId,
        inserted.traceId,
        JSON.stringify(inserted),
      );
      return inserted;
    }

    const current = this.mapRow(currentRow);
    if (options.expectedVersion !== undefined && currentRow.version !== options.expectedVersion) {
      return null;
    }
    if (isTerminalAgentRun(current)) {
      return current.status === run.status ? current : null;
    }
    if (hasSameAgentRunData(current, run)) {
      return current;
    }

    const persisted = { ...run, version: currentRow.version + 1 };
    const result = db.prepare(`
      UPDATE agent_runs
      SET
        version = ?,
        status = ?,
        updated_at = ?,
        session_id = ?,
        trace_id = ?,
        run_json = ?
      WHERE id = ? AND version = ?
    `).run(
      persisted.version,
      persisted.status,
      persisted.updatedAt,
      persisted.sessionId,
      persisted.traceId,
      JSON.stringify(persisted),
      persisted.id,
      currentRow.version,
    );
    if (result.changes !== 1) {
      throw new Error(`Optimistic concurrency conflict while writing agent run ${run.id}.`);
    }
    return persisted;
  }

  private mapRow(row: AgentRunRow): UniversalAgentRun {
    const parsed = JSON.parse(row.run_json) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error(`Invalid JSON payload for agent run ${row.id}.`);
    }
    const run = parsed as UniversalAgentRun;
    if (run.id !== row.id || run.status !== row.status || run.updatedAt !== row.updated_at) {
      throw new Error(`Inconsistent coordination columns for agent run ${row.id}.`);
    }
    return { ...run, version: row.version };
  }
}
