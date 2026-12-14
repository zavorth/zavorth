import fs from 'node:fs';
import path from 'node:path';
import {
  SESSION_EVENT_LOG_VERSION,
  SessionLogEventSchema,
  deriveMessages,
  type DerivedSessionMessage,
  type SessionLogEvent,
} from '../domain/SessionEventLogProjection.js';
import {
  openUnifiedSqliteConnection,
  type ISqliteConnection,
} from '../../../shared/persistence/ISqliteConnection.js';
import {
  runDomainSqliteMigrations,
  type DomainSqliteMigrationStep,
} from '../../../shared/persistence/DomainSqliteMigrator.js';

export type SessionAppendInput =
  | { readonly kind: 'turn.user'; readonly messageId: string; readonly content: string }
  | { readonly kind: 'turn.assistant_delta'; readonly messageId: string; readonly delta: string }
  | { readonly kind: 'turn.assistant_complete'; readonly messageId: string; readonly content: string }
  | {
      readonly kind: 'tool.call';
      readonly messageId: string;
      readonly callId: string;
      readonly toolName: string;
      readonly status: 'started' | 'completed' | 'failed';
      readonly summary?: string;
    };

const SESSION_EVENT_LOG_MIGRATIONS: readonly DomainSqliteMigrationStep[] = [
  {
    version: 1,
    name: 'session_events_wal_v1',
    upSql: `
      CREATE TABLE IF NOT EXISTS session_events (
        session_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (session_id, seq)
      );
      CREATE INDEX IF NOT EXISTS idx_session_events_session_seq
        ON session_events (session_id, seq ASC);
    `,
    downSql: `
      DROP INDEX IF EXISTS idx_session_events_session_seq;
      DROP TABLE IF EXISTS session_events;
    `,
  },
];

/**
 * Append-only SQLite WAL session event store with O(1) indexed sequence
 * allocation (multi-process safe via atomic transactions), boundary Zod
 * validation, pure projection derivation (`deriveMessages`), and one-time
 * idempotent import of legacy `.jsonl` files.
 */
export class SessionEventLog {
  readonly #baseDir: string;
  readonly #conn: ISqliteConnection;
  readonly #importedSessions = new Set<string>();

  constructor(baseDir: string, conn?: ISqliteConnection) {
    this.#baseDir = baseDir;
    fs.mkdirSync(this.#baseDir, { recursive: true });
    this.#conn = conn ?? openUnifiedSqliteConnection(path.join(this.#baseDir, 'session-events.db'));
    runDomainSqliteMigrations(this.#conn, 'session_events', SESSION_EVENT_LOG_MIGRATIONS);
  }

  private getLegacyJsonlPath(sessionId: string): string {
    const safeId = sessionId.replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(this.#baseDir, `${safeId}.v${SESSION_EVENT_LOG_VERSION}.jsonl`);
  }

  private importLegacyJsonlIfNeeded(sessionId: string): void {
    if (this.#importedSessions.has(sessionId)) {
      return;
    }
    this.#importedSessions.add(sessionId);

    const legacyPath = this.getLegacyJsonlPath(sessionId);
    if (!fs.existsSync(legacyPath)) {
      return;
    }
    const existingCount = this.#conn
      .prepare('SELECT COUNT(*) AS cnt FROM session_events WHERE session_id = ?')
      .get(sessionId) as { cnt?: number } | undefined;
    if ((existingCount?.cnt ?? 0) > 0) {
      return;
    }

    const raw = fs.readFileSync(legacyPath, 'utf8');
    const parsedEvents: SessionLogEvent[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const validated = SessionLogEventSchema.safeParse(JSON.parse(trimmed));
        if (validated.success) {
          parsedEvents.push(validated.data);
        }
      } catch {
        // Skip corrupt trailing line from legacy JSONL files without losing valid events.
        continue;
      }
    }
    if (parsedEvents.length === 0) {
      return;
    }
    this.#conn.transaction(() => {
      const insert = this.#conn.prepare(
        'INSERT OR IGNORE INTO session_events (session_id, seq, payload_json, created_at) VALUES (?, ?, ?, ?)',
      );
      for (const evt of parsedEvents) {
        insert.run(sessionId, evt.seq, JSON.stringify(evt), evt.timestamp);
      }
    });
  }

  public readEvents(sessionId: string): readonly SessionLogEvent[] {
    this.importLegacyJsonlIfNeeded(sessionId);
    const rows = this.#conn
      .prepare('SELECT payload_json FROM session_events WHERE session_id = ? ORDER BY seq ASC')
      .all(sessionId) as Array<{ payload_json: string }>;
    const events: SessionLogEvent[] = [];
    for (const row of rows) {
      const validated = SessionLogEventSchema.safeParse(JSON.parse(row.payload_json));
      if (validated.success) {
        events.push(validated.data);
      }
    }
    return events;
  }

  public append(sessionId: string, input: SessionAppendInput): SessionLogEvent {
    this.importLegacyJsonlIfNeeded(sessionId);
    return this.#conn.transaction(() => {
      const row = this.#conn
        .prepare('SELECT COALESCE(MAX(seq) + 1, 0) AS nextSeq FROM session_events WHERE session_id = ?')
        .get(sessionId) as { nextSeq?: number } | undefined;
      const nextSeq = Number(row?.nextSeq ?? 0);
      const timestamp = new Date().toISOString();
      const event = SessionLogEventSchema.parse({
        version: SESSION_EVENT_LOG_VERSION,
        seq: nextSeq,
        timestamp,
        sessionId,
        ...input,
      });
      this.#conn
        .prepare('INSERT INTO session_events (session_id, seq, payload_json, created_at) VALUES (?, ?, ?, ?)')
        .run(sessionId, event.seq, JSON.stringify(event), timestamp);
      return event;
    });
  }

  public deriveConversationMessages(sessionId: string): readonly DerivedSessionMessage[] {
    return deriveMessages(this.readEvents(sessionId));
  }

  public close(): void {
    this.#conn.close();
  }
}

const sharedEventLogs = new Map<string, SessionEventLog>();

export function getSharedSessionEventLog(baseDir: string): SessionEventLog {
  const key = path.resolve(baseDir);
  const existing = sharedEventLogs.get(key);
  if (existing) {
    return existing;
  }
  const created = new SessionEventLog(key);
  sharedEventLogs.set(key, created);
  return created;
}
