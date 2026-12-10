/**
 * External Agent Session SQLite Store (PLANO-5 L4).
 *
 * Hardened SQLite-backed storage for external agent session bindings.
 * Replaces legacy JSON files with an ACID table (`external_agent_sessions`),
 * supporting session re-attachment, startup health probes, status management,
 * and one-shot migration with automatic file purge (Zero Dead Code).
 *
 * Strictly typed (Zero any) and EN-First.
 */

import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type {
  ExternalAgentSessionBinding,
  SessionResumeMode,
} from '../../../domain/ecosystem/domain/external-agents/ExternalAgentSessionBinding.js';
import { isValidSessionId } from '../../../domain/ecosystem/domain/external-agents/ExternalAgentSessionBinding.js';
import { logger } from '../../../logger.js';

export type ExternalAgentSessionStatus = 'active' | 'expired' | 'closed';

export interface ExternalAgentSessionRecord extends ExternalAgentSessionBinding {
  readonly status: ExternalAgentSessionStatus;
}

export interface ExternalAgentSessionSqliteStoreRuntime {
  readonly now?: () => Date;
  readonly projectRoot?: string;
  readonly dbPath?: string;
  readonly db?: BetterSqlite3.Database;
}

interface ExternalAgentSessionRow {
  profile_id: string;
  session_id: string;
  transport_kind: string;
  started_at: string;
  last_used_at: string;
  use_count: number;
  status: string;
}

export class ExternalAgentSessionSqliteStore {
  private readonly now: () => Date;
  private readonly db: BetterSqlite3.Database;
  private readonly projectRoot: string;
  private readonly legacyDir: string;

  constructor(runtime: ExternalAgentSessionSqliteStoreRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
    this.projectRoot = runtime.projectRoot ?? process.cwd();
    this.legacyDir = path.join(this.projectRoot, 'data', 'runtime', 'external-agent-sessions');

    if (runtime.db) {
      this.db = runtime.db;
    } else {
      const dbPath = runtime.dbPath ?? path.join(this.projectRoot, 'data', 'runtime', 'external-agent-sessions.sqlite');
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      this.db = new BetterSqlite3(dbPath);
    }

    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS external_agent_sessions (
        profile_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        transport_kind TEXT NOT NULL,
        started_at TEXT NOT NULL,
        last_used_at TEXT NOT NULL,
        use_count INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'active'
      );
      CREATE INDEX IF NOT EXISTS idx_ext_agent_sessions_status ON external_agent_sessions(status);
    `);
  }

  public load(profileId: string): ExternalAgentSessionBinding | null {
    const record = this.loadRecord(profileId);
    if (!record || record.status !== 'active') {
      return null;
    }
    return {
      profileId: record.profileId,
      transportKind: record.transportKind,
      sessionId: record.sessionId,
      createdAt: record.createdAt,
      lastUsedAt: record.lastUsedAt,
      useCount: record.useCount,
    };
  }

  public loadRecord(profileId: string): ExternalAgentSessionRecord | null {
    const stmt = this.db.prepare(
      'SELECT profile_id, session_id, transport_kind, started_at, last_used_at, use_count, status FROM external_agent_sessions WHERE profile_id = ?',
    );
    const row = stmt.get(profileId) as ExternalAgentSessionRow | undefined;
    if (!row) {
      return null;
    }

    return {
      profileId: row.profile_id,
      sessionId: row.session_id,
      transportKind: row.transport_kind as ExternalAgentSessionBinding['transportKind'],
      createdAt: row.started_at,
      lastUsedAt: row.last_used_at,
      useCount: row.use_count,
      status: row.status as ExternalAgentSessionStatus,
    };
  }

  public save(
    profileId: string,
    transportKind: ExternalAgentSessionBinding['transportKind'],
    sessionId: string,
    _resumeMode: SessionResumeMode,
  ): ExternalAgentSessionBinding {
    const nowIso = this.now().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO external_agent_sessions (
        profile_id, session_id, transport_kind, started_at, last_used_at, use_count, status
      ) VALUES (?, ?, ?, ?, ?, 1, 'active')
      ON CONFLICT(profile_id) DO UPDATE SET
        session_id = excluded.session_id,
        transport_kind = excluded.transport_kind,
        last_used_at = excluded.last_used_at,
        use_count = external_agent_sessions.use_count + 1,
        status = 'active'
    `);
    stmt.run(profileId, sessionId, transportKind, nowIso, nowIso);

    const updated = this.load(profileId);
    return (
      updated || {
        profileId,
        transportKind,
        sessionId,
        createdAt: nowIso,
        lastUsedAt: nowIso,
        useCount: 1,
      }
    );
  }

  public updateStatus(profileId: string, status: ExternalAgentSessionStatus): void {
    const stmt = this.db.prepare('UPDATE external_agent_sessions SET status = ? WHERE profile_id = ?');
    stmt.run(status, profileId);
  }

  public clear(profileId: string): void {
    const stmt = this.db.prepare('DELETE FROM external_agent_sessions WHERE profile_id = ?');
    stmt.run(profileId);
  }

  public listSessions(statusFilter?: ExternalAgentSessionStatus): ExternalAgentSessionRecord[] {
    const query = statusFilter
      ? 'SELECT profile_id, session_id, transport_kind, started_at, last_used_at, use_count, status FROM external_agent_sessions WHERE status = ? ORDER BY last_used_at DESC'
      : 'SELECT profile_id, session_id, transport_kind, started_at, last_used_at, use_count, status FROM external_agent_sessions ORDER BY last_used_at DESC';
    const stmt = this.db.prepare(query);
    const rows = (statusFilter ? stmt.all(statusFilter) : stmt.all()) as ExternalAgentSessionRow[];

    return rows.map((row) => ({
      profileId: row.profile_id,
      sessionId: row.session_id,
      transportKind: row.transport_kind as ExternalAgentSessionBinding['transportKind'],
      createdAt: row.started_at,
      lastUsedAt: row.last_used_at,
      useCount: row.use_count,
      status: row.status as ExternalAgentSessionStatus,
    }));
  }

  /**
   * One-shot reader that imports existing JSON files from legacy
   * `data/runtime/external-agent-sessions/*.json` into SQLite and immediately
   * deletes (purges) the legacy files to enforce single-truth and Zero Dead Code.
   */
  public migrateLegacyJsonFilesOneShot(customDir?: string): number {
    const dir = customDir ?? this.legacyDir;
    if (!fs.existsSync(dir)) {
      return 0;
    }

    let count = 0;
    try {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        if (!file.endsWith('.json')) {
          continue;
        }

        const fullPath = path.join(dir, file);
        try {
          const raw = fs.readFileSync(fullPath, 'utf8');
          const parsed = JSON.parse(raw) as {
            binding?: ExternalAgentSessionBinding;
          };
          const binding = parsed?.binding;

          if (binding && isValidSessionId(binding.sessionId) && binding.profileId) {
            const stmt = this.db.prepare(`
              INSERT INTO external_agent_sessions (
                profile_id, session_id, transport_kind, started_at, last_used_at, use_count, status
              ) VALUES (?, ?, ?, ?, ?, ?, 'active')
              ON CONFLICT(profile_id) DO UPDATE SET
                session_id = excluded.session_id,
                transport_kind = excluded.transport_kind,
                last_used_at = excluded.last_used_at,
                use_count = excluded.use_count
            `);
            stmt.run(
              binding.profileId,
              binding.sessionId,
              binding.transportKind || 'cli',
              binding.createdAt || this.now().toISOString(),
              binding.lastUsedAt || this.now().toISOString(),
              binding.useCount || 1,
            );
            count += 1;
          }

          // Atomic purge of the migrated file to prevent two sources of truth
          fs.rmSync(fullPath, { force: true });
        } catch (err: unknown) {
          logger.warn(`[ExternalAgentSessionSqliteStore] Failed migrating legacy session file: ${file}`, err);
          try {
            fs.rmSync(fullPath, { force: true });
          } catch (error) { logger.debug('ignore', error); }
        }
      }

      // If directory is empty, clean it up
      try {
        const remaining = fs.readdirSync(dir);
        if (remaining.length === 0) {
          fs.rmdirSync(dir);
        }
      } catch (error) { logger.debug('ignore directory removal race', error); }
    } catch (readErr: unknown) {
      logger.warn('[ExternalAgentSessionSqliteStore] Could not read legacy session directory', readErr);
    }

    return count;
  }

  /**
   * Probes active sessions at startup and marks stale/dead sessions as expired.
   */
  public probeAndExpireSessions(
    isAlivePredicate?: (session: ExternalAgentSessionRecord) => boolean,
  ): { checked: number; expired: number } {
    const activeSessions = this.listSessions('active');
    let expired = 0;

    for (const session of activeSessions) {
      const isAlive = isAlivePredicate ? isAlivePredicate(session) : true;
      if (!isAlive) {
        this.updateStatus(session.profileId, 'expired');
        expired += 1;
      }
    }

    return { checked: activeSessions.length, expired };
  }

  public close(): void {
    try {
      this.db.close();
    } catch (error) { logger.debug('ignore', error); }
  }
}
