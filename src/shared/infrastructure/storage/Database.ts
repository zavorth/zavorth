import { logger } from '../../../logger.js';
import DatabaseLib, { Database as SQLiteDatabase } from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import crypto from 'node:crypto';
import { config } from '../../config/index.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { CHANNEL_IDS } from '../../../domain/channels/catalog/ChannelIdentifiers.js';

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return String(error);
}

interface SqliteDriver {
  new (filename: string): SQLiteDatabase;
}

function getDatabaseKey(): Buffer | null {
  const rawKey = String(config.dbEncryptionKey || '').trim();
  let baseKey: string | Buffer | null = rawKey;
  if (!rawKey) {
    baseKey = getOrCreateFileKey();
  }
  if (!baseKey) {
    return null;
  }
  const keyBuffer = crypto.createHash('sha256').update(baseKey).digest();
  return crypto.createHash('sha256').update(Buffer.concat([keyBuffer, Buffer.from(':zavorth-db-cipher')])).digest();
}

function getOrCreateFileKey(): string | null {
  const keyFile = String(config.dbEncryptionKeyFile || '').trim();
  if (!keyFile) {
    return null;
  }
  try {
    if (!fs.existsSync(keyFile)) {
      fs.mkdirSync(path.dirname(keyFile), { recursive: true });
      const generated = crypto.randomBytes(32).toString('base64');
      fs.writeFileSync(keyFile, generated, 'utf8');
      return generated;
    }
    return fs.readFileSync(keyFile, 'utf8').trim() || null;
  } catch (error: unknown) {logger.error(`Failed to read or create database key file: ${getErrorMessage(error)}`);
    return null;
  }
}

function resolveSqliteConstructor(mode: string, driverPackages: string[]): {
  constructorRef: SqliteDriver | null;
  driverPackage: string | null;
  reason: string;
} {
  if (mode === 'off') {
    return {
      constructorRef: DatabaseLib,
      driverPackage: 'better-sqlite3',
      reason: 'encryption disabled',
    };
  }
  for (const packageName of driverPackages) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const module = require(packageName);
      const constructorRef = (module.default || module.Database || module) as SqliteDriver | null;
      if (typeof constructorRef === 'function') {
        return {
          constructorRef,
          driverPackage: packageName,
          reason: `loaded ${packageName}`,
        };
      }
    } catch (error: unknown) {logger.debug(`Failed to load SQLite driver ${packageName}: ${getErrorMessage(error)}`);
    }
  }
  return {
    constructorRef: null,
    driverPackage: null,
    reason: `SQLCipher driver unavailable: ${driverPackages.join(', ')}`,
  };
}

function applySqlCipherPragmas(db: SQLiteDatabase, key: Buffer): void {
  const hex = key.toString('hex');
  db.exec(`
    PRAGMA key = "x'${hex}'";
    PRAGMA cipher_page_size = 4096;
    PRAGMA kdf_iter = 256000;
    PRAGMA cipher_memory_security = ON;
  `);
}

export interface DatabaseHealthBatchReport {
  databasePath: string;
  databaseName: string;
  exists: boolean;
  pageCount: number;
  pageSize: number;
  journalMode: string;
  walSizeBytes: number;
  walState: 'none' | 'normal_active' | 'stale_large' | 'orphaned';
  orphanedFiles: string[];
  integrity: 'ok' | 'corrupt' | 'unreadable';
  tablesCount: number;
  reparable: boolean;
  notes: string[];
}

export class Database {
  private static instance: Database | null = null;
  private static initPromise: Promise<Database> | null = null;
  private db!: SQLiteDatabase;

  private constructor() {}

  private initSync(): void {
    const dataDir = path.dirname(config.dbPath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    const mode = (process.env.ZAVORTH_DB_SQLCIPHER_MODE || process.env.ZAVORTH_MEMORY_SQLCIPHER_MODE || 'off').trim().toLowerCase();
    const driverPackages = (process.env.ZAVORTH_MEMORY_SQLCIPHER_DRIVER_PACKAGES || 'better-sqlite3-multiple-ciphers').split(',').map(s => s.trim()).filter(Boolean);
    const key = getDatabaseKey();

    const sqlite = resolveSqliteConstructor(mode, driverPackages);
    const existedBefore = config.dbPath !== ':memory:' && fs.existsSync(config.dbPath);

    if (mode === 'required' && (!sqlite.constructorRef || !key)) {
      const reason = !key ? 'Encryption key missing' : sqlite.reason;
      throw new Error(`SQLite database could not be initialized securely: ${reason}`);
    }

    let dbInstance: SQLiteDatabase | null = null;
    let openedWithKey = false;

    if (mode !== 'off' && sqlite.constructorRef && key) {
      try {
        const DatabaseConstructor = sqlite.constructorRef;
        dbInstance = new DatabaseConstructor(config.dbPath);
        applySqlCipherPragmas(dbInstance, key);
        dbInstance.prepare("PRAGMA user_version").get();
        openedWithKey = true;
      } catch (error: unknown) {
        if (existedBefore && dbInstance) {
          try {
            dbInstance.close();
          } catch (closeError: unknown) {
            logger.error(`Failed to close database during migration failure: ${getErrorMessage(closeError)}`);
          }
        }
        dbInstance = null;

        if (existedBefore) {
          try {
            const DatabaseConstructor = sqlite.constructorRef;
            const plainDb = new DatabaseConstructor(config.dbPath);
            plainDb.prepare("PRAGMA user_version").get();

            plainDb.pragma('journal_mode = DELETE');
            const hex = key.toString('hex');
            plainDb.exec(`PRAGMA rekey = "x'${hex}'";`);
            plainDb.close();

            dbInstance = new DatabaseConstructor(config.dbPath);
            applySqlCipherPragmas(dbInstance, key);
            dbInstance.prepare("PRAGMA user_version").get();
            openedWithKey = true;
          } catch (migrationError: unknown) {
            if (dbInstance) {
              try {
                dbInstance.close();
              } catch (closeError: unknown) {
                logger.error(`Failed to close database during migration failure: ${getErrorMessage(closeError)}`);
              }
              dbInstance = null;
            }
            throw new Error(`SQLite database exists but key is invalid and plaintext migration failed: ${getErrorMessage(migrationError)}`);
          }
        } else {
          throw error;
        }
      }
    }

    if (!dbInstance) {
      const DatabaseConstructor = DatabaseLib;
      dbInstance = new DatabaseConstructor(config.dbPath);
    }

    this.db = dbInstance;

    // The host, the CLI and parallel test workers can share one database file.
    // SQLite reports SQLITE_BUSY immediately for the journal-mode switch and
    // the schema writes below, so wait for the peer connection instead of
    // failing the whole boot with "database is locked".
    this.db.pragma('busy_timeout = 5000');
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('temp_store = MEMORY');
    this.db.pragma('foreign_keys = ON');

    this.createTables();
    if (!process.env.ZAVORTH_QUIET) {
      logger.warn(`[V3] SQLite database initialized with \`${sqlite.driverPackage || 'better-sqlite3'}\` at: ${config.dbPath}. Encryption: ${openedWithKey ? 'active' : 'off'}`);
    }
  }

  private async init(): Promise<void> {
    this.initSync();
  }

  public static getInstanceSync(): Database {
    if (Database.instance) {
      return Database.instance;
    }
    const db = new Database();
    db.initSync();
    Database.instance = db;
    Database.initPromise = Promise.resolve(db);
    return db;
  }

  /**
   * Closes and forgets the singleton so test harnesses can isolate stores.
   * Production code never calls this: the runtime keeps one database.
   */
  public static resetForTests(): void {
    if (Database.instance) {
      try {
        Database.instance.close();
      } catch (error) { logger.debug('Ignore close failures during teardown.', error); }
    }
    Database.instance = null;
    Database.initPromise = null;
  }

  public static async getInstance(): Promise<Database> {
    if (Database.instance) {
      return Database.instance;
    }
    if (!Database.initPromise) {
      Database.initPromise = (async () => {
        const db = new Database();
        await db.init();
        Database.instance = db;
        return db;
      })();
    }
    return Database.initPromise;
  }

  public static getActiveInstance(): Database | null {
    return Database.instance;
  }

  public getRawDb(): SQLiteDatabase {
    return this.db;
  }

  public run(sql: string, params: unknown[] = []): void {
    try {
      this.db.prepare(sql).run(...params);
    } catch (error: unknown) { const err = asErrorLike(error); logger.error('SQL Error (RUN):', err, '\\nSQL:', sql);
      throw error;
    }
  }

  public get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T | undefined {
    try {
      return this.db.prepare(sql).get(...params) as T | undefined;
    } catch (error: unknown) { const err = asErrorLike(error); logger.error('SQL Error (GET):', err, '\\nSQL:', sql);
      throw error;
    }
  }

  public all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    try {
      return this.db.prepare(sql).all(...params) as T[];
    } catch (error: unknown) { const err = asErrorLike(error); logger.error('SQL Error (ALL):', err, '\\nSQL:', sql);
      throw error;
    }
  }

  private createTables(): void {
    const isInsideTransaction = Boolean((this.db as { inTransaction?: boolean }).inTransaction);
    if (!isInsideTransaction) {
      this.db.exec('BEGIN IMMEDIATE;');
    }
    try {
      this.run(`
      CREATE TABLE IF NOT EXISTS system_tasks (
        task_id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        source TEXT,
        chat_id TEXT,
        user_id TEXT,
        raw_message TEXT,
        normalized_message TEXT,
        command_type TEXT,
        intent TEXT,
        target TEXT,
        workspace TEXT,
        risk_level INTEGER,
        status TEXT,
        requires_planning INTEGER,
        requires_approval INTEGER,
        approval_status TEXT,
        planner_used TEXT,
        executor_used TEXT,
        fallback_used INTEGER,
        parent_task_id TEXT,
        actions_planned TEXT,
        actions_executed TEXT,
        target_files TEXT,
        artifacts TEXT,
        stdout_summary TEXT,
        stderr_summary TEXT,
        diff_summary TEXT,
        result_summary TEXT,
        error_summary TEXT,
        rollback_available INTEGER,
        metadata TEXT
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS system_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL DEFAULT (datetime('now')),
        level TEXT,
        category TEXT,
        message TEXT,
        metadata TEXT
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        event_type TEXT NOT NULL,
        task_id TEXT NOT NULL,
        user_id TEXT DEFAULT '',
        user_input TEXT DEFAULT '',
        intent TEXT,
        plan_id TEXT,
        risk_level INTEGER DEFAULT 0,
        policy_decision TEXT DEFAULT 'ALLOWED',
        policy_violations TEXT,
        operational_mode TEXT DEFAULT 'WORKSPACE',
        executor TEXT,
        execution_success INTEGER,
        execution_summary TEXT,
        metadata TEXT DEFAULT '{}'
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_audit_task_id ON audit_log(task_id)`);
    this.run(`CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS permission_requests (
        permission_id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        task_id TEXT,
        executor TEXT NOT NULL,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        scope TEXT NOT NULL,
        workspace TEXT,
        requested_value TEXT,
        resolved_value TEXT,
        reason TEXT NOT NULL,
        requested_by TEXT,
        decided_by TEXT,
        decision_note TEXT,
        metadata TEXT DEFAULT '{}'
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_permission_requests_status ON permission_requests(status)`);
    this.run(`CREATE INDEX IF NOT EXISTS idx_permission_requests_executor_kind ON permission_requests(executor, kind)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS scheduled_tasks (
        id TEXT PRIMARY KEY,
        command TEXT NOT NULL,
        schedule TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_run TEXT,
        next_run TEXT,
        created_by TEXT,
        status TEXT DEFAULT 'active'
      )
    `);
    this.ensureColumn('scheduled_tasks', 'intent_text', 'TEXT');
    this.ensureColumn('scheduled_tasks', 'delivery', `TEXT DEFAULT '${CHANNEL_IDS.telegram}'`);
    this.ensureColumn('scheduled_tasks', 'delivery_target', 'TEXT');
    this.ensureColumn('scheduled_tasks', 'last_status', "TEXT DEFAULT 'idle'");
    this.ensureColumn('scheduled_tasks', 'last_error', 'TEXT');
    this.ensureColumn('scheduled_tasks', 'last_result', 'TEXT');
    this.ensureColumn('scheduled_tasks', 'run_count', 'INTEGER DEFAULT 0');
    this.ensureColumn('scheduled_tasks', 'failure_count', 'INTEGER DEFAULT 0');
    this.ensureColumn('scheduled_tasks', 'budget_json', 'TEXT');
    this.ensureColumn('scheduled_tasks', 'guardrail_json', 'TEXT');
    this.ensureColumn('scheduled_tasks', 'paused_reason', 'TEXT');
    this.ensureColumn('scheduled_tasks', 'last_failure_at', 'TEXT');
    this.ensureColumn('scheduled_tasks', 'consecutive_failures', 'INTEGER DEFAULT 0');
    this.ensureColumn('scheduled_tasks', 'risk_level', 'TEXT');
    this.ensureColumn('scheduled_tasks', 'scope_tags', 'TEXT');

    this.run(`
      CREATE TABLE IF NOT EXISTS scheduled_task_runs (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        duration_ms INTEGER,
        session_id TEXT,
        delivery_status TEXT NOT NULL DEFAULT 'pending',
        retry_attempt INTEGER NOT NULL DEFAULT 0,
        output TEXT,
        error TEXT
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_scheduled_task_runs_task ON scheduled_task_runs(task_id, started_at DESC)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS scheduler_guardrails (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        kill_switch_active INTEGER NOT NULL DEFAULT 0,
        kill_switch_reason TEXT,
        frozen_scopes TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS snippets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    this.run(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_snippets_user_name
      ON snippets(user_id, name)
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS user_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        embedding TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, key)
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS zavorth_skills_telemetry (
        skill_id TEXT PRIMARY KEY,
        use_count INTEGER DEFAULT 0,
        last_executed_at TEXT,
        status TEXT CHECK(status IN ('active', 'archived')) DEFAULT 'active',
        pinned INTEGER DEFAULT 0
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS workspace_write_approvals (
        operation_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        path_hash TEXT NOT NULL,
        path_suffix TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        approved INTEGER DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_workspace_write_approvals_lookup ON workspace_write_approvals(workspace_id, tool_name, operation_id, path_hash, request_hash)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS workspace_command_approvals (
        operation_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        command TEXT NOT NULL,
        args_hash TEXT NOT NULL,
        approved INTEGER DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_workspace_command_approvals_lookup ON workspace_command_approvals(workspace_id, operation_id)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS workspace_host_command_proposals (
        operation_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        command_hash TEXT NOT NULL,
        command_preview_redacted TEXT NOT NULL,
        args_hash TEXT NOT NULL,
        args_preview_redacted TEXT NOT NULL,
        cwd_hash TEXT NOT NULL,
        cwd_suffix TEXT NOT NULL,
        shell INTEGER DEFAULT 0,
        risk_level TEXT NOT NULL,
        reason_redacted TEXT NOT NULL,
        approved INTEGER DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        requires_strong_confirmation INTEGER DEFAULT 0,
        strong_confirmation_phrase TEXT
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_workspace_host_command_proposals_lookup ON workspace_host_command_proposals(workspace_id, operation_id)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS workspace_pty_sessions (
        session_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        shell TEXT NOT NULL,
        cwd_hash TEXT NOT NULL,
        cwd_suffix TEXT NOT NULL,
        risk_level TEXT NOT NULL,
        status TEXT NOT NULL,
        reason_redacted TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_workspace_pty_sessions_lookup ON workspace_pty_sessions(workspace_id, session_id)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS workspace_pty_input_approvals (
        operation_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        input_hash TEXT NOT NULL,
        input_preview_redacted TEXT NOT NULL,
        risk_level TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        requires_strong_confirmation INTEGER DEFAULT 0,
        strong_confirmation_phrase TEXT
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_workspace_pty_input_approvals_lookup ON workspace_pty_input_approvals(workspace_id, session_id, operation_id)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS workspace_trust_entries (
        workspace_id TEXT PRIMARY KEY,
        root_hash TEXT NOT NULL,
        root_suffix TEXT NOT NULL,
        trusted INTEGER DEFAULT 0,
        allow_risk_up_to TEXT DEFAULT 'LOW',
        allow_package_install INTEGER DEFAULT 0,
        allow_network INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS provider_config (
        provider_id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        display_name TEXT NOT NULL,
        base_url TEXT,
        default_model TEXT,
        enabled INTEGER DEFAULT 1,
        requires_api_key INTEGER DEFAULT 1,
        secret_ref TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS provider_secret_refs (
        secret_ref TEXT PRIMARY KEY,
        provider_id TEXT NOT NULL,
        key_fingerprint TEXT NOT NULL,
        key_suffix TEXT NOT NULL,
        secret_store_type TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(provider_id) REFERENCES provider_config(provider_id) ON DELETE CASCADE
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS provider_secret_ciphertexts (
        secret_ref TEXT PRIMARY KEY,
        ciphertext TEXT NOT NULL,
        iv TEXT NOT NULL,
        auth_tag TEXT NOT NULL,
        salt TEXT NOT NULL,
        FOREIGN KEY(secret_ref) REFERENCES provider_secret_refs(secret_ref) ON DELETE CASCADE
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS agent_workspace_config (
        workspace_id TEXT PRIMARY KEY,
        default_provider_id TEXT,
        default_model_id TEXT,
        allowed_capabilities TEXT NOT NULL,
        default_autonomy_profile TEXT NOT NULL,
        allow_developer_mode INTEGER NOT NULL,
        allow_host_power_mode INTEGER NOT NULL,
        allow_pty INTEGER NOT NULL,
        allow_task_mandates INTEGER NOT NULL,
        allow_temporary_directory_trust INTEGER NOT NULL,
        allow_provider_fallback INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    this.run(`
      CREATE TABLE IF NOT EXISTS git_file_locks (
        filepath TEXT PRIMARY KEY,
        subagent_id TEXT,
        locked_at INTEGER,
        expires_at INTEGER
      )
    `);
    this.ensureColumn('git_file_locks', 'expires_at', 'INTEGER');

    this.run(`
      CREATE TABLE IF NOT EXISTS grants (
        grant_id TEXT PRIMARY KEY,
        namespace TEXT NOT NULL,
        action_name TEXT NOT NULL,
        scope TEXT NOT NULL,
        choice TEXT NOT NULL,
        session_id TEXT,
        profile_id TEXT NOT NULL DEFAULT 'default',
        workspace_id TEXT,
        subject_id TEXT,
        source_id TEXT,
        risk_tier TEXT,
        granted_by TEXT NOT NULL,
        granted_at TEXT NOT NULL,
        expires_at TEXT,
        revoked_at TEXT,
        revoke_reason TEXT,
        receipt_id TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}'
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_grants_namespace ON grants(namespace)`);
    this.run(`CREATE INDEX IF NOT EXISTS idx_grants_action_scope ON grants(action_name, scope, revoked_at)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS leases (
        lease_id TEXT PRIMARY KEY,
        namespace TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        channel_id TEXT,
        tool_qualified_name TEXT NOT NULL,
        tool_fingerprint TEXT NOT NULL,
        risk_class_at_grant TEXT NOT NULL,
        allowed_operations_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        grant_reason TEXT NOT NULL,
        grant_source TEXT NOT NULL,
        audit_correlation_id TEXT NOT NULL
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_leases_lookup ON leases(subject_id, tool_qualified_name, workspace_id)`);
    this.run(`CREATE INDEX IF NOT EXISTS idx_leases_namespace ON leases(namespace)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS trust_ledger (
        entity_id TEXT PRIMARY KEY,
        namespace TEXT NOT NULL,
        current_tier TEXT NOT NULL DEFAULT 'base',
        clean_receipt_count INTEGER NOT NULL DEFAULT 0,
        failure_count INTEGER NOT NULL DEFAULT 0,
        evidence_receipt_ids_json TEXT NOT NULL DEFAULT '[]',
        last_graduated_at TEXT,
        last_demoted_at TEXT,
        last_evaluated_at TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}'
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_trust_ledger_namespace ON trust_ledger(namespace)`);
    this.run(`CREATE INDEX IF NOT EXISTS idx_trust_ledger_tier ON trust_ledger(current_tier)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS trust_ledger_receipts (
        receipt_id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        choice TEXT NOT NULL,
        recorded_at TEXT NOT NULL
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_trust_ledger_receipts_entity ON trust_ledger_receipts(entity_id)`);

    this.run(`
      CREATE TABLE IF NOT EXISTS eval_history_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        generated_at TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        posture TEXT NOT NULL CHECK(posture IN ('healthy', 'attention', 'critical', 'unknown')),
        scorecards INTEGER NOT NULL DEFAULT 0,
        datasets INTEGER NOT NULL DEFAULT 0,
        regressions INTEGER NOT NULL DEFAULT 0,
        telemetry_signals INTEGER NOT NULL DEFAULT 0,
        trace_count INTEGER NOT NULL DEFAULT 0,
        failure_events INTEGER NOT NULL DEFAULT 0,
        headline TEXT,
        window_hours INTEGER NOT NULL DEFAULT 0,
        manifest_hash TEXT NOT NULL
      )
    `);
    this.run(`CREATE INDEX IF NOT EXISTS idx_eval_history_entries_generated_at ON eval_history_entries(generated_at DESC)`);
    this.run(`CREATE INDEX IF NOT EXISTS idx_eval_history_entries_captured_at ON eval_history_entries(captured_at DESC)`);

      if (!isInsideTransaction) {
        this.db.exec('COMMIT;');
      }
    } catch (error: unknown) {
      if (!isInsideTransaction) {
        try {
          this.db.exec('ROLLBACK;');
        } catch {
          /* rollback safety */
        }
      }
      throw error;
    }
  }

  /**
   * Executes a database migration inside an atomic BEGIN IMMEDIATE transaction,
   * guaranteeing headless and non-interactive safety in automation and SSH environments.
   */
  public executeHeadlessMigration(migrationName: string, migrationFn: (db: SQLiteDatabase) => void): void {
    const isInsideTransaction = Boolean((this.db as { inTransaction?: boolean }).inTransaction);
    if (!isInsideTransaction) {
      this.db.exec('BEGIN IMMEDIATE;');
    }
    try {
      migrationFn(this.db);
      if (!isInsideTransaction) {
        this.db.exec('COMMIT;');
      }
      logger.info(`[Database] Headless migration '${migrationName}' completed successfully.`);
    } catch (error: unknown) {
      if (!isInsideTransaction) {
        try {
          this.db.exec('ROLLBACK;');
        } catch {
          /* rollback safety */
        }
      }
      const err = asErrorLike(error);
      logger.error(`[Database] Headless migration '${migrationName}' failed:`, err);
      throw error;
    }
  }

  private ensureColumn(tableName: string, columnName: string, definition: string): void {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(tableName) || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(columnName)) {
      throw new Error(`Invalid identifier in ensureColumn: ${tableName}.${columnName}`);
    }
    const columns = this.all<{ name: string }>(`PRAGMA table_info(${tableName})`);
    if (columns.some((entry) => String(entry?.name || '').trim() === columnName)) {
      return;
    }
    try {
      this.run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
    } catch (error: unknown) {const message = getErrorMessage(error).toLowerCase();
      if (message.includes('duplicate column name')) {
        return;
      }
      throw error;
    }
  }

  public rotateKey(newKey: string): void {
    const mode = (process.env.ZAVORTH_DB_SQLCIPHER_MODE || process.env.ZAVORTH_MEMORY_SQLCIPHER_MODE || 'off').trim().toLowerCase();
    if (mode === 'off') {
      throw new Error('Database encryption is disabled. Key rotation is not supported.');
    }

    if (!newKey || typeof newKey !== 'string') {
      throw new Error('Invalid new encryption key provided.');
    }

    // 1. Derive the new encryption key buffer (matching getDatabaseKey logic)
    const keyBuffer = crypto.createHash('sha256').update(newKey).digest();
    const newDerivedKey = crypto.createHash('sha256').update(
      Buffer.concat([keyBuffer, Buffer.from(':zavorth-db-cipher')])
    ).digest();
    const newHex = newDerivedKey.toString('hex');

    // 2. Temporarily switch journal mode away from WAL (rekeying is not supported in WAL mode)
    const currentJournalMode = this.db.pragma('journal_mode', { simple: true }) as string;
    this.db.pragma('journal_mode = DELETE');

    try {
      // 3. Execute PRAGMA rekey using SQLCipher
      this.db.exec(`PRAGMA rekey = "x'${newHex}'";`);

      // 4. Test integrity/access with the new key (the connection is already rekeyed)
      this.db.prepare('PRAGMA user_version').get();
      this.db.prepare('SELECT count(*) FROM snippets').get();
    } catch (error: unknown) {
      // If rekey failed, restore journal mode and throw
      try {
        this.db.pragma(`journal_mode = ${currentJournalMode || 'WAL'}`);
      } catch (restoreError: unknown) {
        logger.error(`Failed to restore journal mode after rekey failure: ${getErrorMessage(restoreError)}`);
      }
      throw new Error(`Failed to rotate database encryption key: ${getErrorMessage(error)}`);
    }

    // 5. Restore the journal mode (typically WAL)
    try {
      this.db.pragma(`journal_mode = ${currentJournalMode || 'WAL'}`);
    } catch (restoreError: unknown) {
      logger.error(`Failed to restore journal mode after rekey: ${getErrorMessage(restoreError)}`);
    }

    // 6. Update configuration and/or key file to persist the new key
    config.dbEncryptionKey = newKey;
    const keyFile = String(config.dbEncryptionKeyFile || '').trim();
    if (keyFile) {
      try {
        fs.mkdirSync(path.dirname(keyFile), { recursive: true });
        fs.writeFileSync(keyFile, newKey, 'utf8');
      } catch (fileError: unknown) {
        logger.error(`Warning: Key rotated in database but failed to write to dbEncryptionKeyFile: ${getErrorMessage(fileError)}`);
      }
    }
  }

  public static inspectHealthBatch(options?: { dataDir?: string }): DatabaseHealthBatchReport[] {
    const targetDir = options?.dataDir || path.dirname(config.dbPath) || path.join(process.cwd(), 'data');
    if (!fs.existsSync(targetDir)) {
      return [];
    }

    const reports: DatabaseHealthBatchReport[] = [];
    const allFiles: string[] = [];
    const scanDir = (dir: string): void => {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            scanDir(fullPath);
          } else if (entry.isFile()) {
            allFiles.push(fullPath);
          }
        }
      } catch (error) { logger.debug('graceful directory scan failure', error); }
    };
    scanDir(targetDir);

    const dbFiles = allFiles.filter((file) => /\.(?:db|sqlite)$/i.test(file));
    const walFiles = allFiles.filter((file) => /\.(?:db|sqlite)-wal$/i.test(file));
    const shmFiles = allFiles.filter((file) => /\.(?:db|sqlite)-shm$/i.test(file));

    // Check for orphaned WAL/SHM files
    const orphanedWal = walFiles.filter((wal) => {
      const baseDb = wal.slice(0, -4);
      return !fs.existsSync(baseDb);
    });
    const orphanedShm = shmFiles.filter((shm) => {
      const baseDb = shm.slice(0, -4);
      return !fs.existsSync(baseDb);
    });

    for (const dbPath of dbFiles) {
      const baseName = path.basename(dbPath);
      const walPath = `${dbPath}-wal`;
      let walSizeBytes = 0;
      if (fs.existsSync(walPath)) {
        try {
          walSizeBytes = fs.statSync(walPath).size;
        } catch {
          walSizeBytes = 0;
        }
      }

      let pageCount = 0;
      let pageSize = 4096;
      let journalMode = 'unknown';
      let integrity: 'ok' | 'corrupt' | 'unreadable' = 'unreadable';
      let tablesCount = 0;
      const notes: string[] = [];

      try {
        const dbHandle = new DatabaseLib(dbPath, { readonly: true, timeout: 2000 });
        try {
          const pageCountRow = dbHandle.pragma('page_count', { simple: true });
          pageCount = typeof pageCountRow === 'number' ? pageCountRow : Number(pageCountRow) || 0;

          const pageSizeRow = dbHandle.pragma('page_size', { simple: true });
          pageSize = typeof pageSizeRow === 'number' ? pageSizeRow : Number(pageSizeRow) || 4096;

          const journalRow = dbHandle.pragma('journal_mode', { simple: true });
          journalMode = String(journalRow || 'unknown').toLowerCase();

          const integrityRow = dbHandle.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
          integrity = integrityRow?.integrity_check === 'ok' ? 'ok' : 'corrupt';

          const tableCountRow = dbHandle.prepare("SELECT count(*) as count FROM sqlite_master WHERE type='table'").get() as { count?: number } | undefined;
          tablesCount = Number(tableCountRow?.count) || 0;
        } finally {
          dbHandle.close();
        }
      } catch (err: unknown) {
        integrity = 'unreadable';
        notes.push(`Inspection failed: ${getErrorMessage(err)}`);
      }

      let walState: DatabaseHealthBatchReport['walState'] = 'none';
      let reparable = false;

      if (walSizeBytes > 0) {
        if (walSizeBytes <= 32 * 1024 * 1024) {
          walState = 'normal_active';
          notes.push(`WAL size ${Math.round(walSizeBytes / 1024)} KB is within normal active bounds (under 32MB).`);
        } else if (walSizeBytes > 64 * 1024 * 1024) {
          walState = 'stale_large';
          reparable = true;
          notes.push(`WAL size ${Math.round(walSizeBytes / (1024 * 1024))} MB exceeded 64MB; WAL checkpoint recommended.`);
        } else {
          walState = 'normal_active';
          notes.push(`WAL size ${Math.round(walSizeBytes / (1024 * 1024))} MB active.`);
        }
      }

      if (integrity === 'corrupt') {
        reparable = true;
        notes.push('PRAGMA integrity_check reported corruption.');
      }

      reports.push({
        databasePath: dbPath,
        databaseName: baseName,
        exists: true,
        pageCount,
        pageSize,
        journalMode,
        walSizeBytes,
        walState,
        orphanedFiles: [],
        integrity,
        tablesCount,
        reparable,
        notes,
      });
    }

    if (orphanedWal.length > 0 || orphanedShm.length > 0) {
      const allOrphans = [...orphanedWal, ...orphanedShm];
      reports.push({
        databasePath: allOrphans[0],
        databaseName: path.basename(allOrphans[0]),
        exists: true,
        pageCount: 0,
        pageSize: 0,
        journalMode: 'unknown',
        walSizeBytes: 0,
        walState: 'orphaned',
        orphanedFiles: allOrphans,
        integrity: 'unreadable',
        tablesCount: 0,
        reparable: true,
        notes: [`Detected ${allOrphans.length} orphaned WAL/SHM file(s) without base database.`],
      });
    }

    return reports;
  }

  public close(): void {
    if (this.db) {
      this.db.close();
    }
    Database.instance = null;
    Database.initPromise = null;
  }
}
