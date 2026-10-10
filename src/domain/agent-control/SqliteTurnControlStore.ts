/**
 * SqliteTurnControlStore — SQLite persistence for the agent-control domain.
 *
 * Implements the TurnControlStore contract with three dedicated tables:
 * agent_turn_control (ownership + generation), agent_approval_requests
 * (one-time approval consumption with action digest anti-stale), and
 * agent_denial_tally (Hermes circuit breaker consecutive count).
 */

import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type {
  AgentActionDescriptor,
  ApprovalDecision,
  TurnControlStore,
  TurnOwner,
} from './types.js';

type SqliteStatement = {
  run(...params: unknown[]): { changes?: number };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
};

type SqliteDatabase = {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  close(): void;
};

type SqliteConstructor = new (filePath: string) => SqliteDatabase;

export interface SqliteTurnControlStoreOptions {
  dbPath?: string;
}

interface TurnControlRow {
  session_id: string;
  owner: string;
  generation: number;
}

interface ApprovalRequestRow {
  approval_id: string;
  session_id: string;
  action_digest: string;
  tool_name: string;
  tool_args: string;
  risk_class: string;
  surface: string;
  status: string;
  proposed_at: string;
  decided_at: string | null;
  decided_by: string | null;
  modified_args: string | null;
}

interface DenialTallyRow {
  session_id: string;
  consecutive_denials: number;
  last_denial_at: string | null;
}

interface PendingDecision {
  decision: string;
  decidedAt: string;
  decidedBy: string;
  modifiedArgs?: Record<string, unknown>;
}

export class SqliteTurnControlStore implements TurnControlStore {
  private readonly db: SqliteDatabase;
  private readonly dbPath: string;

  constructor(options: SqliteTurnControlStoreOptions = {}) {
    this.dbPath = options.dbPath === ':memory:'
      ? ':memory:'
      : path.resolve(options.dbPath || path.join(process.cwd(), '.zavorth', 'agent-turn-control.db'));

    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    this.db = new (BetterSqlite3 as unknown as SqliteConstructor)(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS agent_turn_control (
        session_id   TEXT PRIMARY KEY,
        owner        TEXT NOT NULL DEFAULT 'agent',
        generation   INTEGER NOT NULL DEFAULT 0,
        updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS agent_approval_requests (
        approval_id   TEXT PRIMARY KEY,
        session_id    TEXT NOT NULL,
        action_digest TEXT NOT NULL,
        tool_name     TEXT NOT NULL,
        tool_args     TEXT NOT NULL,
        risk_class    TEXT NOT NULL,
        surface       TEXT NOT NULL,
        status        TEXT NOT NULL DEFAULT 'pending',
        proposed_at   TEXT NOT NULL,
        decided_at    TEXT,
        decided_by    TEXT,
        modified_args TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_approval_session
        ON agent_approval_requests(session_id, status);

      CREATE TABLE IF NOT EXISTS agent_denial_tally (
        session_id          TEXT PRIMARY KEY,
        consecutive_denials INTEGER NOT NULL DEFAULT 0,
        last_denial_at      TEXT
      );
    `);
  }

  // ==========================================
  // Turn Ownership
  // ==========================================

  async getOwner(sessionId: string): Promise<TurnOwner> {
    const row = this.db
      .prepare('SELECT owner FROM agent_turn_control WHERE session_id = ?')
      .get(sessionId) as TurnControlRow | undefined;
    return (row?.owner as TurnOwner) ?? 'agent';
  }

  async setOwner(sessionId: string, owner: TurnOwner): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT INTO agent_turn_control (session_id, owner, generation, updated_at)
      VALUES (?, ?, 0, datetime('now'))
      ON CONFLICT(session_id) DO UPDATE SET
        owner = excluded.owner,
        updated_at = datetime('now')
    `);
    stmt.run(sessionId, owner);
  }

  async incrementGeneration(sessionId: string): Promise<number> {
    this.ensureRow(sessionId);
    const stmt = this.db.prepare(`
      UPDATE agent_turn_control
      SET generation = generation + 1, updated_at = datetime('now')
      WHERE session_id = ?
    `);
    stmt.run(sessionId);
    const row = this.db
      .prepare('SELECT generation FROM agent_turn_control WHERE session_id = ?')
      .get(sessionId) as TurnControlRow | undefined;
    return row?.generation ?? 0;
  }

  async getGeneration(sessionId: string): Promise<number> {
    const row = this.db
      .prepare('SELECT generation FROM agent_turn_control WHERE session_id = ?')
      .get(sessionId) as TurnControlRow | undefined;
    return row?.generation ?? 0;
  }

  // ==========================================
  // Approval Requests
  // ==========================================

  async insertApprovalRequest(
    sessionId: string,
    descriptor: AgentActionDescriptor,
  ): Promise<string> {
    const approvalId = `apr_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
    const stmt = this.db.prepare(`
      INSERT INTO agent_approval_requests (
        approval_id, session_id, action_digest, tool_name, tool_args,
        risk_class, surface, status, proposed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `);
    stmt.run(
      approvalId,
      sessionId,
      descriptor.actionDigest,
      descriptor.toolName,
      JSON.stringify(descriptor.toolArgs),
      descriptor.riskClass,
      descriptor.surface,
      descriptor.proposedAt,
    );
    return approvalId;
  }

  /** Returns the pending approval id for a session, or null. Observability + test helper. */
  getPendingApprovalId(sessionId: string): string | null {
    const row = this.db
      .prepare(
        `SELECT approval_id FROM agent_approval_requests
         WHERE session_id = ? AND status = 'pending'
         ORDER BY proposed_at DESC LIMIT 1`,
      )
      .get(sessionId) as { approval_id: string } | undefined;
    return row?.approval_id ?? null;
  }

  async recordDecision(
    approvalId: string,
    decision: ApprovalDecision,
    decidedBy: 'human' | 'guardian-llm' | 'policy',
    modifiedArgs?: Record<string, unknown>,
  ): Promise<PendingDecision> {
    const decidedAt = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE agent_approval_requests
      SET status = ?, decided_at = ?, decided_by = ?, modified_args = ?
      WHERE approval_id = ? AND status = 'pending'
    `);
    const result = stmt.run(
      decision,
      decidedAt,
      decidedBy,
      modifiedArgs ? JSON.stringify(modifiedArgs) : null,
      approvalId,
    );
    if (!result.changes) {
      throw new Error(`recordDecision: approval "${approvalId}" not found or already decided`);
    }
    return { decision, decidedAt, decidedBy, modifiedArgs };
  }

  async consumeApproval(
    approvalId: string,
    expectedActionDigest: string,
  ): Promise<PendingDecision | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM agent_approval_requests
         WHERE approval_id = ? AND action_digest = ? AND status != 'pending' AND status != 'consumed'`,
      )
      .get(approvalId, expectedActionDigest) as ApprovalRequestRow | undefined;
    if (!row) {
      return null;
    }

    // One-time consumption: mark as consumed to prevent double-read.
    this.db
      .prepare(`UPDATE agent_approval_requests SET status = 'consumed' WHERE approval_id = ?`)
      .run(approvalId);

    const modifiedArgs = row.modified_args
      ? (JSON.parse(row.modified_args) as Record<string, unknown>)
      : undefined;
    return {
      decision: row.status,
      decidedAt: row.decided_at ?? '',
      decidedBy: row.decided_by ?? 'human',
      modifiedArgs,
    };
  }

  // ==========================================
  // Denial Tally (Hermes circuit breaker)
  // ==========================================

  async recordDenial(sessionId: string): Promise<number> {
    this.db.prepare(`
      INSERT INTO agent_denial_tally (session_id, consecutive_denials, last_denial_at)
      VALUES (?, 1, datetime('now'))
      ON CONFLICT(session_id) DO UPDATE SET
        consecutive_denials = consecutive_denials + 1,
        last_denial_at = datetime('now')
    `).run(sessionId);
    return this.getDenialCount(sessionId);
  }

  async resetDenials(sessionId: string): Promise<void> {
    this.db
      .prepare('DELETE FROM agent_denial_tally WHERE session_id = ?')
      .run(sessionId);
  }

  async getDenialCount(sessionId: string): Promise<number> {
    const row = this.db
      .prepare('SELECT consecutive_denials FROM agent_denial_tally WHERE session_id = ?')
      .get(sessionId) as DenialTallyRow | undefined;
    return row?.consecutive_denials ?? 0;
  }

  // ==========================================
  // Lifecycle
  // ==========================================

  private ensureRow(sessionId: string): void {
    this.db.prepare(`
      INSERT INTO agent_turn_control (session_id, owner, generation, updated_at)
      VALUES (?, 'agent', 0, datetime('now'))
      ON CONFLICT(session_id) DO NOTHING
    `).run(sessionId);
  }

  close(): void {
    this.db.close();
  }
}
