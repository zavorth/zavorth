/**
 * SqliteEventJournal — Fase W4 durable L2 persistence for the
 * AgentControlEventBus (better-sqlite3, journal_mode=WAL).
 *
 * Layering:
 * - L1 (hot): the in-memory AgentEventRingBuffer (last 500 events per
 *   session) — unchanged.
 * - L2 (durable): every dispatched envelope is appended here synchronously;
 *   ordered cursor replay by sequenceId survives instance disposal and
 *   process restarts.
 *
 * Same infrastructure pattern as SqliteTurnControlStore (WAL, migrate on
 * construction, ':memory:' supported for tests). Zero external dependencies
 * beyond the existing better-sqlite3 package.
 */

import Database from 'better-sqlite3';
import type { AgentControlEventEnvelope } from './AgentControlEventBus.js';

export interface SqliteEventJournalOptions {
  /** SQLite database file (':memory:' supported; a real file is durable). */
  dbPath?: string;
}

interface JournalRow {
  sequence_id: number;
  timestamp: number;
  trace_id: string;
  run_id: string;
  causal_parent_id: string | null;
  type: string;
  payload: string | null;
}

export class SqliteEventJournal {
  private readonly db: Database.Database;
  private readonly dbPath: string;
  private readonly appendStatement: Database.Statement;
  private readonly replayStatement: Database.Statement;
  private readonly replayTypedStatement: Database.Statement;
  private readonly latestStatement: Database.Statement;

  constructor(options: SqliteEventJournalOptions = {}) {
    this.dbPath = options.dbPath ?? ':memory:';
    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS agent_event_journal (
        session_id TEXT NOT NULL,
        sequence_id INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        trace_id TEXT NOT NULL,
        run_id TEXT NOT NULL,
        causal_parent_id TEXT,
        type TEXT NOT NULL,
        payload TEXT,
        PRIMARY KEY (session_id, sequence_id)
      );
      CREATE INDEX IF NOT EXISTS idx_agent_event_journal_session
        ON agent_event_journal (session_id, sequence_id);
    `);
    this.appendStatement = this.db.prepare(`
      INSERT INTO agent_event_journal (
        session_id, sequence_id, timestamp, trace_id, run_id,
        causal_parent_id, type, payload
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.replayStatement = this.db.prepare(`
      SELECT sequence_id, timestamp, trace_id, run_id, causal_parent_id, type, payload
      FROM agent_event_journal
      WHERE session_id = ? AND sequence_id > ?
      ORDER BY sequence_id ASC
      LIMIT ?
    `);
    this.replayTypedStatement = this.db.prepare(`
      SELECT sequence_id, timestamp, trace_id, run_id, causal_parent_id, type, payload
      FROM agent_event_journal
      WHERE session_id = ? AND sequence_id > ? AND type = ?
      ORDER BY sequence_id ASC
      LIMIT ?
    `);
    this.latestStatement = this.db.prepare(`
      SELECT MAX(sequence_id) AS latest FROM agent_event_journal WHERE session_id = ?
    `);
  }

  /** Active journal mode ('wal' for file databases, 'memory' for ':memory:'). */
  journalMode(): string {
    const row = this.db.pragma('journal_mode', { simple: true }) as string | number;
    return String(row).toLowerCase();
  }

  /** Durably appends one dispatched envelope (synchronous, WAL-batched). */
  append(sessionId: string, envelope: AgentControlEventEnvelope): void {
    this.appendStatement.run(
      sessionId,
      envelope.sequenceId,
      envelope.timestamp,
      envelope.traceId,
      envelope.runId,
      envelope.causalParentId ?? null,
      envelope.type,
      envelope.payload === undefined ? null : JSON.stringify(envelope.payload),
    );
  }

  /**
   * L2 cursor replay: every persisted event for the session with sequenceId
   * strictly greater than the cursor, in dispatch order — available even
   * after the producing instance was disposed or the process restarted.
   * Optional pagination (limit) and event-type filtering for audit reads;
   * omitting the options replays the full retained history.
   */
  getEventsAfter(
    sessionId: string,
    sequenceId: number,
    options?: { limit?: number; eventType?: string },
  ): AgentControlEventEnvelope[] {
    // SQLite LIMIT -1 means no limit.
    const limit = options?.limit ?? -1;
    const rows = options?.eventType !== undefined
      ? (this.replayTypedStatement.all(sessionId, sequenceId, options.eventType, limit) as JournalRow[])
      : (this.replayStatement.all(sessionId, sequenceId, limit) as JournalRow[]);
    return rows.map((row) => ({
      sequenceId: row.sequence_id,
      timestamp: row.timestamp,
      sessionId,
      traceId: row.trace_id,
      runId: row.run_id,
      ...(row.causal_parent_id !== null ? { causalParentId: row.causal_parent_id } : {}),
      type: row.type,
      ...(row.payload !== null ? { payload: JSON.parse(row.payload) as Record<string, unknown> } : {}),
    }));
  }

  /** Highest persisted sequenceId for a session (0 when none). */
  latestSequence(sessionId: string): number {
    const row = this.latestStatement.get(sessionId) as { latest: number | null };
    return row.latest ?? 0;
  }

  /** Flushes WAL and closes the database handle. */
  close(): void {
    this.db.pragma('wal_checkpoint(TRUNCATE)');
    this.db.close();
  }
}
