import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { logger } from '../../../../logger.js';

export interface CockpitDatabaseOptions {
  readonly dbPath?: string;
  readonly stateDbPath?: string | null;
}

/**
 * Resolves the canonical SQLite database path shared with gateway conversations
 * unless explicitly overridden for isolated testing or runtime configuration.
 */
export function resolveCanonicalCockpitDbPath(explicitPath?: string): string {
  const trimmed = explicitPath?.trim();
  if (trimmed) {
    return trimmed;
  }
  const envConvDb = process.env.ZAVORTH_GATEWAY_CONVERSATIONS_DB?.trim();
  if (envConvDb) {
    return envConvDb;
  }
  const memoryDir = process.env.MEMORY_DATA_DIR?.trim();
  if (memoryDir) {
    return path.join(memoryDir, 'gateway-conversations.sqlite');
  }
  return path.join(process.cwd(), 'data', 'runtime', 'gateway-conversations.sqlite');
}

/**
 * Canonical SQLite persistence container for Cockpit gateway control operations.
 * Uses Node's built-in node:sqlite DatabaseSync with WAL journaling and strict tables.
 */
export class CockpitDatabase {
  readonly dbPath: string;
  readonly stateDbPath: string | null;
  readonly db: DatabaseSync;
  #closed = false;
  #transactionDepth = 0;

  constructor(options: CockpitDatabaseOptions = {}) {
    this.dbPath = resolveCanonicalCockpitDbPath(options.dbPath);
    this.stateDbPath = options.stateDbPath?.trim() || null;
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(this.dbPath)), { recursive: true });
    }
    this.db = new DatabaseSync(this.dbPath, { timeout: 5_000, readBigInts: false });
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    this.#migrate();
  }

  close(): void {
    if (this.#closed) return;
    this.db.close();
    this.#closed = true;
  }

  runInTransaction<T>(fn: () => T): T {
    if (this.#transactionDepth > 0) {
      const savepoint = `cockpit_sp_${this.#transactionDepth}`;
      this.#transactionDepth += 1;
      this.db.exec(`SAVEPOINT ${savepoint};`);
      try {
        const result = fn();
        this.db.exec(`RELEASE SAVEPOINT ${savepoint};`);
        return result;
      } catch (error) {
        try {
          this.db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}; RELEASE SAVEPOINT ${savepoint};`);
        } catch (error) { logger.debug('Preserve original failure if savepoint rollback cannot execute.', error); }
        throw error;
      } finally {
        this.#transactionDepth -= 1;
      }
    }

    this.#transactionDepth = 1;
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK;');
      } catch (error) { logger.debug('Preserve original failure if rollback cannot execute.', error); }
      throw error;
    } finally {
      this.#transactionDepth = 0;
    }
  }

  hasTable(tableName: string): boolean {
    const row = this.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?;")
      .get(tableName) as { name?: string } | undefined;
    return Boolean(row?.name);
  }

  /**
   * Checks whether a session exists in Cockpit session heads, host conversation channels,
   * or the operational state database (zavorth_sessions).
   */
  hasCanonicalSession(sessionKey: string): boolean {
    const normalized = sessionKey.trim();
    if (!normalized) return false;

    const head = this.db
      .prepare('SELECT session_key FROM cockpit_session_heads WHERE session_key = ?;')
      .get(normalized) as { session_key?: string } | undefined;
    if (head?.session_key) {
      return true;
    }

    if (this.hasTable('host_channels')) {
      const channel = this.db
        .prepare('SELECT id FROM host_channels WHERE id = ? OR dm_key = ? LIMIT 1;')
        .get(normalized, normalized) as { id?: string } | undefined;
      if (channel?.id) {
        return true;
      }
    }

    if (this.hasTable('zavorth_sessions')) {
      const stateSess = this.db
        .prepare('SELECT id FROM zavorth_sessions WHERE id = ? LIMIT 1;')
        .get(normalized) as { id?: string } | undefined;
      if (stateSess?.id) {
        return true;
      }
    }

    if (this.stateDbPath && fs.existsSync(this.stateDbPath)) {
      const extDb = new DatabaseSync(this.stateDbPath, { timeout: 2_000, readBigInts: false });
      try {
        const hasTbl = extDb
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'zavorth_sessions';")
          .get() as { name?: string } | undefined;
        if (hasTbl?.name) {
          const row = extDb
            .prepare('SELECT id FROM zavorth_sessions WHERE id = ? LIMIT 1;')
            .get(normalized) as { id?: string } | undefined;
          if (row?.id) return true;
        }
      } finally {
        extDb.close();
      }
    }

    return false;
  }

  /**
   * Hydrates a session head (and any linear messages from zavorth_messages) if the session
   * exists in host_channels or zavorth_sessions, returning whether the session exists.
   */
  hydrateSessionIfPresent(sessionKey: string, nowMs: number): boolean {
    const normalized = sessionKey.trim();
    if (!normalized) return false;

    const existingHead = this.db
      .prepare('SELECT session_key FROM cockpit_session_heads WHERE session_key = ?;')
      .get(normalized) as { session_key?: string } | undefined;
    if (existingHead?.session_key) {
      return true;
    }

    if (!this.hasCanonicalSession(normalized)) {
      return false;
    }

    const importedMessages = this.#readExternalStateMessages(normalized);
    this.runInTransaction(() => {
      const recheck = this.db
        .prepare('SELECT session_key FROM cockpit_session_heads WHERE session_key = ?;')
        .get(normalized) as { session_key?: string } | undefined;
      if (recheck?.session_key) return;

      let parentId: string | null = null;
      let seq = 1;
      for (const msg of importedMessages) {
        this.db
          .prepare(
            `INSERT INTO cockpit_transcript_entries (
              id, session_key, seq, parent_id, entry_type, role, content_json, target_id, label, created_at
            ) VALUES (?, ?, ?, ?, 'message', ?, ?, NULL, NULL, ?);`,
          )
          .run(
            msg.id,
            normalized,
            seq,
            parentId,
            msg.role,
            JSON.stringify(msg.content),
            msg.createdAtMs,
          );
        parentId = msg.id;
        seq += 1;
      }

      this.db
        .prepare(
          `INSERT INTO cockpit_session_heads (
            session_key, session_id, active_leaf_id, lifecycle_revision,
            archived_at, locked_model_selection, created_at, updated_at
          ) VALUES (?, ?, ?, ?, NULL, 0, ?, ?);`,
        )
        .run(normalized, crypto.randomUUID(), parentId, crypto.randomUUID(), nowMs, nowMs);
    });

    return true;
  }

  #readExternalStateMessages(
    sessionKey: string,
  ): Array<{ id: string; role: string; content: string; createdAtMs: number }> {
    const readFromDb = (
      conn: DatabaseSync,
    ): Array<{ id: string; role: string; content: string; createdAtMs: number }> => {
      const hasTbl = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'zavorth_messages';")
        .get() as { name?: string } | undefined;
      if (!hasTbl?.name) return [];
      const rows = conn
        .prepare(
          `SELECT id, role, content, created_at FROM zavorth_messages
           WHERE session_id = ? AND active = 1 ORDER BY ordinal ASC;`,
        )
        .all(sessionKey) as Array<{ id: string; role: string; content: string; created_at: string }>;
      return rows.map((row) => {
        const parsedTs = Date.parse(row.created_at);
        return {
          id: row.id,
          role: row.role,
          content: row.content,
          createdAtMs: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
        };
      });
    };

    const localRows = readFromDb(this.db);
    if (localRows.length > 0) return localRows;

    if (this.stateDbPath && fs.existsSync(this.stateDbPath)) {
      const extDb = new DatabaseSync(this.stateDbPath, { timeout: 2_000, readBigInts: false });
      try {
        return readFromDb(extDb);
      } finally {
        extDb.close();
      }
    }
    return [];
  }

  #migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cockpit_session_heads (
        session_key TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        active_leaf_id TEXT,
        lifecycle_revision TEXT NOT NULL,
        archived_at INTEGER,
        locked_model_selection INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS cockpit_transcript_entries (
        id TEXT NOT NULL,
        session_key TEXT NOT NULL,
        seq INTEGER NOT NULL,
        parent_id TEXT,
        entry_type TEXT NOT NULL,
        role TEXT,
        content_json TEXT NOT NULL,
        target_id TEXT,
        label TEXT,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (session_key, id),
        FOREIGN KEY (session_key) REFERENCES cockpit_session_heads(session_key) ON DELETE CASCADE
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_cockpit_transcript_seq
        ON cockpit_transcript_entries (session_key, seq);

      CREATE TABLE IF NOT EXISTS cockpit_session_rewinds (
        id TEXT PRIMARY KEY,
        session_key TEXT NOT NULL,
        entry_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        label TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (session_key) REFERENCES cockpit_session_heads(session_key) ON DELETE CASCADE
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_cockpit_rewinds_session
        ON cockpit_session_rewinds (session_key, created_at DESC);

      CREATE TABLE IF NOT EXISTS cockpit_workboards (
        session_key TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        revision INTEGER NOT NULL,
        declared_actions_json TEXT NOT NULL DEFAULT '[]',
        grant_state TEXT NOT NULL DEFAULT 'none',
        updated_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS cockpit_workboard_items (
        id TEXT NOT NULL,
        session_key TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        priority TEXT NOT NULL,
        assignee TEXT,
        position INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (session_key, id),
        FOREIGN KEY (session_key) REFERENCES cockpit_workboards(session_key) ON DELETE CASCADE
      ) STRICT;

      CREATE TABLE IF NOT EXISTS cockpit_device_pending (
        request_id TEXT PRIMARY KEY,
        device_id TEXT NOT NULL,
        public_key TEXT NOT NULL,
        platform TEXT,
        role TEXT NOT NULL,
        roles_json TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        is_repair INTEGER NOT NULL DEFAULT 0,
        ts INTEGER NOT NULL,
        refreshed_at_ms INTEGER,
        expires_at_ms INTEGER NOT NULL
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_cockpit_device_pending_device
        ON cockpit_device_pending (device_id, ts DESC);

      CREATE TABLE IF NOT EXISTS cockpit_device_paired (
        device_id TEXT PRIMARY KEY,
        public_key TEXT NOT NULL,
        platform TEXT,
        operator_label TEXT,
        role TEXT NOT NULL,
        roles_json TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        approved_scopes_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        approved_at_ms INTEGER NOT NULL,
        last_seen_at_ms INTEGER
      ) STRICT;

      CREATE TABLE IF NOT EXISTS cockpit_device_tokens (
        device_id TEXT NOT NULL,
        role TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        rotated_at_ms INTEGER,
        revoked_at_ms INTEGER,
        last_used_at_ms INTEGER,
        PRIMARY KEY (device_id, role),
        FOREIGN KEY (device_id) REFERENCES cockpit_device_paired(device_id) ON DELETE CASCADE
      ) STRICT;

      CREATE TABLE IF NOT EXISTS cockpit_device_audit (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        outcome TEXT NOT NULL,
        severity TEXT NOT NULL,
        policy_id TEXT NOT NULL,
        control_id TEXT NOT NULL,
        reason TEXT,
        caller_device_id TEXT,
        target_device_id TEXT,
        attributes_json TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_cockpit_device_audit_ts
        ON cockpit_device_audit (created_at_ms DESC);

      CREATE TABLE IF NOT EXISTS cockpit_update_state (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL,
        latest_version TEXT NOT NULL,
        update_available INTEGER NOT NULL DEFAULT 0,
        last_checked_at INTEGER,
        running INTEGER NOT NULL DEFAULT 0,
        status_text TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS cockpit_update_runs (
        run_id TEXT PRIMARY KEY,
        ok INTEGER NOT NULL,
        status TEXT NOT NULL,
        channel TEXT NOT NULL,
        before_version TEXT NOT NULL,
        target_version TEXT NOT NULL,
        installed_version TEXT,
        reason TEXT,
        message TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        completed_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS cockpit_meeting_sessions (
        session_id TEXT PRIMARY KEY,
        meeting_url TEXT NOT NULL,
        normalized_url TEXT NOT NULL,
        host TEXT NOT NULL,
        title TEXT NOT NULL,
        transport TEXT NOT NULL,
        mode TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        status TEXT NOT NULL,
        browser_tab_id TEXT,
        node_id TEXT,
        audio_backend TEXT,
        browser_left INTEGER NOT NULL DEFAULT 0,
        notes_json TEXT NOT NULL DEFAULT '[]',
        joined_at INTEGER NOT NULL,
        ended_at INTEGER,
        updated_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS cockpit_meeting_transcripts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        line_index INTEGER NOT NULL,
        speaker TEXT,
        text TEXT NOT NULL,
        observed_at TEXT NOT NULL,
        source_epoch TEXT,
        dedup_key TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES cockpit_meeting_sessions(session_id) ON DELETE CASCADE
      ) STRICT;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_cockpit_meeting_transcripts_dedup
        ON cockpit_meeting_transcripts (session_id, dedup_key);
    `);
  }
}
