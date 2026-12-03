/**
 * The sentinel's memory.
 *
 * Violations and egress decisions used to live in arrays inside the process that
 * saw them, which means the security evidence of a run died with the process -
 * the exact opposite of what an audit trail is for. This ledger is one append-only
 * place for both, so a question about what the system saw is answerable after a
 * restart, and by anyone, not only by the component that produced it.
 *
 * Append-only by construction: there is no update and no delete. A record that
 * can be edited is not evidence.
 */

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

import type { EgressEvidence } from './EgressPolicy.js';
import type { SentinelObservation } from './SentinelObservationBus.js';

export type SentinelLedgerKind = 'violation' | 'egress' | 'observation';

export interface SentinelLedgerRecord {
  readonly id: number;
  readonly kind: SentinelLedgerKind;
  readonly reason: string;
  readonly allowed: boolean | null;
  readonly host: string | null;
  readonly method: string | null;
  readonly personaId: string | null;
  readonly sessionId: string | null;
  readonly path: string | null;
  readonly detail: Record<string, unknown> | null;
  readonly at: string;
}

export interface SentinelViolationInput {
  readonly reason: string;
  readonly details?: Record<string, unknown>;
}

export interface SentinelLedgerFilter {
  readonly kind?: SentinelLedgerKind;
  readonly allowed?: boolean;
  readonly host?: string;
  readonly personaId?: string;
  readonly since?: string;
  /** @integerMaximum the returned page, so a read cannot drain memory. */
  readonly limit?: number;
}

export interface SentinelLedgerOptions {
  readonly dbPath?: string;
}

interface LedgerRow {
  id: number;
  kind: string;
  reason: string;
  allowed: number | null;
  host: string | null;
  method: string | null;
  persona_id: string | null;
  session_id: string | null;
  path: string | null;
  detail: string | null;
  at: string;
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'runtime', 'sentinel-ledger.db');
const DEFAULT_PAGE_LIMIT = 100;
const MAX_PAGE_LIMIT = 1000;

/**
 * Append-only security evidence: what was refused, what was permitted, who asked.
 */
export class SentinelViolationLedger {
  private static instance: SentinelViolationLedger | null = null;
  private readonly db: Database.Database;

  private constructor(options?: SentinelLedgerOptions) {
    const dbPath = options?.dbPath ?? DEFAULT_DB_PATH;
    // A fresh checkout has no data/runtime directory. The ledger is the first
    // writer in that case, so it owns creating its own parent directory
    // instead of depending on another component having booted before it.
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sentinel_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL,
        reason TEXT NOT NULL,
        allowed INTEGER,
        host TEXT,
        method TEXT,
        persona_id TEXT,
        session_id TEXT,
        path TEXT,
        detail TEXT,
        at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sentinel_ledger_kind_idx ON sentinel_ledger(kind);
      CREATE INDEX IF NOT EXISTS sentinel_ledger_at_idx ON sentinel_ledger(at);
      CREATE INDEX IF NOT EXISTS sentinel_ledger_host_idx ON sentinel_ledger(host);
    `);
  }

  public static getInstance(options?: SentinelLedgerOptions): SentinelViolationLedger {
    if (!SentinelViolationLedger.instance) {
      SentinelViolationLedger.instance = new SentinelViolationLedger(options);
    }
    return SentinelViolationLedger.instance;
  }

  public static resetForTests(): void {
    SentinelViolationLedger.instance?.close();
    SentinelViolationLedger.instance = null;
  }

  /** Records a security violation the harness or a guard reported. */
  public recordViolation(input: SentinelViolationInput): void {
    this.insert({
      kind: 'violation',
      reason: input.reason,
      allowed: null,
      host: null,
      method: null,
      personaId: null,
      sessionId: null,
      path: null,
      detail: input.details ?? null,
    });
  }

  /** Records one observation a subsystem published on the bus. */
  public recordObservation(observation: SentinelObservation): void {
    this.insert({
      kind: 'observation',
      reason: `${observation.category}:${observation.kind}`,
      allowed: null,
      host: null,
      method: null,
      personaId: observation.personaId ?? null,
      sessionId: observation.sessionId ?? null,
      path: null,
      detail: { summary: observation.summary, ...(observation.detail ?? {}) },
    });
  }

  /** Records one outcome of an egress decision, permitted or refused. */
  public recordEgress(evidence: EgressEvidence): void {
    this.insert({
      kind: 'egress',
      reason: evidence.reason,
      allowed: evidence.allowed,
      host: evidence.host,
      method: evidence.method,
      personaId: evidence.personaId,
      sessionId: evidence.sessionId,
      path: evidence.path ?? null,
      detail: null,
    });
  }

  /** How many records match a filter. */
  public count(filter: SentinelLedgerFilter = {}): number {
    const { clause, params } = buildWhere(filter);
    const row = this.db.prepare(`SELECT COUNT(*) AS total FROM sentinel_ledger${clause}`).get(...params) as {
      total: number;
    };
    return row.total;
  }

  /** A page of records, newest first. */
  public list(filter: SentinelLedgerFilter = {}): readonly SentinelLedgerRecord[] {
    const { clause, params } = buildWhere(filter);
    const limit = Math.min(filter.limit ?? DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT);
    const rows = this.db
      .prepare(`SELECT * FROM sentinel_ledger${clause} ORDER BY id DESC LIMIT ?`)
      .all(...params, limit) as LedgerRow[];
    return rows.map(toRecord);
  }

  public close(): void {
    this.db.close();
  }

  private insert(row: {
    kind: SentinelLedgerKind;
    reason: string;
    allowed: boolean | null;
    host: string | null;
    method: string | null;
    personaId: string | null;
    sessionId: string | null;
    path: string | null;
    detail: Record<string, unknown> | null;
    /** When it happened, in epoch ms. Defaults to now. */
    at?: number;
  }): void {
    this.db
      .prepare(
        `INSERT INTO sentinel_ledger
          (kind, reason, allowed, host, method, persona_id, session_id, path, detail, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.kind,
        row.reason,
        row.allowed === null ? null : row.allowed ? 1 : 0,
        row.host,
        row.method,
        row.personaId,
        row.sessionId,
        row.path,
        row.detail ? JSON.stringify(row.detail) : null,
        // The caller's moment is the record's moment. Stamping "now" here
        // would make a correlate-over-a-window query see the clock of the
        // insert rather than the clock of the event, which is the one thing
        // such a query must not be wrong about.
        new Date(row.at ?? Date.now()).toISOString(),
      );
  }
}

function buildWhere(filter: SentinelLedgerFilter): { clause: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filter.kind) {
    conditions.push('kind = ?');
    params.push(filter.kind);
  }
  if (filter.allowed !== undefined) {
    conditions.push('allowed = ?');
    params.push(filter.allowed ? 1 : 0);
  }
  if (filter.host) {
    conditions.push('host = ?');
    params.push(filter.host);
  }
  if (filter.personaId) {
    conditions.push('persona_id = ?');
    params.push(filter.personaId);
  }
  if (filter.since) {
    conditions.push('at >= ?');
    params.push(filter.since);
  }

  return { clause: conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '', params };
}

function toRecord(row: LedgerRow): SentinelLedgerRecord {
  return {
    id: row.id,
    kind: row.kind === 'egress' ? 'egress' : row.kind === 'observation' ? 'observation' : 'violation',
    reason: row.reason,
    allowed: row.allowed === null ? null : row.allowed === 1,
    host: row.host,
    method: row.method,
    personaId: row.persona_id,
    sessionId: row.session_id,
    path: row.path,
    detail: row.detail ? (JSON.parse(row.detail) as Record<string, unknown>) : null,
    at: row.at,
  };
}
