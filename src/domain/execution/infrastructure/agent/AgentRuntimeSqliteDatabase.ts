import * as fs from 'fs';
import * as path from 'path';
import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';
import { normalizeAgentWorkflowJobKind } from './UniversalAgentRuntimeTypes.js';

export type AgentRuntimeSqliteDatabaseOptions = {
  db?: SQLiteDatabase;
  dbPath?: string;
};

export function openAgentRuntimeSqliteDatabase(dbPath: string): SQLiteDatabase {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseLib(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  return db;
}

const AGENT_RUNTIME_SCHEMA_MIGRATION_VERSION = 'agent-runtime/001';
const AGENT_RUNTIME_COORDINATION_MIGRATION_VERSION = 'agent-runtime/002';
const AGENT_RUNTIME_TRANSITIONS_MIGRATION_VERSION = 'agent-runtime/003';
const AGENT_RUNTIME_RECEIPTS_MIGRATION_VERSION = 'agent-runtime/004';
const AGENT_RUNTIME_SCHEMA = `
  CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
    status TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    session_id TEXT,
    trace_id TEXT,
    run_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_agent_runs_updated
    ON agent_runs(updated_at DESC, id ASC);
  CREATE INDEX IF NOT EXISTS idx_agent_runs_session
    ON agent_runs(session_id, updated_at DESC, id ASC);
  CREATE INDEX IF NOT EXISTS idx_agent_runs_trace
    ON agent_runs(trace_id, updated_at DESC, id ASC);

  CREATE TABLE IF NOT EXISTS agent_workflow_jobs (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    status TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
    fencing_token INTEGER NOT NULL DEFAULT 0 CHECK (fencing_token >= 0),
    updated_at TEXT NOT NULL,
    next_run_at TEXT,
    lease_owner TEXT,
    lease_expires_at TEXT,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 1 CHECK (max_attempts >= 1),
    job_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_agent_workflow_jobs_updated
    ON agent_workflow_jobs(updated_at DESC, id ASC);
  CREATE INDEX IF NOT EXISTS idx_agent_workflow_jobs_claim
    ON agent_workflow_jobs(status, next_run_at, updated_at, id);
  CREATE INDEX IF NOT EXISTS idx_agent_workflow_jobs_claim_kind
    ON agent_workflow_jobs(kind, status, next_run_at, updated_at, id);
  CREATE INDEX IF NOT EXISTS idx_agent_workflow_jobs_run
    ON agent_workflow_jobs(run_id, updated_at DESC, id ASC);
`;

const AGENT_RUNTIME_TRANSITIONS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS agent_run_workflow_receipts (
    receipt_key TEXT PRIMARY KEY,
    operation_id TEXT NOT NULL,
    request_fingerprint TEXT,
    operation TEXT NOT NULL,
    run_id TEXT NOT NULL,
    job_ids_json TEXT NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('applied', 'stale')),
    reason TEXT,
    created_at TEXT NOT NULL,
    receipt_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_agent_run_workflow_receipts_run
    ON agent_run_workflow_receipts(run_id, created_at DESC, receipt_key ASC);
  CREATE INDEX IF NOT EXISTS idx_agent_run_workflow_receipts_operation
    ON agent_run_workflow_receipts(operation_id, receipt_key ASC);
`;

export class AgentRuntimeSqliteDatabase {
  private readonly db: SQLiteDatabase;
  private readonly ownsDb: boolean;
  private closed = false;

  public constructor(options: AgentRuntimeSqliteDatabaseOptions = {}) {
    this.ownsDb = !options.db;
    if (options.db) {
      this.db = options.db;
    } else if (options.dbPath) {
      this.db = openAgentRuntimeSqliteDatabase(options.dbPath);
    } else {
      throw new Error('Agent runtime SQLite persistence requires an injected database or an explicit dbPath.');
    }

    if (options.db) {
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('busy_timeout = 5000');
      this.db.pragma('synchronous = NORMAL');
      this.db.pragma('foreign_keys = ON');
    }
    this.migrate();
  }

  public get(): SQLiteDatabase {
    if (this.closed) {
      throw new Error('Agent runtime SQLite store is closed.');
    }
    return this.db;
  }

  public close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    if (this.ownsDb) {
      this.db.close();
    }
  }

  private migrate(): void {
    const migrate = this.db.transaction(() => {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS _zavorth_migrations (
          version TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL DEFAULT (datetime('now')),
          receipt_json TEXT
        );
      `);
      const schemaApplied = this.db.prepare(
        'SELECT version FROM _zavorth_migrations WHERE version = ?',
      ).get(AGENT_RUNTIME_SCHEMA_MIGRATION_VERSION);
      if (!schemaApplied) {
        this.db.exec(AGENT_RUNTIME_SCHEMA);
        this.db.prepare(
          'INSERT INTO _zavorth_migrations (version, name) VALUES (?, ?)',
        ).run(AGENT_RUNTIME_SCHEMA_MIGRATION_VERSION, 'agent_runtime_persistence');
      }

      const coordinationApplied = this.db.prepare(
        'SELECT version FROM _zavorth_migrations WHERE version = ?',
      ).get(AGENT_RUNTIME_COORDINATION_MIGRATION_VERSION);
      if (!coordinationApplied) {
        const jobColumns = this.db.prepare('PRAGMA table_info(agent_workflow_jobs)').all() as Array<{ name: string }>;
        if (!jobColumns.some((column) => column.name === 'kind')) {
          this.db.exec(
            "ALTER TABLE agent_workflow_jobs ADD COLUMN kind TEXT NOT NULL DEFAULT 'resume_after_approval'",
          );
        }
        const legacyJobs = this.db.prepare(
          'SELECT id, kind, job_json FROM agent_workflow_jobs',
        ).all() as Array<{ id: string; kind: string; job_json: string }>;
        const updateLegacyKind = this.db.prepare(`
          UPDATE agent_workflow_jobs SET kind = ?, job_json = ? WHERE id = ?
        `);
        for (const row of legacyJobs) {
          const parsed = JSON.parse(row.job_json) as unknown;
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error(`Invalid legacy workflow job payload for ${row.id}.`);
          }
          const record = parsed as Record<string, unknown>;
          const kind = normalizeAgentWorkflowJobKind(record.kind ?? row.kind);
          updateLegacyKind.run(kind, JSON.stringify({ ...record, kind }), row.id);
        }
        const invalidKinds = this.db.prepare(`
          SELECT COUNT(*) AS count FROM agent_workflow_jobs
          WHERE kind NOT IN ('resume_after_approval', 'external_agent_invocation')
        `).get() as { count: number };
        if (invalidKinds.count > 0) {
          throw new Error('Agent workflow job kind backfill produced an unsupported kind.');
        }
        this.db.exec(`
          CREATE INDEX IF NOT EXISTS idx_agent_workflow_jobs_claim_kind
          ON agent_workflow_jobs(kind, status, next_run_at, updated_at, id)
        `);
        const migrationColumns = this.db.prepare('PRAGMA table_info(_zavorth_migrations)').all() as Array<{ name: string }>;
        if (!migrationColumns.some((column) => column.name === 'receipt_json')) {
          this.db.exec('ALTER TABLE _zavorth_migrations ADD COLUMN receipt_json TEXT');
        }
        this.db.prepare(
          'INSERT INTO _zavorth_migrations (version, name) VALUES (?, ?)',
        ).run(AGENT_RUNTIME_COORDINATION_MIGRATION_VERSION, 'agent_runtime_coordination');
      }

      const transitionsApplied = this.db.prepare(
        'SELECT version FROM _zavorth_migrations WHERE version = ?',
      ).get(AGENT_RUNTIME_TRANSITIONS_MIGRATION_VERSION);
      if (!transitionsApplied) {
        this.db.exec(AGENT_RUNTIME_TRANSITIONS_SCHEMA);
        this.db.prepare(
          'INSERT INTO _zavorth_migrations (version, name) VALUES (?, ?)',
        ).run(AGENT_RUNTIME_TRANSITIONS_MIGRATION_VERSION, 'agent_runtime_workflow_transitions');
      }

      const receiptsApplied = this.db.prepare(
        'SELECT version FROM _zavorth_migrations WHERE version = ?',
      ).get(AGENT_RUNTIME_RECEIPTS_MIGRATION_VERSION);
      if (!receiptsApplied) {
        const receiptColumns = this.db.prepare('PRAGMA table_info(agent_run_workflow_receipts)').all() as Array<{ name: string }>;
        if (!receiptColumns.some((column) => column.name === 'request_fingerprint')) {
          this.db.exec('ALTER TABLE agent_run_workflow_receipts ADD COLUMN request_fingerprint TEXT');
        }
        const duplicateOperation = this.db.prepare(`
          SELECT operation_id FROM agent_run_workflow_receipts
          GROUP BY operation_id HAVING COUNT(*) > 1 LIMIT 1
        `).get() as { operation_id: string } | undefined;
        if (duplicateOperation) {
          throw new Error(
            `Cannot enforce workflow receipt identity while operation ${duplicateOperation.operation_id} has multiple receipts.`,
          );
        }
        this.db.exec(`
          CREATE UNIQUE INDEX IF NOT EXISTS ux_agent_run_workflow_receipts_operation
          ON agent_run_workflow_receipts(operation_id)
        `);
        this.db.prepare(
          'INSERT INTO _zavorth_migrations (version, name) VALUES (?, ?)',
        ).run(AGENT_RUNTIME_RECEIPTS_MIGRATION_VERSION, 'agent_runtime_workflow_receipt_identity');
      }
    });
    migrate.immediate();
  }
}
