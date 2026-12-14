import type { OrgId } from '../../../../packages/gateway-client-core/src/protocol.js';
import type {
  DecisionAnswer,
  DecisionEvent,
  DecisionReceipt,
  DecisionRequest,
} from '../../../contracts/decision/DecisionContract.js';
import { DecisionError } from '../domain/DecisionErrors.js';
import type {
  DecisionExecutionRecord,
  DecisionListFilter,
  DecisionStorePort,
} from './DecisionStore.js';
import {
  openUnifiedSqliteConnection,
  type ISqliteConnection,
} from '../../../shared/persistence/ISqliteConnection.js';
import {
  backupSqliteFileIfExists,
  runDomainSqliteMigrations,
  type DomainSqliteMigrationStep,
} from '../../../shared/persistence/DomainSqliteMigrator.js';

export const DECISION_STORE_MIGRATIONS: readonly DomainSqliteMigrationStep[] = [
  {
    version: 1,
    name: 'decision_core_schema',
    upSql: `
      CREATE TABLE IF NOT EXISTS decision_requests (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        conversation_id TEXT,
        purpose TEXT NOT NULL,
        option_source TEXT NOT NULL,
        state TEXT NOT NULL,
        revision INTEGER NOT NULL,
        supersedes TEXT,
        group_key TEXT,
        priority INTEGER NOT NULL,
        risk_level TEXT NOT NULL,
        scope TEXT NOT NULL,
        owner_only INTEGER NOT NULL,
        expires_at INTEGER,
        requested_by TEXT NOT NULL,
        request_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS decision_answers (
        decision_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        question_id TEXT NOT NULL,
        selected_option_ids TEXT NOT NULL,
        write_in_text TEXT,
        answered_by TEXT NOT NULL,
        answered_at INTEGER NOT NULL,
        PRIMARY KEY (decision_id, revision, question_id)
      );

      CREATE TABLE IF NOT EXISTS decision_events (
        id TEXT PRIMARY KEY,
        seq INTEGER NOT NULL,
        org_id TEXT NOT NULL,
        decision_id TEXT NOT NULL,
        type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS decision_executions (
        decision_id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        executor_ref TEXT NOT NULL,
        started_at INTEGER,
        finished_at INTEGER,
        outcome TEXT,
        error TEXT
      );

      CREATE TABLE IF NOT EXISTS decision_receipts (
        id TEXT PRIMARY KEY,
        decision_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        outcome TEXT NOT NULL,
        summary TEXT NOT NULL,
        actor TEXT NOT NULL,
        at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_decision_requests_org_state
        ON decision_requests (org_id, state);
      CREATE INDEX IF NOT EXISTS idx_decision_requests_org_conv_state
        ON decision_requests (org_id, conversation_id, state);
      CREATE INDEX IF NOT EXISTS idx_decision_requests_group_created
        ON decision_requests (group_key, created_at);
    `,
    downSql: `
      DROP INDEX IF EXISTS idx_decision_requests_group_created;
      DROP INDEX IF EXISTS idx_decision_requests_org_conv_state;
      DROP INDEX IF EXISTS idx_decision_requests_org_state;
      DROP TABLE IF EXISTS decision_receipts;
      DROP TABLE IF EXISTS decision_executions;
      DROP TABLE IF EXISTS decision_events;
      DROP TABLE IF EXISTS decision_answers;
      DROP TABLE IF EXISTS decision_requests;
    `,
  },
];

export class SqliteDecisionStore implements DecisionStorePort {
  readonly #db: ISqliteConnection;

  constructor(dbPathOrConn: string | ISqliteConnection) {
    if (typeof dbPathOrConn === 'string') {
      backupSqliteFileIfExists(dbPathOrConn);
      this.#db = openUnifiedSqliteConnection(dbPathOrConn);
    } else {
      this.#db = dbPathOrConn;
    }
    this.#migrate();
  }

  #migrate(): void {
    runDomainSqliteMigrations(this.#db, 'decisions', DECISION_STORE_MIGRATIONS);
  }

  saveRequest(request: DecisionRequest): void {
    const existing = this.#db
      .prepare('SELECT org_id FROM decision_requests WHERE id = ?')
      .get(request.id) as { org_id?: string } | undefined;
    if (existing?.org_id && existing.org_id !== request.orgId) {
      throw new DecisionError(
        'conflict',
        `Decision '${request.id}' already belongs to another organization.`,
      );
    }

    this.#db
      .prepare(
        `INSERT INTO decision_requests (
          id, org_id, conversation_id, purpose, option_source, state,
          revision, supersedes, group_key, priority, risk_level, scope,
          owner_only, expires_at, requested_by, request_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          conversation_id = excluded.conversation_id,
          purpose = excluded.purpose,
          option_source = excluded.option_source,
          state = excluded.state,
          revision = excluded.revision,
          supersedes = excluded.supersedes,
          group_key = excluded.group_key,
          priority = excluded.priority,
          risk_level = excluded.risk_level,
          scope = excluded.scope,
          owner_only = excluded.owner_only,
          expires_at = excluded.expires_at,
          requested_by = excluded.requested_by,
          request_json = excluded.request_json,
          updated_at = excluded.updated_at`,
      )
      .run(
        request.id,
        request.orgId,
        request.conversationId ?? null,
        request.purpose,
        request.optionSource,
        request.state,
        request.revision,
        request.supersedes ?? null,
        request.groupKey ?? null,
        request.priority,
        request.riskLevel,
        request.scope,
        request.ownerOnly ? 1 : 0,
        request.expiresAt,
        request.requestedBy,
        JSON.stringify(request),
        request.createdAt,
        request.updatedAt,
      );
  }

  findOrgByDecisionId(decisionId: string): OrgId | null {
    const row = this.#db
      .prepare('SELECT org_id FROM decision_requests WHERE id = ?')
      .get(decisionId) as { org_id?: string } | undefined;
    return row?.org_id ? (row.org_id as OrgId) : null;
  }

  getRequest(orgId: OrgId, decisionId: string): DecisionRequest | null {
    const row = this.#db
      .prepare('SELECT request_json FROM decision_requests WHERE id = ? AND org_id = ?')
      .get(decisionId, orgId) as { request_json?: string } | undefined;
    if (!row?.request_json) return null;
    return JSON.parse(row.request_json) as DecisionRequest;
  }

  listRequests(filter: DecisionListFilter): readonly DecisionRequest[] {
    const clauses: string[] = ['org_id = ?'];
    const params: Array<string | number> = [filter.orgId];

    if (filter.conversationId) {
      clauses.push('conversation_id = ?');
      params.push(filter.conversationId);
    }
    if (filter.state) {
      clauses.push('state = ?');
      params.push(filter.state);
    }
    if (filter.groupKey) {
      clauses.push('group_key = ?');
      params.push(filter.groupKey);
    }

    const limitSql = filter.limit && filter.limit > 0 ? ` LIMIT ${Math.floor(filter.limit)}` : '';
    const sql = `SELECT request_json FROM decision_requests WHERE ${clauses.join(' AND ')} ORDER BY priority DESC, created_at ASC${limitSql}`;
    const rows = this.#db.prepare(sql).all(...params) as Array<{ request_json: string }>;
    return rows.map((row) => JSON.parse(row.request_json) as DecisionRequest);
  }

  saveAnswer(answer: DecisionAnswer & { readonly decisionId: string }): void {
    this.#db
      .prepare(
        `INSERT INTO decision_answers (
          decision_id, revision, question_id, selected_option_ids,
          write_in_text, answered_by, answered_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(decision_id, revision, question_id) DO UPDATE SET
          selected_option_ids = excluded.selected_option_ids,
          write_in_text = excluded.write_in_text,
          answered_by = excluded.answered_by,
          answered_at = excluded.answered_at`,
      )
      .run(
        answer.decisionId,
        answer.revision,
        answer.questionId,
        JSON.stringify(answer.selectedOptionIds),
        answer.writeInText ?? null,
        answer.answeredBy,
        answer.answeredAt,
      );
  }

  getAnswers(decisionId: string): readonly DecisionAnswer[] {
    const rows = this.#db
      .prepare(
        'SELECT revision, question_id, selected_option_ids, write_in_text, answered_by, answered_at FROM decision_answers WHERE decision_id = ? ORDER BY answered_at ASC',
      )
      .all(decisionId) as Array<{
      revision: number;
      question_id: string;
      selected_option_ids: string;
      write_in_text: string | null;
      answered_by: string;
      answered_at: number;
    }>;
    return rows.map((row) => ({
      questionId: row.question_id,
      selectedOptionIds: JSON.parse(row.selected_option_ids) as readonly string[],
      ...(row.write_in_text !== null ? { writeInText: row.write_in_text } : {}),
      answeredBy: row.answered_by as DecisionAnswer['answeredBy'],
      answeredAt: row.answered_at,
      revision: row.revision,
    }));
  }

  nextEventSeq(orgId: OrgId): number {
    const row = this.#db
      .prepare('SELECT COALESCE(MAX(seq), 0) AS max_seq FROM decision_events WHERE org_id = ?')
      .get(orgId) as { max_seq: number } | undefined;
    return Number(row?.max_seq ?? 0) + 1;
  }

  saveEvent(event: DecisionEvent): void {
    this.#db
      .prepare(
        `INSERT INTO decision_events (
          id, seq, org_id, decision_id, type, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.id,
        event.seq,
        event.orgId,
        event.decisionId,
        event.type,
        JSON.stringify({
          conversationId: event.conversationId,
          revision: event.revision,
          payload: event.payload,
        }),
        event.createdAt,
      );
  }

  listEvents(orgId: OrgId, sinceSeq = 0): readonly DecisionEvent[] {
    const rows = this.#db
      .prepare(
        'SELECT id, seq, org_id, decision_id, type, payload_json, created_at FROM decision_events WHERE org_id = ? AND seq > ? ORDER BY seq ASC',
      )
      .all(orgId, sinceSeq) as Array<{
      id: string;
      seq: number;
      org_id: string;
      decision_id: string;
      type: DecisionEvent['type'];
      payload_json: string;
      created_at: number;
    }>;

    return rows.map((row) => {
      const parsed = JSON.parse(row.payload_json) as {
        conversationId?: DecisionEvent['conversationId'];
        revision: number;
        payload: Readonly<Record<string, unknown>>;
      };
      return {
        id: row.id,
        seq: row.seq,
        orgId: row.org_id as OrgId,
        ...(parsed.conversationId ? { conversationId: parsed.conversationId } : {}),
        type: row.type,
        decisionId: row.decision_id,
        revision: parsed.revision,
        payload: parsed.payload,
        createdAt: row.created_at,
      };
    });
  }

  recordExecutionStart(
    record: Omit<DecisionExecutionRecord, 'finishedAt' | 'outcome' | 'error'>,
  ): void {
    const existing = this.#db
      .prepare('SELECT decision_id FROM decision_executions WHERE idempotency_key = ?')
      .get(record.idempotencyKey) as { decision_id?: string } | undefined;
    if (existing?.decision_id && existing.decision_id !== record.decisionId) {
      throw new DecisionError(
        'conflict',
        `Duplicate execution idempotency key '${record.idempotencyKey}'.`,
      );
    }

    this.#db
      .prepare(
        `INSERT INTO decision_executions (
          decision_id, idempotency_key, executor_ref, started_at, finished_at, outcome, error
        ) VALUES (?, ?, ?, ?, NULL, 'executing', NULL)
        ON CONFLICT(decision_id) DO UPDATE SET
          started_at = excluded.started_at,
          finished_at = NULL,
          outcome = 'executing',
          error = NULL`,
      )
      .run(record.decisionId, record.idempotencyKey, record.executorRef, record.startedAt);
  }

  finishExecution(input: {
    readonly decisionId: string;
    readonly outcome: 'completed' | 'failed' | 'uncertain';
    readonly finishedAt: number;
    readonly error: string | null;
  }): void {
    const result = this.#db
      .prepare(
        'UPDATE decision_executions SET outcome = ?, finished_at = ?, error = ? WHERE decision_id = ?',
      )
      .run(input.outcome, input.finishedAt, input.error, input.decisionId);
    if (Number(result.changes) === 0) {
      throw new DecisionError('not_found', `Execution for '${input.decisionId}' not found.`);
    }
  }

  getExecution(decisionId: string): DecisionExecutionRecord | null {
    const row = this.#db
      .prepare(
        'SELECT decision_id, idempotency_key, executor_ref, started_at, finished_at, outcome, error FROM decision_executions WHERE decision_id = ?',
      )
      .get(decisionId) as
      | {
          decision_id: string;
          idempotency_key: string;
          executor_ref: string;
          started_at: number;
          finished_at: number | null;
          outcome: DecisionExecutionRecord['outcome'];
          error: string | null;
        }
      | undefined;
    if (!row) return null;
    return {
      decisionId: row.decision_id,
      idempotencyKey: row.idempotency_key,
      executorRef: row.executor_ref,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      outcome: row.outcome,
      error: row.error,
    };
  }

  saveReceipt(receipt: DecisionReceipt): void {
    this.#db
      .prepare(
        `INSERT INTO decision_receipts (
          id, decision_id, kind, outcome, summary, actor, at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        receipt.id,
        receipt.decisionId,
        receipt.kind,
        receipt.outcome,
        receipt.summary,
        receipt.actor,
        receipt.at,
      );
  }

  listReceipts(decisionId: string): readonly DecisionReceipt[] {
    const rows = this.#db
      .prepare(
        'SELECT id, decision_id, kind, outcome, summary, actor, at FROM decision_receipts WHERE decision_id = ? ORDER BY at ASC',
      )
      .all(decisionId) as Array<{
      id: string;
      decision_id: string;
      kind: DecisionReceipt['kind'];
      outcome: DecisionReceipt['outcome'];
      summary: string;
      actor: string;
      at: number;
    }>;
    return rows.map((row) => ({
      id: row.id,
      decisionId: row.decision_id,
      kind: row.kind,
      outcome: row.outcome,
      summary: row.summary,
      actor: row.actor,
      at: row.at,
    }));
  }

  countRecentByRequester(orgId: OrgId, requestedBy: string, sinceAt: number): number {
    const row = this.#db
      .prepare(
        'SELECT COUNT(*) AS total FROM decision_requests WHERE org_id = ? AND requested_by = ? AND created_at >= ?',
      )
      .get(orgId, requestedBy, sinceAt) as { total: number } | undefined;
    return Number(row?.total ?? 0);
  }

  close(): void {
    this.#db.close();
  }
}
