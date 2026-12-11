/**
 * Session event journal — the durable, append-only history of a session.
 *
 * Storage is SQLite in WAL mode (the repository's own journal pattern, see
 * `SqliteEventJournal` in agent-control). Every event carries a sha256 hash
 * chained to its predecessor, so truncation and tampering are detectable on
 * replay. Writes are transactional: the previous hash is read and the new row
 * is inserted inside the same transaction, which keeps the chain intact when
 * several processes append to the same journal.
 *
 * The journal is additive: it never replaces the session record store. It is
 * the source of truth for session *history and lineage*; the JSON record is a
 * projection of it.
 */

import * as fs from 'fs';
import * as path from 'path';
import { createHash, randomBytes } from 'node:crypto';
import type { Database as BetterSqliteDatabase } from 'better-sqlite3';
import { SessionPersistenceService } from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';
import { logger } from '../../../../logger.js';
import { CONTRACTS } from '../../../../contracts/registry.js';

export const SESSION_EVENT_CONTRACT_VERSION = CONTRACTS.SESSION_EVENT;

const GENESIS_PREV_HASH = 'genesis';
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const DEFAULT_MAX_REPLAY_EVENTS = 50_000;
const DEFAULT_EVENT_CHUNK_SIZE = 256;
const DEFAULT_BUSY_TIMEOUT_MS = 5_000;

export type SessionCreatedPayload = {
  kind: 'session.created';
  title: string;
  directory: string;
  model: string;
};

export type SessionMessageAppendedPayload = {
  kind: 'message.appended';
  turnIndex: number;
  role: string;
  content: string;
};

export type SessionClosedPayload = { kind: 'session.closed' };
export type SessionArchivedPayload = { kind: 'session.archived' };
export type SessionDeletedPayload = { kind: 'session.deleted' };

export type SessionForkedPayload = {
  kind: 'session.forked';
  parentSessionId: string;
  forkPointTurnIndex: number;
};

export type SessionTokensRecordedPayload = {
  kind: 'tokens.recorded';
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  /** Reasoning is a separate, mutually exclusive generated-token category. */
  reasoningTokens?: number;
  /** Null means the price is unknown; it must never be treated as free. */
  costUsd?: number | null;
  pricingSource?: string;
  pricingFreshness?: 'fresh' | 'stale' | 'unknown';
  providerName?: string;
  modelId?: string;
  surface?: string;
  /** Stable identity used to make durable spend recovery idempotent. */
  spendId?: string;
};

export type PtcStepPayload = {
  kind: 'ptc.step';
  runId: string;
  stepIndex: number;
  stepId: string;
  tool: string;
  ok: boolean;
  durationMs: number;
  error?: string;
};

export type SessionEventPayload =
  | SessionCreatedPayload
  | SessionMessageAppendedPayload
  | SessionClosedPayload
  | SessionArchivedPayload
  | SessionDeletedPayload
  | SessionForkedPayload
  | SessionTokensRecordedPayload
  | PtcStepPayload;

export type SessionEventKind = SessionEventPayload['kind'];

/**
 * The event kind lives inside `payload`, so the envelope carries no
 * discriminator of its own — one source of truth, no casts at construction.
 */
export interface SessionEvent {
  contractVersion: typeof SESSION_EVENT_CONTRACT_VERSION;
  seq: number;
  sessionId: string;
  emittedAt: string;
  payload: SessionEventPayload;
  prevHash: string;
  hash: string;
}

export type SessionEventIntegrity = 'ok' | 'broken' | 'missing';

export type SessionEventJournalReplay = {
  readonly events: readonly SessionEvent[];
  readonly integrity: SessionEventIntegrity;
  readonly truncated: boolean;
  /** Cursor to use for the next incremental replay. */
  readonly nextSeq: number;
  readonly error?: string;
};

export type SessionForkByPrefixResult = {
  readonly ok: boolean;
  readonly newSessionId: string;
  readonly copiedEvents: number;
  readonly error?: string;
};

/** Spend recorded across the whole journal. */
export type SessionSpendTotals = {
  readonly sessions: number;
  readonly turns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly costUsd: number;
  /** Turns recorded without a price: their cost is unknown, not zero. */
  readonly unpricedTurns: number;
  /** Durable recovery that has not yet been reconciled into the event log. */
  readonly pendingSessions: number;
  readonly pendingTurns: number;
  readonly pendingInputTokens: number;
  readonly pendingOutputTokens: number;
  readonly pendingReasoningTokens: number;
  readonly pendingCacheReadTokens: number;
  readonly pendingCacheWriteTokens: number;
  readonly pendingCostUsd: number;
  readonly pendingUnpricedTurns: number;
};

/** Spend that is durable but still awaiting reconciliation into the event log. */
export type SessionPendingSpendTotals = {
  readonly sessions: number;
  readonly turns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  /** Known-cost subtotal of the pending turns. */
  readonly costUsd: number;
  readonly unpricedTurns: number;
  readonly lastTurnAt: string | null;
};

/**
 * Materialized view of a session's journal — what the mirror needs to know
 * before it appends, and what the store needs to rebuild a session.
 */
export type SessionJournalState = {
  readonly exists: boolean;
  readonly lastSeq: number;
  readonly lastHash: string;
  /** Kind of the newest event, null for a session without events. */
  readonly lastEventKind: string | null;
  readonly hasCreatedEvent: boolean;
  readonly hasForkedEvent: boolean;
  readonly forkParentSessionId: string | null;
  readonly forkPointTurnIndex: number | null;
  readonly messageCount: number;
  readonly highestTurnIndex: number;
  readonly tokenTotals: SessionTokenTotals;
  readonly timeCreated: string | null;
  readonly timeUpdated: string | null;
};

/** Token spend recorded for one session. */
export type SessionTokenTotals = {
  readonly turns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly costUsd: number;
  /** Turns recorded without a price: their cost is unknown, not zero. */
  readonly unpricedTurns: number;
  /** Included turns that are durable but still pending event reconciliation. */
  readonly pendingTurns: number;
  /** When the last recorded turn happened. */
  readonly lastTurnAt: string | null;
};

/** Token spend of one session, with its id. */
export type SessionTokenTotalsBySession = SessionTokenTotals & {
  readonly sessionId: string;
};

/** Outcome of comparing the materialized checkpoint with the event log. */
export type SessionCheckpointVerification = {
  readonly ok: boolean;
  readonly differences: readonly string[];
};

export type SessionEventJournalOptions = {
  /** Journal database file. Defaults to `<sessions-root>/events.db`. */
  dbPath?: string;
  /** How long a writer waits for a competing writer's lock. */
  busyTimeoutMs?: number;
  /** Maximum number of events returned by one replay call. */
  maxReplayEvents?: number;
};

/** Options for the idempotent durable spend write. */
export type SessionSpendWriteOptions = {
  /** Stable id used to prevent the same spend from being recorded twice. */
  readonly spendId: string;
};

/** Outcome of writing one token turn to the durable journal. */
export type SessionSpendWriteResult =
  | {
      readonly status: 'recorded';
      readonly spendId: string;
      readonly event: SessionEvent;
    }
  | {
      readonly status: 'pending';
      readonly spendId: string;
      readonly event: null;
      readonly error: string;
    };

/** Outcome of reconciling durable pending spend into normal events. */
export type SessionSpendReconciliationResult = {
  readonly reconciled: number;
  readonly pending: number;
  readonly failed: number;
  readonly errors: readonly string[];
};

type SqliteConstructor = new (
  filename: string,
  options?: { readonly?: boolean },
) => BetterSqliteDatabase;

type JournalRow = {
  session_id: string;
  seq: number;
  emitted_at: string;
  kind: string;
  payload_json: string;
  prev_hash: string;
  hash: string;
  spend_id: string | null;
  turn_index: number | null;
};

type SpendRecoveryRow = {
  spend_id: string;
  session_id: string;
  payload_json: string;
  payload_hash: string;
  created_at: string;
  recorded_at: string | null;
  event_seq: number | null;
  event_hash: string | null;
  last_error: string | null;
  token_input: number;
  token_output: number;
  token_reasoning: number;
  token_cache_read: number;
  token_cache_write: number;
  token_cost_usd: number | null;
  token_unpriced_turns: number;
};

type SpendAggregateRow = {
  sessions: number;
  turns: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  reasoning_tokens: number | null;
  cache_read_tokens: number | null;
  cache_write_tokens: number | null;
  cost_usd: number | null;
  unpriced_turns: number | null;
  last_turn_at: string | null;
};

/**
 * Materialized checkpoint of one session.
 *
 * It is derived state: the event log stays the source of truth, and the
 * checkpoint is the ready state the mirror and the store read instead of
 * aggregating the whole history. It is written inside the same transaction as
 * the event, so it can never describe a history the log does not have.
 */
type CheckpointState = {
  lastSeq: number;
  lastHash: string;
  lastEventKind: string | null;
  hasCreated: boolean;
  hasForked: boolean;
  forkParentSessionId: string | null;
  forkPointTurnIndex: number | null;
  title: string | null;
  directory: string | null;
  model: string | null;
  messageCount: number;
  highestTurnIndex: number;
  tokenTurns: number;
  tokenInput: number;
  tokenOutput: number;
  tokenReasoning: number;
  tokenCacheRead: number;
  tokenCacheWrite: number;
  tokenCostUsd: number;
  tokenUnpricedTurns: number;
  lastTurnAt: string | null;
  timeCreated: string | null;
  timeUpdated: string | null;
};

type CheckpointRow = {
  session_id: string;
  last_seq: number;
  last_hash: string;
  last_event_kind: string | null;
  has_created: number;
  has_forked: number;
  fork_parent_session_id: string | null;
  fork_point_turn_index: number | null;
  title: string | null;
  directory: string | null;
  model: string | null;
  message_count: number;
  highest_turn_index: number;
  token_turns: number;
  token_input: number;
  token_output: number;
  token_reasoning: number;
  token_cache_read: number;
  token_cache_write: number;
  token_cost_usd: number;
  token_unpriced_turns: number;
  last_turn_at: string | null;
  time_created: string | null;
  time_updated: string | null;
};

const EMPTY_STATE: SessionJournalState = {
  exists: false,
  lastSeq: 0,
  lastHash: GENESIS_PREV_HASH,
  lastEventKind: null,
  hasCreatedEvent: false,
  hasForkedEvent: false,
  forkParentSessionId: null,
  forkPointTurnIndex: null,
  messageCount: 0,
  highestTurnIndex: -1,
  tokenTotals: {
    turns: 0,
    inputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costUsd: 0,
    unpricedTurns: 0,
    pendingTurns: 0,
    lastTurnAt: null,
  },
  timeCreated: null,
  timeUpdated: null,
};

function emptyCheckpointState(): CheckpointState {
  return {
    lastSeq: 0,
    lastHash: GENESIS_PREV_HASH,
    lastEventKind: null,
    hasCreated: false,
    hasForked: false,
    forkParentSessionId: null,
    forkPointTurnIndex: null,
    title: null,
    directory: null,
    model: null,
    messageCount: 0,
    highestTurnIndex: -1,
    tokenTurns: 0,
    tokenInput: 0,
    tokenOutput: 0,
    tokenReasoning: 0,
    tokenCacheRead: 0,
    tokenCacheWrite: 0,
    tokenCostUsd: 0,
    tokenUnpricedTurns: 0,
    lastTurnAt: null,
    timeCreated: null,
    timeUpdated: null,
  };
}

/**
 * Applies one event to the materialized state.
 *
 * Pure: the same event always produces the same state, so the checkpoint can
 * be rebuilt from the log at any time.
 */
function applyEventToCheckpoint(state: CheckpointState, event: SessionEvent): void {
  state.lastSeq = event.seq;
  state.lastHash = event.hash;
  state.lastEventKind = event.payload.kind;
  state.timeUpdated = event.emittedAt;
  if (state.timeCreated === null) state.timeCreated = event.emittedAt;

  const payload = event.payload;
  switch (payload.kind) {
    case 'session.created':
      state.hasCreated = true;
      state.title = payload.title;
      state.directory = payload.directory;
      state.model = payload.model;
      break;
    case 'message.appended':
      state.messageCount += 1;
      state.highestTurnIndex = Math.max(state.highestTurnIndex, payload.turnIndex);
      break;
    case 'session.forked':
      state.hasForked = true;
      state.forkParentSessionId = payload.parentSessionId;
      state.forkPointTurnIndex = payload.forkPointTurnIndex;
      break;
    case 'tokens.recorded':
      state.tokenTurns += 1;
      state.tokenInput += payload.inputTokens;
      state.tokenOutput += payload.outputTokens;
      state.tokenReasoning += payload.reasoningTokens ?? 0;
      state.tokenCacheRead += payload.cacheReadTokens ?? 0;
      state.tokenCacheWrite += payload.cacheWriteTokens ?? 0;
      state.tokenCostUsd += payload.costUsd ?? 0;
      if (payload.costUsd === undefined || payload.costUsd === null) {
        state.tokenUnpricedTurns += 1;
      }
      state.lastTurnAt = event.emittedAt;
      break;
    default:
      // Lifecycle and audit events do not shape the session state.
      break;
  }
}

function checkpointStateToRow(sessionId: string, state: CheckpointState): CheckpointRow {
  return {
    session_id: sessionId,
    last_seq: state.lastSeq,
    last_hash: state.lastHash,
    last_event_kind: state.lastEventKind,
    has_created: state.hasCreated ? 1 : 0,
    has_forked: state.hasForked ? 1 : 0,
    fork_parent_session_id: state.forkParentSessionId,
    fork_point_turn_index: state.forkPointTurnIndex,
    title: state.title,
    directory: state.directory,
    model: state.model,
    message_count: state.messageCount,
    highest_turn_index: state.highestTurnIndex,
    token_turns: state.tokenTurns,
    token_input: state.tokenInput,
    token_output: state.tokenOutput,
    token_reasoning: state.tokenReasoning,
    token_cache_read: state.tokenCacheRead,
    token_cache_write: state.tokenCacheWrite,
    token_cost_usd: state.tokenCostUsd,
    token_unpriced_turns: state.tokenUnpricedTurns,
    last_turn_at: state.lastTurnAt,
    time_created: state.timeCreated,
    time_updated: state.timeUpdated,
  };
}

function checkpointRowToState(row: CheckpointRow): CheckpointState {
  return {
    lastSeq: row.last_seq,
    lastHash: row.last_hash,
    lastEventKind: row.last_event_kind,
    hasCreated: row.has_created === 1,
    hasForked: row.has_forked === 1,
    forkParentSessionId: row.fork_parent_session_id,
    forkPointTurnIndex: row.fork_point_turn_index,
    title: row.title,
    directory: row.directory,
    model: row.model,
    messageCount: row.message_count,
    highestTurnIndex: row.highest_turn_index,
    tokenTurns: row.token_turns,
    tokenInput: row.token_input,
    tokenOutput: row.token_output,
    tokenReasoning: row.token_reasoning,
    tokenCacheRead: row.token_cache_read,
    tokenCacheWrite: row.token_cache_write,
    tokenCostUsd: row.token_cost_usd,
    tokenUnpricedTurns: row.token_unpriced_turns,
    lastTurnAt: row.last_turn_at,
    timeCreated: row.time_created,
    timeUpdated: row.time_updated,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(value: Record<string, unknown>, field: string): string {
  const member = value[field];
  if (typeof member !== 'string') {
    throw new Error(`Invalid '${field}' in session event payload.`);
  }
  return member;
}

function optionalString(value: Record<string, unknown>, field: string): string | undefined {
  const member = value[field];
  if (member === undefined) return undefined;
  if (typeof member !== 'string') {
    throw new Error(`Invalid '${field}' in session event payload.`);
  }
  return member;
}

function requiredNonNegativeNumber(value: Record<string, unknown>, field: string): number {
  const member = value[field];
  if (typeof member !== 'number' || !Number.isFinite(member) || member < 0) {
    throw new Error(`Invalid '${field}' in session event payload.`);
  }
  return member;
}

function optionalNonNegativeNumber(value: Record<string, unknown>, field: string): number | undefined {
  if (value[field] === undefined) return undefined;
  return requiredNonNegativeNumber(value, field);
}

function optionalNonNegativeInteger(value: Record<string, unknown>, field: string): number | undefined {
  if (value[field] === undefined) return undefined;
  return requiredNonNegativeInteger(value, field);
}

function requiredNonNegativeInteger(value: Record<string, unknown>, field: string): number {
  const member = requiredNonNegativeNumber(value, field);
  if (!Number.isInteger(member)) {
    throw new Error(`Invalid '${field}' in session event payload.`);
  }
  return member;
}

/** Parses one stored payload without trusting its JSON shape. */
function parseSessionEventPayload(value: unknown): SessionEventPayload {
  if (!isRecord(value) || typeof value.kind !== 'string') {
    throw new Error('Invalid session event payload.');
  }

  switch (value.kind) {
    case 'session.created':
      return {
        kind: 'session.created',
        title: requiredString(value, 'title'),
        directory: requiredString(value, 'directory'),
        model: requiredString(value, 'model'),
      };
    case 'message.appended':
      return {
        kind: 'message.appended',
        turnIndex: requiredNonNegativeInteger(value, 'turnIndex'),
        role: requiredString(value, 'role'),
        content: requiredString(value, 'content'),
      };
    case 'session.closed':
    case 'session.archived':
    case 'session.deleted':
      return { kind: value.kind };
    case 'session.forked': {
      const parentSessionId = requiredString(value, 'parentSessionId');
      if (!SESSION_ID_PATTERN.test(parentSessionId)) {
        throw new Error(`Invalid 'parentSessionId' in session event payload.`);
      }
      return {
        kind: 'session.forked',
        parentSessionId,
        forkPointTurnIndex: requiredNonNegativeInteger(value, 'forkPointTurnIndex'),
      };
    }
    case 'tokens.recorded': {
      const cacheReadTokens = optionalNonNegativeInteger(value, 'cacheReadTokens');
      const cacheWriteTokens = optionalNonNegativeInteger(value, 'cacheWriteTokens');
      const reasoningTokens = optionalNonNegativeInteger(value, 'reasoningTokens');
      const costUsd = value.costUsd === null
        ? null
        : optionalNonNegativeNumber(value, 'costUsd');
      const pricingFreshness = value.pricingFreshness === 'fresh'
        || value.pricingFreshness === 'stale'
        || value.pricingFreshness === 'unknown'
        ? value.pricingFreshness
        : undefined;
      if (value.pricingFreshness !== undefined && pricingFreshness === undefined) {
        throw new Error("Invalid 'pricingFreshness' in session event payload.");
      }
      const spendId = optionalString(value, 'spendId');
      const pricingSource = optionalString(value, 'pricingSource');
      const providerName = optionalString(value, 'providerName');
      const modelId = optionalString(value, 'modelId');
      const surface = optionalString(value, 'surface');
      return {
        kind: 'tokens.recorded',
        inputTokens: requiredNonNegativeInteger(value, 'inputTokens'),
        outputTokens: requiredNonNegativeInteger(value, 'outputTokens'),
        ...(cacheReadTokens !== undefined ? { cacheReadTokens } : {}),
        ...(cacheWriteTokens !== undefined ? { cacheWriteTokens } : {}),
        ...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
        ...(costUsd !== undefined ? { costUsd } : {}),
        ...(pricingSource !== undefined ? { pricingSource } : {}),
        ...(pricingFreshness !== undefined ? { pricingFreshness } : {}),
        ...(providerName !== undefined ? { providerName } : {}),
        ...(modelId !== undefined ? { modelId } : {}),
        ...(surface !== undefined ? { surface } : {}),
        ...(spendId !== undefined ? { spendId } : {}),
      };
    }
    case 'ptc.step': {
      if (typeof value.ok !== 'boolean') {
        throw new Error("Invalid 'ok' in session event payload.");
      }
      const error = optionalString(value, 'error');
      return {
        kind: 'ptc.step',
        runId: requiredString(value, 'runId'),
        stepIndex: requiredNonNegativeInteger(value, 'stepIndex'),
        stepId: requiredString(value, 'stepId'),
        tool: requiredString(value, 'tool'),
        ok: value.ok,
        durationMs: requiredNonNegativeNumber(value, 'durationMs'),
        ...(error !== undefined ? { error } : {}),
      };
    }
    default:
      throw new Error(`Unsupported session event kind '${value.kind}'.`);
  }
}

/**
 * Canonical JSON with recursively sorted object keys, so the hash of an event
 * does not depend on key insertion order.
 */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (!isRecord(value)) return 'null';
  const entries = Object.entries(value)
    .filter(([, member]) => member !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries.map(([key, member]) => `${JSON.stringify(key)}:${canonicalJson(member)}`).join(',')}}`;
}

function parseTokensRecordedPayload(payloadJson: string): SessionTokensRecordedPayload {
  const parsed: unknown = JSON.parse(payloadJson);
  const payload = parseSessionEventPayload(parsed);
  if (payload.kind !== 'tokens.recorded') {
    throw new Error('Invalid durable session spend recovery payload.');
  }
  return payload;
}

function normalizeDurableSpendPayload(
  payload: SessionTokensRecordedPayload,
  spendId: string,
): SessionTokensRecordedPayload {
  const parsed = parseSessionEventPayload(payload);
  if (parsed.kind !== 'tokens.recorded') {
    throw new Error('Durable session spend requires a tokens.recorded payload.');
  }
  return {
    ...parsed,
    spendId,
    costUsd: parsed.costUsd ?? null,
  };
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function hashableText(event: Omit<SessionEvent, 'hash'>): string {
  return canonicalJson({
    contractVersion: event.contractVersion,
    seq: event.seq,
    sessionId: event.sessionId,
    emittedAt: event.emittedAt,
    payload: event.payload,
    prevHash: event.prevHash,
  });
}

function loadBetterSqlite3(): SqliteConstructor {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('better-sqlite3') as SqliteConstructor;
}

let sharedJournal: SessionEventJournal | null = null;

/**
 * The journal of this process.
 *
 * Every consumer of the session history shares one handle to one database:
 * the composition root, the mirror, the token meter, the fork owner and the
 * fork engine all read and write the same file through the same connection.
 */
export function getSharedSessionEventJournal(): SessionEventJournal {
  if (!sharedJournal) {
    sharedJournal = new SessionEventJournal();
  }
  return sharedJournal;
}

/** Releases the process-wide journal (tests and shutdown). */
export function resetSharedSessionEventJournal(): void {
  sharedJournal?.close();
  sharedJournal = null;
}

export class SessionEventJournal {
  private readonly dbPath: string;
  private readonly busyTimeoutMs: number;
  private readonly maxReplayEvents: number;
  private db: BetterSqliteDatabase | null = null;

  constructor(options: SessionEventJournalOptions = {}) {
    this.dbPath = options.dbPath ?? path.join(SessionPersistenceService.getStorageDir(), 'events.db');
    this.busyTimeoutMs = Math.max(0, options.busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS);
    this.maxReplayEvents = Math.max(1, options.maxReplayEvents ?? DEFAULT_MAX_REPLAY_EVENTS);
  }

  /** Absolute path of the journal database. */
  public get databasePath(): string {
    return this.dbPath;
  }

  /**
   * Appends one event, extending the hash chain. The previous hash is read and
   * the row is written inside a single immediate transaction, so concurrent
   * processes cannot fork the chain. A tampered tail is refused.
   *
   * The materialized checkpoint is updated in the same transaction, so the
   * ready state can never describe a history the log does not have.
   */
  public append(sessionId: string, payload: SessionEventPayload): SessionEvent {
    this.assertValidSessionId(sessionId);
    const db = this.requireDb();
    const write = db.transaction((): SessionEvent =>
      this.appendEventInTransaction(db, sessionId, payload),
    );
    return write.immediate();
  }

  /**
   * Writes one token turn durably and idempotently.
   *
   * The spend id is first reserved in the recovery table. The event and its
   * checkpoint are then written in one transaction that also marks the
   * reservation as recorded. If the event cannot be appended, the durable
   * reservation remains pending and is reconciled by a later write.
   */
  public writeSpend(
    sessionId: string,
    payload: SessionTokensRecordedPayload,
    options: SessionSpendWriteOptions,
  ): SessionSpendWriteResult {
    this.assertValidSessionId(sessionId);
    const optionSpendId = options.spendId?.trim();
    const payloadSpendId = payload.spendId?.trim();
    if (optionSpendId && payloadSpendId && optionSpendId !== payloadSpendId) {
      throw new Error(
        `Session spend identity mismatch for '${sessionId}': '${optionSpendId}' and '${payloadSpendId}'.`,
      );
    }
    const spendId = optionSpendId || payloadSpendId;
    if (!spendId) {
      throw new Error(`Session spend write for '${sessionId}' requires a stable spend id.`);
    }

    const durablePayload = normalizeDurableSpendPayload(payload, spendId);
    const payloadJson = canonicalJson(durablePayload);
    const payloadHash = sha256(payloadJson);
    const db = this.requireDb();

    const reserve = db.transaction(() => {
      db.prepare(
        `INSERT INTO session_spend_recovery (
           spend_id, session_id, payload_json, payload_hash, created_at, recorded_at,
           event_seq, event_hash, last_error, token_input, token_output, token_reasoning,
           token_cache_read, token_cache_write, token_cost_usd, token_unpriced_turns
         ) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(spend_id) DO NOTHING`,
      ).run(
        spendId,
        sessionId,
        payloadJson,
        payloadHash,
        new Date().toISOString(),
        durablePayload.inputTokens,
        durablePayload.outputTokens,
        durablePayload.reasoningTokens ?? 0,
        durablePayload.cacheReadTokens ?? 0,
        durablePayload.cacheWriteTokens ?? 0,
        durablePayload.costUsd ?? null,
        durablePayload.costUsd === null || durablePayload.costUsd === undefined ? 1 : 0,
      );

      const reserved = this.readSpendRecoveryRow(spendId);
      if (!reserved) {
        throw new Error(`Session spend recovery '${spendId}' could not be reserved.`);
      }
      if (reserved.session_id !== sessionId) {
        throw new Error(`Session spend id '${spendId}' belongs to another session.`);
      }
      const reservedPayload = this.validateSpendRecoveryRow(reserved);
      if (canonicalJson(reservedPayload) !== canonicalJson(durablePayload)) {
        throw new Error(`Session spend id '${spendId}' was already reserved for different spend.`);
      }
    });
    reserve.immediate();

    const reconciled = this.reconcileSpendById(spendId);
    if (reconciled.event) {
      return { status: 'recorded', spendId, event: reconciled.event };
    }
    return {
      status: 'pending',
      spendId,
      event: null,
      error: reconciled.error ?? 'The session spend event could not be appended.',
    };
  }

  /** Reconciles durable pending spend into normal `tokens.recorded` events. */
  public reconcilePendingSpend(sessionId?: string): SessionSpendReconciliationResult {
    if (sessionId !== undefined) this.assertValidSessionId(sessionId);
    const db = this.requireDb();
    const rows = db.prepare(
      `SELECT spend_id, session_id, payload_json, payload_hash, created_at, recorded_at,
              event_seq, event_hash, last_error, token_input, token_output, token_reasoning,
              token_cache_read, token_cache_write, token_cost_usd, token_unpriced_turns
       FROM session_spend_recovery
       WHERE recorded_at IS NULL ${sessionId === undefined ? '' : 'AND session_id = ?'}
       ORDER BY created_at ASC, spend_id ASC`,
    ).all(...(sessionId === undefined ? [] : [sessionId])) as SpendRecoveryRow[];

    let reconciled = 0;
    let failed = 0;
    const errors: string[] = [];
    for (const row of rows) {
      const result = this.reconcileSpendById(row.spend_id);
      if (result.event) {
        reconciled += 1;
      } else {
        failed += 1;
        errors.push(result.error ?? `Session spend '${row.spend_id}' could not be reconciled.`);
      }
    }

    const pending = this.countPendingSpendRows(sessionId);
    return { reconciled, pending, failed, errors };
  }

  /** Durable spend that has not yet been reconciled into the event log. */
  public readPendingSpendTotals(sessionId?: string): SessionPendingSpendTotals {
    if (sessionId !== undefined) this.assertValidSessionId(sessionId);
    return this.readPendingSpendAggregate(sessionId);
  }

  /**
   * Replays a session's events, verifying sequence continuity and the hash
   * chain. `sinceSeq` replays only what came after that cursor; the anchor
   * event at the cursor is verified as well, so a truncated journal is
   * detected instead of silently replaying a partial history.
   */
  public replay(
    sessionId: string,
    options: { sinceSeq?: number; maxEvents?: number } = {},
  ): SessionEventJournalReplay {
    this.assertValidSessionId(sessionId);
    const db = this.requireDb();
    const sinceSeq = Math.max(0, Math.trunc(options.sinceSeq ?? 0));
    const maxEvents = Math.max(1, Math.trunc(options.maxEvents ?? this.maxReplayEvents));

    const rows = db
      .prepare(
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash, spend_id, turn_index
         FROM session_event
         WHERE session_id = ? AND seq > ?
         ORDER BY seq ASC
         LIMIT ?`,
      )
      .all(sessionId, sinceSeq, maxEvents + 1) as JournalRow[];

    const anchor = sinceSeq > 0 ? this.readRowAt(sessionId, sinceSeq) : null;
    if (sinceSeq > 0) {
      if (!anchor) {
        return {
          events: [],
          integrity: 'broken',
          truncated: false,
          nextSeq: sinceSeq,
          error: `Journal for '${sessionId}' has no event at seq ${sinceSeq}; the history was truncated.`,
        };
      }
      try {
        this.verifyEventChain(sessionId, sinceSeq);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          events: [],
          integrity: 'broken',
          truncated: false,
          nextSeq: sinceSeq,
          error: message,
        };
      }
    }

    if (rows.length === 0) {
      const exists = this.sessionExists(sessionId);
      return {
        events: [],
        integrity: exists ? 'ok' : 'missing',
        truncated: false,
        nextSeq: sinceSeq,
      };
    }

    const truncated = rows.length > maxEvents;
    const page = truncated ? rows.slice(0, maxEvents) : rows;

    let expectedPrevHash = anchor ? anchor.hash : GENESIS_PREV_HASH;
    let expectedSeq = sinceSeq + 1;
    const events: SessionEvent[] = [];

    for (const row of page) {
      const failure = this.verifyRow(row, expectedSeq, expectedPrevHash);
      if (failure) {
        return {
          events,
          integrity: 'broken',
          truncated: false,
          nextSeq: expectedSeq,
          error: failure,
        };
      }
      const event = this.rowToEvent(row);
      events.push(event);
      expectedPrevHash = event.hash;
      expectedSeq += 1;
    }

    return {
      events,
      integrity: 'ok',
      truncated,
      nextSeq: events.length > 0 ? events[events.length - 1].seq + 1 : sinceSeq,
    };
  }

  /**
   * Creates a new journal holding the source history up to (and excluding) the
   * fork turn, plus a `session.forked` event referencing the parent. The
   * source journal is never modified; the copy is written in one transaction.
   *
   * `forkPointTurnIndex` counts the retained turns (exclusive bound): the
   * branch keeps the turns `0 .. forkPointTurnIndex - 1`. `title` overrides the
   * copied creation event so the branch carries its own name.
   */
  public forkByPrefix(
    sourceSessionId: string,
    forkPointTurnIndex: number,
    options: { newSessionId?: string; title?: string } = {},
  ): SessionForkByPrefixResult {
    this.assertValidSessionId(sourceSessionId);
    const newSessionId = options.newSessionId ?? `ses_${randomBytes(6).toString('hex')}`;
    if (!SESSION_ID_PATTERN.test(newSessionId)) {
      return this.forkFailure(
        sourceSessionId,
        newSessionId,
        `Invalid target session id '${newSessionId}' for the event journal.`,
      );
    }

    const db = this.requireDb();
    const fork = db.transaction((): SessionForkByPrefixResult =>
      this.forkByPrefixInTransaction(
        db,
        sourceSessionId,
        forkPointTurnIndex,
        newSessionId,
        options.title,
      ),
    );

    try {
      return fork.immediate();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return this.forkFailure(sourceSessionId, newSessionId, message);
    }
  }

  /** Session ids that own at least one event. */
  public listSessionIdsWithEvents(): string[] {
    const db = this.requireDb();
    const rows = db.prepare('SELECT DISTINCT session_id FROM session_event ORDER BY session_id ASC').all() as Array<{
      session_id: string;
    }>;
    return rows.map((row) => row.session_id);
  }

  /**
   * Session ids whose lineage points at the given parent session.
   */
  public listChildSessionIds(parentSessionId: string): string[] {
    const db = this.requireDb();
    const rows = db
      .prepare(
        `SELECT DISTINCT session_id FROM session_event
         WHERE kind = 'session.forked' AND json_extract(payload_json, '$.parentSessionId') = ?
         ORDER BY session_id ASC`,
      )
      .all(parentSessionId) as Array<{ session_id: string }>;
    return rows.map((row) => row.session_id);
  }

  /**
   * Materialized state of a session's journal: what a mirror needs to know
   * before appending (to stay idempotent) and what a store needs to rebuild a
   * session without replaying every event.
   *
   * The state comes from the materialized checkpoint, which is written in the
   * same transaction as the event it describes. A journal without a checkpoint
   * (one written before the checkpoint existed, or one whose checkpoint was
   * lost) is rebuilt from the log once and then kept up to date.
   */
  public readState(sessionId: string): SessionJournalState {
    this.assertValidSessionId(sessionId);
    const pending = this.readPendingSpendAggregate(sessionId);
    const checkpoint = this.readCheckpointRow(sessionId);
    if (checkpoint) return this.stateFromCheckpoint(checkpoint, pending);

    const rebuilt = this.computeCheckpoint(sessionId);
    if (rebuilt) {
      try {
        this.writeCheckpointRow(this.requireDb(), rebuilt);
      } catch (error) {
        // The state is already correct; only its cached copy could not be
        // stored (a read-only database, for instance).
        logger.warn(
          `Session event journal could not store the materialized checkpoint for '${sessionId}'.`,
          error,
        );
      }
      return this.stateFromCheckpoint(rebuilt, pending);
    }
    if (pending.turns === 0) return EMPTY_STATE;
    return this.stateFromCheckpoint(null, pending);
  }

  /**
   * Recomputes the materialized checkpoint from the event log and stores it.
   * Returns null when the session has no events.
   */
  public rebuildCheckpoint(sessionId: string): CheckpointRow | null {
    this.assertValidSessionId(sessionId);
    const checkpoint = this.computeCheckpoint(sessionId);
    if (!checkpoint) return null;
    this.writeCheckpointRow(this.requireDb(), checkpoint);
    return checkpoint;
  }

  /** Computes the materialized checkpoint from the verified event log. */
  private computeCheckpoint(sessionId: string): CheckpointRow | null {
    const state = emptyCheckpointState();
    let expectedSeq = 1;
    let expectedPrevHash = GENESIS_PREV_HASH;
    let afterSeq = 0;
    let eventCount = 0;

    for (;;) {
      const rows = this.readEventRowsChunk(sessionId, afterSeq, null, DEFAULT_EVENT_CHUNK_SIZE);
      if (rows.length === 0) break;
      for (const row of rows) {
        const failure = this.verifyRow(row, expectedSeq, expectedPrevHash);
        if (failure) {
          throw new Error(`Session event journal for '${sessionId}' has a broken hash chain: ${failure}`);
        }
        const event = this.rowToEvent(row);
        applyEventToCheckpoint(state, event);
        expectedSeq += 1;
        expectedPrevHash = event.hash;
        afterSeq = row.seq;
        eventCount += 1;
      }
    }

    return eventCount === 0 ? null : checkpointStateToRow(sessionId, state);
  }

  /**
   * Compares the materialized checkpoint with the event log.
   *
   * The checkpoint is derived state, so this is the way to prove it still
   * describes the log. It reads the whole history on purpose: it is an
   * explicit self-check, not the hot path.
   */
  public verifyCheckpoint(sessionId: string): SessionCheckpointVerification {
    this.assertValidSessionId(sessionId);
    const stored = this.readCheckpointRow(sessionId);
    let rebuilt: CheckpointRow | null;
    try {
      rebuilt = this.computeCheckpoint(sessionId);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, differences: [message] };
    }
    if (!stored && !rebuilt) return { ok: true, differences: [] };
    if (!stored) return { ok: false, differences: ['the checkpoint is missing'] };
    if (!rebuilt) return { ok: false, differences: ['the event log is empty'] };

    const differences: string[] = [];
    const compare = (field: string, left: unknown, right: unknown): void => {
      if (left !== right) differences.push(`${field}: checkpoint=${String(left)} log=${String(right)}`);
    };
    compare('lastSeq', stored.last_seq, rebuilt.last_seq);
    compare('lastHash', stored.last_hash, rebuilt.last_hash);
    compare('lastEventKind', stored.last_event_kind, rebuilt.last_event_kind);
    compare('hasCreated', stored.has_created, rebuilt.has_created);
    compare('hasForked', stored.has_forked, rebuilt.has_forked);
    compare('forkParentSessionId', stored.fork_parent_session_id, rebuilt.fork_parent_session_id);
    compare('forkPointTurnIndex', stored.fork_point_turn_index, rebuilt.fork_point_turn_index);
    compare('title', stored.title, rebuilt.title);
    compare('directory', stored.directory, rebuilt.directory);
    compare('model', stored.model, rebuilt.model);
    compare('messageCount', stored.message_count, rebuilt.message_count);
    compare('highestTurnIndex', stored.highest_turn_index, rebuilt.highest_turn_index);
    compare('tokenTurns', stored.token_turns, rebuilt.token_turns);
    compare('tokenInput', stored.token_input, rebuilt.token_input);
    compare('tokenOutput', stored.token_output, rebuilt.token_output);
    compare('tokenReasoning', stored.token_reasoning, rebuilt.token_reasoning);
    compare('tokenCacheRead', stored.token_cache_read, rebuilt.token_cache_read);
    compare('tokenCacheWrite', stored.token_cache_write, rebuilt.token_cache_write);
    compare('tokenCostUsd', stored.token_cost_usd, rebuilt.token_cost_usd);
    compare('tokenUnpricedTurns', stored.token_unpriced_turns, rebuilt.token_unpriced_turns);
    compare('lastTurnAt', stored.last_turn_at, rebuilt.last_turn_at);
    compare('timeCreated', stored.time_created, rebuilt.time_created);
    compare('timeUpdated', stored.time_updated, rebuilt.time_updated);
    return { ok: differences.length === 0, differences };
  }

  /** Token spend recorded for one session, or null when it has no events. */
  public readTokenTotals(sessionId: string): SessionTokenTotals | null {
    const state = this.readState(sessionId);
    if (!state.exists) return null;
    return state.tokenTotals;
  }

  /** Token spend of every session that recorded at least one turn. */
  public readTokenTotalsBySession(): SessionTokenTotalsBySession[] {
    this.reconcileCheckpoints();
    const rows = this.requireDb()
      .prepare(
        `WITH spend_rows AS (
           SELECT session_id,
                  token_turns AS turns,
                  token_input AS input_tokens,
                  token_output AS output_tokens,
                  token_reasoning AS reasoning_tokens,
                  token_cache_read AS cache_read_tokens,
                  token_cache_write AS cache_write_tokens,
                  token_cost_usd AS cost_usd,
                  token_unpriced_turns AS unpriced_turns,
                  last_turn_at AS last_turn_at,
                  0 AS pending_turns
           FROM session_checkpoint
           WHERE token_turns > 0
           UNION ALL
           SELECT session_id,
                  1 AS turns,
                  token_input AS input_tokens,
                  token_output AS output_tokens,
                  token_reasoning AS reasoning_tokens,
                  token_cache_read AS cache_read_tokens,
                  token_cache_write AS cache_write_tokens,
                  token_cost_usd AS cost_usd,
                  token_unpriced_turns AS unpriced_turns,
                  created_at AS last_turn_at,
                  1 AS pending_turns
           FROM session_spend_recovery
           WHERE recorded_at IS NULL
         )
         SELECT session_id,
                SUM(turns) AS turns,
                SUM(input_tokens) AS input_tokens,
                SUM(output_tokens) AS output_tokens,
                SUM(reasoning_tokens) AS reasoning_tokens,
                SUM(cache_read_tokens) AS cache_read_tokens,
                SUM(cache_write_tokens) AS cache_write_tokens,
                SUM(COALESCE(cost_usd, 0)) AS cost_usd,
                SUM(unpriced_turns) AS unpriced_turns,
                SUM(pending_turns) AS pending_turns,
                MAX(last_turn_at) AS last_turn_at
         FROM spend_rows
         GROUP BY session_id
         ORDER BY session_id ASC`,
      )
      .all() as Array<{
        session_id: string;
        turns: number;
        input_tokens: number;
        output_tokens: number;
        reasoning_tokens: number;
        cache_read_tokens: number;
        cache_write_tokens: number;
        cost_usd: number;
        unpriced_turns: number;
        pending_turns: number;
        last_turn_at: string | null;
      }>;

    return rows.map((row) => ({
      sessionId: row.session_id,
      turns: Number(row.turns),
      inputTokens: Number(row.input_tokens),
      outputTokens: Number(row.output_tokens),
      reasoningTokens: Number(row.reasoning_tokens),
      cacheReadTokens: Number(row.cache_read_tokens),
      cacheWriteTokens: Number(row.cache_write_tokens),
      costUsd: Number(row.cost_usd),
      unpricedTurns: Number(row.unpriced_turns),
      pendingTurns: Number(row.pending_turns),
      lastTurnAt: row.last_turn_at,
    }));
  }

  /**
   * Builds the checkpoint of every session that recorded a turn but has none.
   *
   * A journal written before the checkpoint existed has sessions without one;
   * this makes the materialized state complete again (once per session, not
   * once per read).
   */
  private reconcileCheckpoints(): void {
    const db = this.requireDb();
    const missing = db
      .prepare(
        `SELECT DISTINCT event.session_id AS session_id
         FROM session_event event
         WHERE event.kind = 'tokens.recorded'
           AND event.session_id NOT IN (SELECT session_id FROM session_checkpoint)`,
      )
      .all() as Array<{ session_id: string }>;

    for (const row of missing) {
      const checkpoint = this.computeCheckpoint(row.session_id);
      if (checkpoint) this.writeCheckpointRow(db, checkpoint);
    }
  }

  /**
   * Spend recorded across every session of this journal.
   *
   * `unpricedTurns` counts the turns recorded without a price: their cost is
   * unknown, never zero.
   */
  public readSpendTotals(): SessionSpendTotals {
    this.reconcileCheckpoints();
    const row = this.requireDb()
      .prepare(
        `WITH spend_rows AS (
           SELECT session_id,
                  token_turns AS turns,
                  token_input AS input_tokens,
                  token_output AS output_tokens,
                  token_reasoning AS reasoning_tokens,
                  token_cache_read AS cache_read_tokens,
                  token_cache_write AS cache_write_tokens,
                  token_cost_usd AS cost_usd,
                  token_unpriced_turns AS unpriced_turns,
                  0 AS pending_turns
           FROM session_checkpoint
           WHERE token_turns > 0
           UNION ALL
           SELECT session_id,
                  1 AS turns,
                  token_input AS input_tokens,
                  token_output AS output_tokens,
                  token_reasoning AS reasoning_tokens,
                  token_cache_read AS cache_read_tokens,
                  token_cache_write AS cache_write_tokens,
                  token_cost_usd AS cost_usd,
                  token_unpriced_turns AS unpriced_turns,
                  1 AS pending_turns
           FROM session_spend_recovery
           WHERE recorded_at IS NULL
         )
         SELECT COUNT(DISTINCT session_id) AS sessions,
                SUM(turns) AS turns,
                SUM(input_tokens) AS input_tokens,
                SUM(output_tokens) AS output_tokens,
                SUM(reasoning_tokens) AS reasoning_tokens,
                SUM(cache_read_tokens) AS cache_read_tokens,
                SUM(cache_write_tokens) AS cache_write_tokens,
                SUM(COALESCE(cost_usd, 0)) AS cost_usd,
                SUM(unpriced_turns) AS unpriced_turns,
                COUNT(DISTINCT CASE WHEN pending_turns > 0 THEN session_id END) AS pending_sessions,
                SUM(pending_turns) AS pending_turns,
                SUM(CASE WHEN pending_turns > 0 THEN input_tokens ELSE 0 END) AS pending_input_tokens,
                SUM(CASE WHEN pending_turns > 0 THEN output_tokens ELSE 0 END) AS pending_output_tokens,
                SUM(CASE WHEN pending_turns > 0 THEN reasoning_tokens ELSE 0 END) AS pending_reasoning_tokens,
                SUM(CASE WHEN pending_turns > 0 THEN cache_read_tokens ELSE 0 END) AS pending_cache_read_tokens,
                SUM(CASE WHEN pending_turns > 0 THEN cache_write_tokens ELSE 0 END) AS pending_cache_write_tokens,
                SUM(CASE WHEN pending_turns > 0 THEN COALESCE(cost_usd, 0) ELSE 0 END) AS pending_cost_usd,
                SUM(CASE WHEN pending_turns > 0 THEN unpriced_turns ELSE 0 END) AS pending_unpriced_turns
         FROM spend_rows`,
      )
      .get() as {
        sessions: number;
        turns: number | null;
        input_tokens: number | null;
        output_tokens: number | null;
        reasoning_tokens: number | null;
        cache_read_tokens: number | null;
        cache_write_tokens: number | null;
        cost_usd: number | null;
        unpriced_turns: number | null;
        pending_sessions: number;
        pending_turns: number | null;
        pending_input_tokens: number | null;
        pending_output_tokens: number | null;
        pending_reasoning_tokens: number | null;
        pending_cache_read_tokens: number | null;
        pending_cache_write_tokens: number | null;
        pending_cost_usd: number | null;
        pending_unpriced_turns: number | null;
      };

    return {
      sessions: Number(row.sessions ?? 0),
      turns: Number(row.turns ?? 0),
      inputTokens: Number(row.input_tokens ?? 0),
      outputTokens: Number(row.output_tokens ?? 0),
      reasoningTokens: Number(row.reasoning_tokens ?? 0),
      cacheReadTokens: Number(row.cache_read_tokens ?? 0),
      cacheWriteTokens: Number(row.cache_write_tokens ?? 0),
      costUsd: Number(row.cost_usd ?? 0),
      unpricedTurns: Number(row.unpriced_turns ?? 0),
      pendingSessions: Number(row.pending_sessions ?? 0),
      pendingTurns: Number(row.pending_turns ?? 0),
      pendingInputTokens: Number(row.pending_input_tokens ?? 0),
      pendingOutputTokens: Number(row.pending_output_tokens ?? 0),
      pendingReasoningTokens: Number(row.pending_reasoning_tokens ?? 0),
      pendingCacheReadTokens: Number(row.pending_cache_read_tokens ?? 0),
      pendingCacheWriteTokens: Number(row.pending_cache_write_tokens ?? 0),
      pendingCostUsd: Number(row.pending_cost_usd ?? 0),
      pendingUnpricedTurns: Number(row.pending_unpriced_turns ?? 0),
    };
  }

  /** Releases the database handle (tests and shutdown). */
  public close(): void {
    if (!this.db) return;
    try {
      this.db.close();
    } catch (error: unknown) {
      logger.warn('Session event journal could not close its database handle cleanly.', error);
    }
    this.db = null;
  }

  private requireDb(): BetterSqliteDatabase {
    if (this.db) return this.db;

    const directory = path.dirname(this.dbPath);
    fs.mkdirSync(directory, { recursive: true });

    const Database = loadBetterSqlite3();
    const db = new Database(this.dbPath);
    db.pragma(`busy_timeout = ${this.busyTimeoutMs}`);
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = FULL');

    const migrate = db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS session_event (
          session_id TEXT NOT NULL,
          seq INTEGER NOT NULL,
          emitted_at TEXT NOT NULL,
          kind TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          prev_hash TEXT NOT NULL,
          hash TEXT NOT NULL,
          spend_id TEXT,
          turn_index INTEGER,
          PRIMARY KEY (session_id, seq)
        );
        CREATE INDEX IF NOT EXISTS idx_session_event_kind
          ON session_event (session_id, kind, seq);
        CREATE INDEX IF NOT EXISTS idx_session_event_kind_session
          ON session_event (kind, session_id);
        CREATE TABLE IF NOT EXISTS session_checkpoint (
          session_id TEXT PRIMARY KEY,
          last_seq INTEGER NOT NULL,
          last_hash TEXT NOT NULL,
          last_event_kind TEXT,
          has_created INTEGER NOT NULL,
          has_forked INTEGER NOT NULL,
          fork_parent_session_id TEXT,
          fork_point_turn_index INTEGER,
          title TEXT,
          directory TEXT,
          model TEXT,
          message_count INTEGER NOT NULL,
          highest_turn_index INTEGER NOT NULL,
          token_turns INTEGER NOT NULL,
          token_input INTEGER NOT NULL,
          token_output INTEGER NOT NULL,
          token_reasoning INTEGER NOT NULL DEFAULT 0,
          token_cache_read INTEGER NOT NULL,
          token_cache_write INTEGER NOT NULL,
          token_cost_usd REAL NOT NULL,
          token_unpriced_turns INTEGER NOT NULL,
          last_turn_at TEXT,
          time_created TEXT,
          time_updated TEXT
        );
        CREATE TABLE IF NOT EXISTS session_spend_recovery (
          spend_id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          payload_hash TEXT NOT NULL,
          created_at TEXT NOT NULL,
          recorded_at TEXT,
          event_seq INTEGER,
          event_hash TEXT,
          last_error TEXT,
          token_input INTEGER NOT NULL,
          token_output INTEGER NOT NULL,
          token_reasoning INTEGER NOT NULL DEFAULT 0,
          token_cache_read INTEGER NOT NULL DEFAULT 0,
          token_cache_write INTEGER NOT NULL DEFAULT 0,
          token_cost_usd REAL,
          token_unpriced_turns INTEGER NOT NULL
        );
      `);

      const eventColumns = new Set(
        (db.prepare('PRAGMA table_info(session_event)').all() as Array<{ name: string }>)
          .map((column) => column.name),
      );
      if (!eventColumns.has('spend_id')) {
        db.exec('ALTER TABLE session_event ADD COLUMN spend_id TEXT');
      }
      if (!eventColumns.has('turn_index')) {
        db.exec('ALTER TABLE session_event ADD COLUMN turn_index INTEGER');
      }

      const checkpointColumns = new Set(
        (db.prepare('PRAGMA table_info(session_checkpoint)').all() as Array<{ name: string }>)
          .map((column) => column.name),
      );
      if (!checkpointColumns.has('token_reasoning')) {
        db.exec(
          'ALTER TABLE session_checkpoint ADD COLUMN token_reasoning INTEGER NOT NULL DEFAULT 0',
        );
      }

      db.exec(`
        UPDATE session_event
        SET spend_id = CASE
          WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.spendId')
          ELSE NULL
        END
        WHERE kind = 'tokens.recorded' AND spend_id IS NULL;
        UPDATE session_event
        SET turn_index = CASE
          WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.turnIndex')
          ELSE NULL
        END
        WHERE kind = 'message.appended' AND turn_index IS NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_session_event_spend
          ON session_event (session_id, spend_id)
          WHERE spend_id IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_session_event_prefix
          ON session_event (session_id, turn_index, seq)
          WHERE kind = 'message.appended';
        CREATE INDEX IF NOT EXISTS idx_session_spend_recovery_pending
          ON session_spend_recovery (created_at, spend_id)
          WHERE recorded_at IS NULL;
        CREATE INDEX IF NOT EXISTS idx_session_spend_recovery_session_pending
          ON session_spend_recovery (session_id, created_at, spend_id)
          WHERE recorded_at IS NULL;
      `);
    });
    migrate.immediate();

    this.db = db;
    return db;
  }

  private stateFromCheckpoint(
    checkpoint: CheckpointRow | null,
    pending: SessionPendingSpendTotals,
  ): SessionJournalState {
    const state = checkpoint ? checkpointRowToState(checkpoint) : emptyCheckpointState();
    const lastTurnAt = state.lastTurnAt && pending.lastTurnAt
      ? (state.lastTurnAt > pending.lastTurnAt ? state.lastTurnAt : pending.lastTurnAt)
      : (state.lastTurnAt ?? pending.lastTurnAt);
    return {
      exists: checkpoint !== null || pending.turns > 0,
      lastSeq: state.lastSeq,
      lastHash: state.lastHash,
      lastEventKind: state.lastEventKind,
      hasCreatedEvent: state.hasCreated,
      hasForkedEvent: state.hasForked,
      forkParentSessionId: state.forkParentSessionId,
      forkPointTurnIndex: state.forkPointTurnIndex,
      messageCount: state.messageCount,
      highestTurnIndex: state.highestTurnIndex,
      tokenTotals: {
        turns: state.tokenTurns + pending.turns,
        inputTokens: state.tokenInput + pending.inputTokens,
        outputTokens: state.tokenOutput + pending.outputTokens,
        reasoningTokens: state.tokenReasoning + pending.reasoningTokens,
        cacheReadTokens: state.tokenCacheRead + pending.cacheReadTokens,
        cacheWriteTokens: state.tokenCacheWrite + pending.cacheWriteTokens,
        costUsd: state.tokenCostUsd + pending.costUsd,
        unpricedTurns: state.tokenUnpricedTurns + pending.unpricedTurns,
        pendingTurns: pending.turns,
        lastTurnAt,
      },
      timeCreated: state.timeCreated,
      timeUpdated: state.timeUpdated,
    };
  }

  private readCheckpointRow(sessionId: string): CheckpointRow | null {
    const row = this.requireDb()
      .prepare(
        `SELECT session_id, last_seq, last_hash, last_event_kind, has_created, has_forked,
                fork_parent_session_id, fork_point_turn_index, title, directory, model,
                message_count, highest_turn_index, token_turns, token_input, token_output,
                token_reasoning, token_cache_read, token_cache_write, token_cost_usd, token_unpriced_turns,
                last_turn_at, time_created, time_updated
         FROM session_checkpoint WHERE session_id = ?`,
      )
      .get(sessionId) as CheckpointRow | undefined;
    return row ?? null;
  }

  private writeCheckpointRow(db: BetterSqliteDatabase, checkpoint: CheckpointRow): void {
    db.prepare(
      `INSERT INTO session_checkpoint (
         session_id, last_seq, last_hash, last_event_kind, has_created, has_forked,
         fork_parent_session_id, fork_point_turn_index, title, directory, model,
         message_count, highest_turn_index, token_turns, token_input, token_output,
         token_reasoning, token_cache_read, token_cache_write, token_cost_usd, token_unpriced_turns,
         last_turn_at, time_created, time_updated
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         last_seq = excluded.last_seq,
         last_hash = excluded.last_hash,
         last_event_kind = excluded.last_event_kind,
         has_created = excluded.has_created,
         has_forked = excluded.has_forked,
         fork_parent_session_id = excluded.fork_parent_session_id,
         fork_point_turn_index = excluded.fork_point_turn_index,
         title = excluded.title,
         directory = excluded.directory,
         model = excluded.model,
         message_count = excluded.message_count,
         highest_turn_index = excluded.highest_turn_index,
         token_turns = excluded.token_turns,
         token_input = excluded.token_input,
         token_output = excluded.token_output,
         token_reasoning = excluded.token_reasoning,
         token_cache_read = excluded.token_cache_read,
         token_cache_write = excluded.token_cache_write,
         token_cost_usd = excluded.token_cost_usd,
         token_unpriced_turns = excluded.token_unpriced_turns,
         last_turn_at = excluded.last_turn_at,
         time_created = excluded.time_created,
         time_updated = excluded.time_updated`,
    ).run(
      checkpoint.session_id,
      checkpoint.last_seq,
      checkpoint.last_hash,
      checkpoint.last_event_kind,
      checkpoint.has_created,
      checkpoint.has_forked,
      checkpoint.fork_parent_session_id,
      checkpoint.fork_point_turn_index,
      checkpoint.title,
      checkpoint.directory,
      checkpoint.model,
      checkpoint.message_count,
      checkpoint.highest_turn_index,
      checkpoint.token_turns,
      checkpoint.token_input,
      checkpoint.token_output,
      checkpoint.token_reasoning,
      checkpoint.token_cache_read,
      checkpoint.token_cache_write,
      checkpoint.token_cost_usd,
      checkpoint.token_unpriced_turns,
      checkpoint.last_turn_at,
      checkpoint.time_created,
      checkpoint.time_updated,
    );
  }

  /** Appends one event inside an already-open immediate transaction. */
  private appendEventInTransaction(
    db: BetterSqliteDatabase,
    sessionId: string,
    payload: SessionEventPayload,
    emittedAt = new Date().toISOString(),
  ): SessionEvent {
    const checkpoint = this.computeCheckpoint(sessionId);
    if (checkpoint) {
      this.writeCheckpointRow(db, checkpoint);
    }
    const tail = this.readTailRow(sessionId);
    if (tail && !this.rowMatchesItsHash(tail)) {
      throw new Error(
        `Session event journal for '${sessionId}' has a broken hash chain at seq ${tail.seq}; refusing to append.`,
      );
    }
    const validatedPayload = parseSessionEventPayload(payload);
    const envelope: SessionEvent = {
      contractVersion: SESSION_EVENT_CONTRACT_VERSION,
      seq: tail ? tail.seq + 1 : 1,
      sessionId,
      emittedAt,
      payload: validatedPayload,
      prevHash: tail ? tail.hash : GENESIS_PREV_HASH,
      hash: '',
    };
    envelope.hash = sha256(hashableText(envelope));
    this.insertRow(db, envelope);
    this.applyEventToStoredCheckpoint(db, envelope);
    return envelope;
  }

  /** Applies one event to the stored checkpoint of its session. */
  private applyEventToStoredCheckpoint(db: BetterSqliteDatabase, event: SessionEvent): void {
    const stored = this.readCheckpointRow(event.sessionId);
    const state = stored ? checkpointRowToState(stored) : emptyCheckpointState();
    applyEventToCheckpoint(state, event);
    this.writeCheckpointRow(db, checkpointStateToRow(event.sessionId, state));
  }

  private insertRow(db: BetterSqliteDatabase, event: SessionEvent): void {
    const spendId = event.payload.kind === 'tokens.recorded'
      ? event.payload.spendId ?? null
      : null;
    const turnIndex = event.payload.kind === 'message.appended'
      ? event.payload.turnIndex
      : null;
    db.prepare(
      `INSERT INTO session_event (
         session_id, seq, emitted_at, kind, payload_json, prev_hash, hash, spend_id, turn_index
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      event.sessionId,
      event.seq,
      event.emittedAt,
      event.payload.kind,
      canonicalJson(event.payload),
      event.prevHash,
      event.hash,
      spendId,
      turnIndex,
    );
  }

  private readTailRow(sessionId: string): JournalRow | null {
    const row = this.requireDb()
      .prepare(
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash, spend_id, turn_index
         FROM session_event WHERE session_id = ? ORDER BY seq DESC LIMIT 1`,
      )
      .get(sessionId) as JournalRow | undefined;
    return row ?? null;
  }

  private readRowAt(sessionId: string, seq: number): JournalRow | null {
    const row = this.requireDb()
      .prepare(
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash, spend_id, turn_index
         FROM session_event WHERE session_id = ? AND seq = ?`,
      )
      .get(sessionId, seq) as JournalRow | undefined;
    return row ?? null;
  }

  private readSpendRecoveryRow(spendId: string): SpendRecoveryRow | null {
    const row = this.requireDb()
      .prepare(
        `SELECT spend_id, session_id, payload_json, payload_hash, created_at, recorded_at,
                event_seq, event_hash, last_error, token_input, token_output, token_reasoning,
                token_cache_read, token_cache_write, token_cost_usd, token_unpriced_turns
         FROM session_spend_recovery WHERE spend_id = ?`,
      )
      .get(spendId) as SpendRecoveryRow | undefined;
    return row ?? null;
  }

  private validateSpendRecoveryRow(row: SpendRecoveryRow): SessionTokensRecordedPayload {
    if (!SESSION_ID_PATTERN.test(row.session_id)) {
      throw new Error(`Session spend recovery '${row.spend_id}' has an invalid session id.`);
    }
    const payload = parseTokensRecordedPayload(row.payload_json);
    if (row.payload_hash !== sha256(canonicalJson(payload))) {
      throw new Error(`Session spend recovery '${row.spend_id}' failed its payload integrity check.`);
    }
    if (payload.spendId !== row.spend_id) {
      throw new Error(`Session spend recovery '${row.spend_id}' has a mismatched spend identity.`);
    }
    const expected = {
      inputTokens: payload.inputTokens,
      outputTokens: payload.outputTokens,
      reasoningTokens: payload.reasoningTokens ?? 0,
      cacheReadTokens: payload.cacheReadTokens ?? 0,
      cacheWriteTokens: payload.cacheWriteTokens ?? 0,
      costUsd: payload.costUsd ?? null,
      unpricedTurns: payload.costUsd === undefined || payload.costUsd === null ? 1 : 0,
    };
    if (
      row.token_input !== expected.inputTokens
      || row.token_output !== expected.outputTokens
      || row.token_reasoning !== expected.reasoningTokens
      || row.token_cache_read !== expected.cacheReadTokens
      || row.token_cache_write !== expected.cacheWriteTokens
      || row.token_cost_usd !== expected.costUsd
      || row.token_unpriced_turns !== expected.unpricedTurns
    ) {
      throw new Error(`Session spend recovery '${row.spend_id}' has inconsistent materialized totals.`);
    }
    return payload;
  }

  private reconcileSpendById(spendId: string): {
    readonly event: SessionEvent | null;
    readonly error?: string;
  } {
    const db = this.requireDb();
    const reconcile = db.transaction((id: string): SessionEvent => {
      const row = this.readSpendRecoveryRow(id);
      if (!row) {
        throw new Error(`Session spend recovery '${id}' does not exist.`);
      }
      const payload = this.validateSpendRecoveryRow(row);

      if (row.recorded_at !== null) {
        if (row.event_seq === null || row.event_hash === null) {
          throw new Error(`Session spend recovery '${id}' is marked recorded without an event reference.`);
        }
        const eventRow = this.readEventRowByIdentity(row.session_id, row.event_seq, row.event_hash);
        if (!eventRow || !this.rowMatchesItsHash(eventRow)) {
          throw new Error(`Session spend recovery '${id}' references a missing or invalid event.`);
        }
        this.verifyEventChain(row.session_id, row.event_seq);
        return this.rowToEvent(eventRow);
      }

      const existingEvent = this.readEventRowBySpendId(row.session_id, id);
      if (existingEvent) {
        this.verifyEventChain(row.session_id, existingEvent.seq);
        const event = this.rowToEvent(existingEvent);
        db.prepare(
          `UPDATE session_spend_recovery
           SET recorded_at = ?, event_seq = ?, event_hash = ?, last_error = NULL
           WHERE spend_id = ?`,
        ).run(row.created_at, event.seq, event.hash, id);
        return event;
      }

      const event = this.appendEventInTransaction(db, row.session_id, payload, row.created_at);
      db.prepare(
        `UPDATE session_spend_recovery
         SET recorded_at = ?, event_seq = ?, event_hash = ?, last_error = NULL
         WHERE spend_id = ?`,
      ).run(new Date().toISOString(), event.seq, event.hash, id);
      return event;
    });

    try {
      return { event: reconcile.immediate(spendId) };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      try {
        db.prepare(
          `UPDATE session_spend_recovery SET last_error = ? WHERE spend_id = ?`,
        ).run(message, spendId);
      } catch (diagnosticError: unknown) {
        logger.error(
          `Session event journal could not store the reconciliation error for spend '${spendId}'.`,
          diagnosticError,
        );
      }
      return { event: null, error: message };
    }
  }

  private countPendingSpendRows(sessionId?: string): number {
    const row = this.requireDb()
      .prepare(
        `SELECT COUNT(*) AS count
         FROM session_spend_recovery
         WHERE recorded_at IS NULL ${sessionId === undefined ? '' : 'AND session_id = ?'}`,
      )
      .get(...(sessionId === undefined ? [] : [sessionId])) as { count: number };
    return Number(row.count ?? 0);
  }

  private readPendingSpendAggregate(sessionId?: string): SessionPendingSpendTotals {
    const db = this.requireDb();
    const pendingRows = db
      .prepare(
        `SELECT spend_id, session_id, payload_json, payload_hash, created_at, recorded_at,
                event_seq, event_hash, last_error, token_input, token_output, token_reasoning,
                token_cache_read, token_cache_write, token_cost_usd, token_unpriced_turns
         FROM session_spend_recovery
         WHERE recorded_at IS NULL ${sessionId === undefined ? '' : 'AND session_id = ?'}`,
      )
      .all(...(sessionId === undefined ? [] : [sessionId])) as SpendRecoveryRow[];
    for (const pendingRow of pendingRows) {
      this.validateSpendRecoveryRow(pendingRow);
    }

    const row = db
      .prepare(
        `SELECT COUNT(DISTINCT session_id) AS sessions,
                COUNT(*) AS turns,
                SUM(token_input) AS input_tokens,
                SUM(token_output) AS output_tokens,
                SUM(token_reasoning) AS reasoning_tokens,
                SUM(token_cache_read) AS cache_read_tokens,
                SUM(token_cache_write) AS cache_write_tokens,
                SUM(COALESCE(token_cost_usd, 0)) AS cost_usd,
                SUM(token_unpriced_turns) AS unpriced_turns,
                MAX(created_at) AS last_turn_at
         FROM session_spend_recovery
         WHERE recorded_at IS NULL ${sessionId === undefined ? '' : 'AND session_id = ?'}`,
      )
      .get(...(sessionId === undefined ? [] : [sessionId])) as SpendAggregateRow;
    return {
      sessions: Number(row.sessions ?? 0),
      turns: Number(row.turns ?? 0),
      inputTokens: Number(row.input_tokens ?? 0),
      outputTokens: Number(row.output_tokens ?? 0),
      reasoningTokens: Number(row.reasoning_tokens ?? 0),
      cacheReadTokens: Number(row.cache_read_tokens ?? 0),
      cacheWriteTokens: Number(row.cache_write_tokens ?? 0),
      costUsd: Number(row.cost_usd ?? 0),
      unpricedTurns: Number(row.unpriced_turns ?? 0),
      lastTurnAt: row.last_turn_at ?? null,
    };
  }

  private readEventRowByIdentity(
    sessionId: string,
    seq: number,
    hash: string,
  ): JournalRow | null {
    const row = this.requireDb()
      .prepare(
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash, spend_id, turn_index
         FROM session_event WHERE session_id = ? AND seq = ? AND hash = ?`,
      )
      .get(sessionId, seq, hash) as JournalRow | undefined;
    return row ?? null;
  }

  private readEventRowBySpendId(sessionId: string, spendId: string): JournalRow | null {
    const row = this.requireDb()
      .prepare(
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash, spend_id, turn_index
         FROM session_event WHERE session_id = ? AND spend_id = ? LIMIT 1`,
      )
      .get(sessionId, spendId) as JournalRow | undefined;
    return row ?? null;
  }

  private sessionExists(sessionId: string): boolean {
    const row = this.requireDb()
      .prepare('SELECT 1 FROM session_event WHERE session_id = ? LIMIT 1')
      .get(sessionId);
    return Boolean(row);
  }

  private readEventRowsChunk(
    sessionId: string,
    afterSeq: number,
    throughSeq: number | null,
    limit: number,
  ): JournalRow[] {
    if (throughSeq === null) {
      return this.requireDb()
        .prepare(
          `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash, spend_id, turn_index
           FROM session_event
           WHERE session_id = ? AND seq > ?
           ORDER BY seq ASC
           LIMIT ?`,
        )
        .all(sessionId, afterSeq, limit) as JournalRow[];
    }
    return this.requireDb()
      .prepare(
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash, spend_id, turn_index
         FROM session_event
         WHERE session_id = ? AND seq > ? AND seq <= ?
         ORDER BY seq ASC
         LIMIT ?`,
      )
      .all(sessionId, afterSeq, throughSeq, limit) as JournalRow[];
  }

  private rowMatchesItsHash(row: JournalRow): boolean {
    try {
      const event = this.rowToEvent(row);
      return sha256(hashableText(event)) === row.hash;
    } catch {
      return false;
    }
  }

  private verifyRow(row: JournalRow, expectedSeq: number, expectedPrevHash: string): string | null {
    if (row.seq !== expectedSeq) {
      return `Event at seq ${row.seq} breaks the sequence (expected ${expectedSeq}).`;
    }
    if (row.prev_hash !== expectedPrevHash) {
      return `Event at seq ${row.seq} breaks the hash chain.`;
    }
    let event: SessionEvent;
    try {
      event = this.rowToEvent(row);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return `Event at seq ${row.seq} has an invalid payload: ${message}`;
    }
    if (sha256(hashableText(event)) !== row.hash) {
      return `Event at seq ${row.seq} fails hash verification.`;
    }
    if (event.payload.kind !== row.kind) {
      return `Event at seq ${row.seq} has a payload kind that does not match its index.`;
    }
    if (
      event.payload.kind === 'message.appended'
      && row.turn_index !== event.payload.turnIndex
    ) {
      return `Event at seq ${row.seq} has a mismatched materialized turn index.`;
    }
    if (
      event.payload.kind === 'tokens.recorded'
      && (row.spend_id ?? undefined) !== (event.payload.spendId ?? undefined)
    ) {
      return `Event at seq ${row.seq} has a mismatched materialized spend identity.`;
    }
    return null;
  }

  private rowToEvent(row: JournalRow): SessionEvent {
    const parsed: unknown = JSON.parse(row.payload_json);
    return {
      contractVersion: SESSION_EVENT_CONTRACT_VERSION,
      seq: row.seq,
      sessionId: row.session_id,
      emittedAt: row.emitted_at,
      payload: parseSessionEventPayload(parsed),
      prevHash: row.prev_hash,
      hash: row.hash,
    };
  }

  private forkByPrefixInTransaction(
    db: BetterSqliteDatabase,
    sourceSessionId: string,
    forkPointTurnIndex: number,
    newSessionId: string,
    title: string | undefined,
  ): SessionForkByPrefixResult {
    if (!this.sessionExists(sourceSessionId)) {
      return this.forkFailure(sourceSessionId, '', `No event journal exists for session '${sourceSessionId}'.`);
    }

    const bounds = this.readForkBounds(sourceSessionId, forkPointTurnIndex);
    if (bounds.ok === false) {
      return this.forkFailure(sourceSessionId, '', bounds.error);
    }

    if (this.sessionExists(newSessionId)) {
      return this.resolveExistingFork(sourceSessionId, forkPointTurnIndex, newSessionId);
    }
    if (this.readCheckpointRow(newSessionId)) {
      return this.forkFailure(
        sourceSessionId,
        newSessionId,
        `Event journal for '${newSessionId}' already has a checkpoint and cannot be reused.`,
      );
    }

    this.verifyEventChain(sourceSessionId, bounds.cutoffSeq);

    let previousHash = GENESIS_PREV_HASH;
    let targetSeq = 0;
    let copiedEvents = 0;
    const checkpoint = emptyCheckpointState();
    let sourceSeq = 0;

    for (;;) {
      const rows = this.readEventRowsChunk(
        sourceSessionId,
        sourceSeq,
        bounds.cutoffSeq,
        DEFAULT_EVENT_CHUNK_SIZE,
      );
      if (rows.length === 0) break;
      for (const sourceRow of rows) {
        const sourceEvent = this.rowToEvent(sourceRow);
        sourceSeq = sourceRow.seq;
        if (!this.isCopyableForFork(sourceEvent, forkPointTurnIndex)) continue;

        const payload = sourceEvent.payload.kind === 'session.created' && title
          ? { ...sourceEvent.payload, title }
          : sourceEvent.payload;
        const targetEvent: SessionEvent = {
          contractVersion: SESSION_EVENT_CONTRACT_VERSION,
          seq: targetSeq + 1,
          sessionId: newSessionId,
          emittedAt: sourceEvent.emittedAt,
          payload,
          prevHash: previousHash,
          hash: '',
        };
        targetEvent.hash = sha256(hashableText(targetEvent));
        this.insertRow(db, targetEvent);
        applyEventToCheckpoint(checkpoint, targetEvent);
        previousHash = targetEvent.hash;
        targetSeq = targetEvent.seq;
        copiedEvents += 1;
      }
      if (rows[rows.length - 1]?.seq === bounds.cutoffSeq) break;
    }

    if (copiedEvents !== forkPointTurnIndex + 1) {
      throw new Error(
        `Source event journal did not contain a contiguous prefix of ${forkPointTurnIndex} turns.`,
      );
    }

    const lineage: SessionEvent = {
      contractVersion: SESSION_EVENT_CONTRACT_VERSION,
      seq: targetSeq + 1,
      sessionId: newSessionId,
      emittedAt: new Date().toISOString(),
      payload: {
        kind: 'session.forked',
        parentSessionId: sourceSessionId,
        forkPointTurnIndex,
      },
      prevHash: previousHash,
      hash: '',
    };
    lineage.hash = sha256(hashableText(lineage));
    this.insertRow(db, lineage);
    applyEventToCheckpoint(checkpoint, lineage);
    this.writeCheckpointRow(db, checkpointStateToRow(newSessionId, checkpoint));

    return { ok: true, newSessionId, copiedEvents };
  }

  private readForkBounds(
    sourceSessionId: string,
    forkPointTurnIndex: number,
  ):
    | { readonly ok: true; readonly cutoffSeq: number }
    | { readonly ok: false; readonly error: string } {
    if (!Number.isInteger(forkPointTurnIndex) || forkPointTurnIndex < 0) {
      return {
        ok: false,
        error: `Fork turn index ${forkPointTurnIndex} is out of bounds (expected a nonnegative integer).`,
      };
    }

    const db = this.requireDb();
    const highest = db
      .prepare(
        `SELECT MAX(turn_index) AS highest_turn_index,
                COUNT(*) AS message_count,
                SUM(CASE WHEN turn_index IS NULL THEN 1 ELSE 0 END) AS missing_turn_index_count
         FROM session_event
         WHERE session_id = ? AND kind = 'message.appended'`,
      )
      .get(sourceSessionId) as {
        highest_turn_index: number | null;
        message_count: number;
        missing_turn_index_count: number | null;
      };
    if (Number(highest.missing_turn_index_count ?? 0) > 0) {
      return { ok: false, error: 'Source event journal has a message without a materialized turn index.' };
    }
    const highestTurnIndex = highest.highest_turn_index ?? -1;
    if (forkPointTurnIndex > highestTurnIndex + 1) {
      return {
        ok: false,
        error: `Fork turn index ${forkPointTurnIndex} is out of bounds (journal holds turns 0..${highestTurnIndex + 1}).`,
      };
    }

    const creation = db
      .prepare(
        `SELECT COUNT(*) AS creation_count, MIN(seq) AS creation_seq
         FROM session_event
         WHERE session_id = ? AND kind = 'session.created'`,
      )
      .get(sourceSessionId) as { creation_count: number; creation_seq: number | null };
    if (creation.creation_count !== 1 || creation.creation_seq === null) {
      return {
        ok: false,
        error: `Event journal for '${sourceSessionId}' must contain exactly one 'session.created' event; cannot fork.`,
      };
    }

    const prefix = db
      .prepare(
        `SELECT COUNT(*) AS message_count,
                COUNT(DISTINCT turn_index) AS distinct_turn_count,
                MIN(turn_index) AS minimum_turn_index,
                MAX(turn_index) AS maximum_turn_index,
                MAX(seq) AS maximum_seq
         FROM session_event
         WHERE session_id = ? AND kind = 'message.appended' AND turn_index < ?`,
      )
      .get(sourceSessionId, forkPointTurnIndex) as {
        message_count: number;
        distinct_turn_count: number;
        minimum_turn_index: number | null;
        maximum_turn_index: number | null;
        maximum_seq: number | null;
      };
    if (
      prefix.message_count !== forkPointTurnIndex
      || prefix.distinct_turn_count !== forkPointTurnIndex
      || (forkPointTurnIndex > 0 && prefix.minimum_turn_index !== 0)
      || (forkPointTurnIndex > 0 && prefix.maximum_turn_index !== forkPointTurnIndex - 1)
    ) {
      return {
        ok: false,
        error: `Source event journal does not contain a contiguous prefix of ${forkPointTurnIndex} turns.`,
      };
    }

    const cutoffSeq = Math.max(
      creation.creation_seq,
      prefix.maximum_seq ?? creation.creation_seq,
    );
    return { ok: true, cutoffSeq };
  }

  private verifyEventChain(sessionId: string, throughSeq: number): void {
    let afterSeq = 0;
    let expectedSeq = 1;
    let expectedPrevHash = GENESIS_PREV_HASH;

    for (;;) {
      const rows = this.readEventRowsChunk(
        sessionId,
        afterSeq,
        throughSeq,
        DEFAULT_EVENT_CHUNK_SIZE,
      );
      if (rows.length === 0) break;
      for (const row of rows) {
        const failure = this.verifyRow(row, expectedSeq, expectedPrevHash);
        if (failure) {
          throw new Error(`Source event journal is corrupt: ${failure}`);
        }
        expectedPrevHash = row.hash;
        expectedSeq += 1;
        afterSeq = row.seq;
      }
      if (afterSeq >= throughSeq) break;
    }

    if (afterSeq !== throughSeq) {
      throw new Error(`Source event journal is corrupt: event ${throughSeq} is missing.`);
    }
  }

  private resolveExistingFork(
    sourceSessionId: string,
    forkPointTurnIndex: number,
    newSessionId: string,
  ): SessionForkByPrefixResult {
    let checkpoint: CheckpointRow | null;
    try {
      checkpoint = this.computeCheckpoint(newSessionId);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return this.forkFailure(sourceSessionId, newSessionId, message);
    }
    if (
      !checkpoint
      || checkpoint.fork_parent_session_id !== sourceSessionId
      || checkpoint.fork_point_turn_index !== forkPointTurnIndex
      || checkpoint.message_count !== forkPointTurnIndex
      || checkpoint.has_created !== 1
      || checkpoint.token_turns !== 0
    ) {
      return this.forkFailure(
        sourceSessionId,
        newSessionId,
        `Event journal for '${newSessionId}' already exists and is not the requested fork.`,
      );
    }
    return {
      ok: true,
      newSessionId,
      copiedEvents: checkpoint.message_count + 1,
    };
  }

  private isCopyableForFork(event: SessionEvent, forkPointTurnIndex: number): boolean {
    if (event.payload.kind === 'session.created') return true;
    if (event.payload.kind === 'message.appended') return event.payload.turnIndex < forkPointTurnIndex;
    return false;
  }

  private forkFailure(sourceSessionId: string, newSessionId: string, error: string): SessionForkByPrefixResult {
    return { ok: false, newSessionId, copiedEvents: 0, error };
  }

  private assertValidSessionId(sessionId: string): void {
    if (!sessionId || !SESSION_ID_PATTERN.test(sessionId)) {
      throw new Error(`Invalid session id '${sessionId}' for the event journal (expected [A-Za-z0-9_-]+).`);
    }
  }
}
