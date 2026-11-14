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

export const SESSION_EVENT_CONTRACT_VERSION = 'session.event/v1';

const GENESIS_PREV_HASH = 'genesis';
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const DEFAULT_MAX_REPLAY_EVENTS = 50_000;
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
  costUsd?: number;
  pricingSource?: string;
  pricingFreshness?: 'fresh' | 'stale' | 'unknown';
  providerName?: string;
  modelId?: string;
  surface?: string;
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
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly costUsd: number;
  /** Turns recorded without a price: their cost is unknown, not zero. */
  readonly unpricedTurns: number;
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
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly costUsd: number;
  /** Turns recorded without a price: their cost is unknown, not zero. */
  readonly unpricedTurns: number;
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
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costUsd: 0,
    unpricedTurns: 0,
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
      state.tokenCacheRead += payload.cacheReadTokens ?? 0;
      state.tokenCacheWrite += payload.cacheWriteTokens ?? 0;
      state.tokenCostUsd += payload.costUsd ?? 0;
      if (payload.costUsd === undefined) state.tokenUnpricedTurns += 1;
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
    tokenCacheRead: row.token_cache_read,
    tokenCacheWrite: row.token_cache_write,
    tokenCostUsd: row.token_cost_usd,
    tokenUnpricedTurns: row.token_unpriced_turns,
    lastTurnAt: row.last_turn_at,
    timeCreated: row.time_created,
    timeUpdated: row.time_updated,
  };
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
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, member]) => member !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries.map(([key, member]) => `${JSON.stringify(key)}:${canonicalJson(member)}`).join(',')}}`;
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
    const write = db.transaction((): SessionEvent => {
      const tail = this.readTailRow(sessionId);
      if (tail && !this.rowMatchesItsHash(tail)) {
        throw new Error(
          `Session event journal for '${sessionId}' has a broken hash chain at seq ${tail.seq}; refusing to append.`,
        );
      }
      const prevHash = tail ? tail.hash : GENESIS_PREV_HASH;
      const seq = tail ? tail.seq + 1 : 1;
      const envelope: SessionEvent = {
        contractVersion: SESSION_EVENT_CONTRACT_VERSION,
        seq,
        sessionId,
        emittedAt: new Date().toISOString(),
        payload,
        prevHash,
        hash: '',
      };
      envelope.hash = sha256(hashableText(envelope));
      this.insertRow(db, envelope);
      this.applyEventToStoredCheckpoint(db, envelope);
      return envelope;
    });
    return write.immediate();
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
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash
         FROM session_event
         WHERE session_id = ? AND seq > ?
         ORDER BY seq ASC
         LIMIT ?`,
      )
      .all(sessionId, sinceSeq, maxEvents + 1) as JournalRow[];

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

    const anchor = sinceSeq > 0 ? this.readRowAt(sessionId, sinceSeq) : null;
    if (sinceSeq > 0 && !anchor) {
      return {
        events: [],
        integrity: 'broken',
        truncated: false,
        nextSeq: sinceSeq,
        error: `Journal for '${sessionId}' has no event at seq ${sinceSeq}; the history was truncated.`,
      };
    }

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
    const db = this.requireDb();

    const sourceReplay = this.replay(sourceSessionId, { maxEvents: Number.MAX_SAFE_INTEGER });
    if (sourceReplay.integrity === 'missing') {
      return this.forkFailure(sourceSessionId, '', `No event journal exists for session '${sourceSessionId}'.`);
    }
    if (sourceReplay.integrity === 'broken') {
      return this.forkFailure(sourceSessionId, '', `Source event journal is corrupt: ${sourceReplay.error}`);
    }
    if (!sourceReplay.events.some((event) => event.payload.kind === 'session.created')) {
      return this.forkFailure(
        sourceSessionId,
        '',
        `Event journal for '${sourceSessionId}' has no 'session.created' event; cannot fork.`,
      );
    }

    const highestTurnIndex = sourceReplay.events.reduce(
      (highest, event) =>
        event.payload.kind === 'message.appended' ? Math.max(highest, event.payload.turnIndex) : highest,
      -1,
    );
    if (!Number.isInteger(forkPointTurnIndex) || forkPointTurnIndex < 0 || forkPointTurnIndex > highestTurnIndex + 1) {
      return this.forkFailure(
        sourceSessionId,
        '',
        `Fork turn index ${forkPointTurnIndex} is out of bounds (journal holds turns 0..${highestTurnIndex + 1}).`,
      );
    }

    const newSessionId = options.newSessionId ?? `ses_${randomBytes(6).toString('hex')}`;
    this.assertValidSessionId(newSessionId);
    if (this.sessionExists(newSessionId)) {
      return this.forkFailure(sourceSessionId, newSessionId, `Event journal for '${newSessionId}' already exists.`);
    }

    const copied = sourceReplay.events.filter((event) => this.isCopyableForFork(event, forkPointTurnIndex));

    const write = db.transaction(() => {
      let prevHash = GENESIS_PREV_HASH;
      let seq = 0;
      const checkpoint = emptyCheckpointState();
      for (const sourceEvent of copied) {
        const payload =
          sourceEvent.payload.kind === 'session.created' && options.title
            ? { ...sourceEvent.payload, title: options.title }
            : sourceEvent.payload;
        const envelope: SessionEvent = {
          contractVersion: SESSION_EVENT_CONTRACT_VERSION,
          seq: seq + 1,
          sessionId: newSessionId,
          emittedAt: sourceEvent.emittedAt,
          payload,
          prevHash,
          hash: '',
        };
        envelope.hash = sha256(hashableText(envelope));
        this.insertRow(db, envelope);
        applyEventToCheckpoint(checkpoint, envelope);
        prevHash = envelope.hash;
        seq = envelope.seq;
      }
      const lineage: SessionEvent = {
        contractVersion: SESSION_EVENT_CONTRACT_VERSION,
        seq: seq + 1,
        sessionId: newSessionId,
        emittedAt: new Date().toISOString(),
        payload: {
          kind: 'session.forked',
          parentSessionId: sourceSessionId,
          forkPointTurnIndex,
        },
        prevHash,
        hash: '',
      };
      lineage.hash = sha256(hashableText(lineage));
      this.insertRow(db, lineage);
      applyEventToCheckpoint(checkpoint, lineage);
      this.writeCheckpointRow(db, checkpointStateToRow(newSessionId, checkpoint));
      return copied.length;
    });

    try {
      const copiedEvents = write.immediate();
      return { ok: true, newSessionId, copiedEvents };
    } catch (error) {
      throw error instanceof Error ? error : new Error(String(error));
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
    const checkpoint = this.readCheckpointRow(sessionId);
    if (checkpoint) return this.stateFromCheckpoint(checkpoint);

    const rebuilt = this.computeCheckpoint(sessionId);
    if (!rebuilt) return EMPTY_STATE;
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
    return this.stateFromCheckpoint(rebuilt);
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

  /** Computes the materialized checkpoint from the event log. */
  private computeCheckpoint(sessionId: string): CheckpointRow | null {
    const db = this.requireDb();
    const rows = db
      .prepare(
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash
         FROM session_event WHERE session_id = ? ORDER BY seq ASC`,
      )
      .all(sessionId) as JournalRow[];

    if (rows.length === 0) return null;

    const state = emptyCheckpointState();
    for (const row of rows) {
      applyEventToCheckpoint(state, this.rowToEvent(row));
    }
    return checkpointStateToRow(sessionId, state);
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
    const rebuilt = this.rebuildCheckpoint(sessionId);
    if (!stored && !rebuilt) return { ok: true, differences: [] };
    if (!stored) return { ok: false, differences: ['the checkpoint is missing'] };
    if (!rebuilt) return { ok: false, differences: ['the event log is empty'] };

    const differences: string[] = [];
    const compare = (field: string, left: unknown, right: unknown): void => {
      if (left !== right) differences.push(`${field}: checkpoint=${String(left)} log=${String(right)}`);
    };
    compare('lastSeq', stored.last_seq, rebuilt.last_seq);
    compare('lastHash', stored.last_hash, rebuilt.last_hash);
    compare('messageCount', stored.message_count, rebuilt.message_count);
    compare('highestTurnIndex', stored.highest_turn_index, rebuilt.highest_turn_index);
    compare('tokenTurns', stored.token_turns, rebuilt.token_turns);
    compare('tokenInput', stored.token_input, rebuilt.token_input);
    compare('tokenOutput', stored.token_output, rebuilt.token_output);
    compare('tokenCostUsd', stored.token_cost_usd, rebuilt.token_cost_usd);
    compare('tokenUnpricedTurns', stored.token_unpriced_turns, rebuilt.token_unpriced_turns);
    compare('forkParentSessionId', stored.fork_parent_session_id, rebuilt.fork_parent_session_id);
    compare('forkPointTurnIndex', stored.fork_point_turn_index, rebuilt.fork_point_turn_index);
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
    const db = this.requireDb();
    const rows = db
      .prepare(
        `SELECT session_id, token_turns, token_input, token_output, token_cache_read,
                token_cache_write, token_cost_usd, token_unpriced_turns, last_turn_at
         FROM session_checkpoint WHERE token_turns > 0 ORDER BY session_id ASC`,
      )
      .all() as Array<{
      session_id: string;
      token_turns: number;
      token_input: number;
      token_output: number;
      token_cache_read: number;
      token_cache_write: number;
      token_cost_usd: number;
      token_unpriced_turns: number;
      last_turn_at: string | null;
    }>;

    return rows.map((row) => ({
      sessionId: row.session_id,
      turns: Number(row.token_turns),
      inputTokens: Number(row.token_input),
      outputTokens: Number(row.token_output),
      cacheReadTokens: Number(row.token_cache_read),
      cacheWriteTokens: Number(row.token_cache_write),
      costUsd: Number(row.token_cost_usd),
      unpricedTurns: Number(row.token_unpriced_turns),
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
    const db = this.requireDb();
    const row = db
      .prepare(
        `SELECT COUNT(DISTINCT session_id) AS sessions,
                COUNT(*) AS turns,
                SUM(CAST(json_extract(payload_json, '$.inputTokens') AS INTEGER)) AS input_tokens,
                SUM(CAST(json_extract(payload_json, '$.outputTokens') AS INTEGER)) AS output_tokens,
                SUM(CAST(json_extract(payload_json, '$.cacheReadTokens') AS INTEGER)) AS cache_read_tokens,
                SUM(CAST(json_extract(payload_json, '$.cacheWriteTokens') AS INTEGER)) AS cache_write_tokens,
                SUM(CAST(json_extract(payload_json, '$.costUsd') AS REAL)) AS cost_usd,
                SUM(CASE WHEN json_extract(payload_json, '$.costUsd') IS NULL THEN 1 ELSE 0 END) AS unpriced_turns
         FROM session_event WHERE kind = 'tokens.recorded'`,
      )
      .get() as {
      sessions: number;
      turns: number;
      input_tokens: number | null;
      output_tokens: number | null;
      cache_read_tokens: number | null;
      cache_write_tokens: number | null;
      cost_usd: number | null;
      unpriced_turns: number | null;
    };

    return {
      sessions: Number(row.sessions ?? 0),
      turns: Number(row.turns ?? 0),
      inputTokens: Number(row.input_tokens ?? 0),
      outputTokens: Number(row.output_tokens ?? 0),
      cacheReadTokens: Number(row.cache_read_tokens ?? 0),
      cacheWriteTokens: Number(row.cache_write_tokens ?? 0),
      costUsd: Number(row.cost_usd ?? 0),
      unpricedTurns: Number(row.unpriced_turns ?? 0),
    };
  }

  /** Releases the database handle (tests and shutdown). */
  public close(): void {
    if (!this.db) return;
    try {
      this.db.close();
    } catch {
      // The handle is already gone; nothing else to release.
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
    db.pragma('synchronous = NORMAL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS session_event (
        session_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        emitted_at TEXT NOT NULL,
        kind TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        hash TEXT NOT NULL,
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
        token_cache_read INTEGER NOT NULL,
        token_cache_write INTEGER NOT NULL,
        token_cost_usd REAL NOT NULL,
        token_unpriced_turns INTEGER NOT NULL,
        last_turn_at TEXT,
        time_created TEXT,
        time_updated TEXT
      );
    `);

    this.db = db;
    return db;
  }

  private stateFromCheckpoint(checkpoint: CheckpointRow): SessionJournalState {
    const state = checkpointRowToState(checkpoint);
    return {
      exists: true,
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
        turns: state.tokenTurns,
        inputTokens: state.tokenInput,
        outputTokens: state.tokenOutput,
        cacheReadTokens: state.tokenCacheRead,
        cacheWriteTokens: state.tokenCacheWrite,
        costUsd: state.tokenCostUsd,
        unpricedTurns: state.tokenUnpricedTurns,
        lastTurnAt: state.lastTurnAt,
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
                token_cache_read, token_cache_write, token_cost_usd, token_unpriced_turns,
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
         token_cache_read, token_cache_write, token_cost_usd, token_unpriced_turns,
         last_turn_at, time_created, time_updated
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      checkpoint.token_cache_read,
      checkpoint.token_cache_write,
      checkpoint.token_cost_usd,
      checkpoint.token_unpriced_turns,
      checkpoint.last_turn_at,
      checkpoint.time_created,
      checkpoint.time_updated,
    );
  }

  /** Applies one event to the stored checkpoint of its session. */
  private applyEventToStoredCheckpoint(db: BetterSqliteDatabase, event: SessionEvent): void {
    const stored = this.readCheckpointRow(event.sessionId);
    const state = stored ? checkpointRowToState(stored) : emptyCheckpointState();
    applyEventToCheckpoint(state, event);
    this.writeCheckpointRow(db, checkpointStateToRow(event.sessionId, state));
  }

  private insertRow(db: BetterSqliteDatabase, event: SessionEvent): void {
    db.prepare(
      `INSERT INTO session_event (session_id, seq, emitted_at, kind, payload_json, prev_hash, hash)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      event.sessionId,
      event.seq,
      event.emittedAt,
      event.payload.kind,
      JSON.stringify(event.payload),
      event.prevHash,
      event.hash,
    );
  }

  private readTailRow(sessionId: string): JournalRow | null {
    const row = this.requireDb()
      .prepare(
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash
         FROM session_event WHERE session_id = ? ORDER BY seq DESC LIMIT 1`,
      )
      .get(sessionId) as JournalRow | undefined;
    return row ?? null;
  }

  private readRowAt(sessionId: string, seq: number): JournalRow | null {
    const row = this.requireDb()
      .prepare(
        `SELECT session_id, seq, emitted_at, kind, payload_json, prev_hash, hash
         FROM session_event WHERE session_id = ? AND seq = ?`,
      )
      .get(sessionId, seq) as JournalRow | undefined;
    return row ?? null;
  }

  private sessionExists(sessionId: string): boolean {
    const row = this.requireDb()
      .prepare('SELECT 1 FROM session_event WHERE session_id = ? LIMIT 1')
      .get(sessionId);
    return Boolean(row);
  }

  private rowMatchesItsHash(row: JournalRow): boolean {
    const event = this.rowToEvent(row);
    return sha256(hashableText(event)) === row.hash;
  }

  private verifyRow(row: JournalRow, expectedSeq: number, expectedPrevHash: string): string | null {
    if (row.seq !== expectedSeq) {
      return `Event at seq ${row.seq} breaks the sequence (expected ${expectedSeq}).`;
    }
    if (row.prev_hash !== expectedPrevHash) {
      return `Event at seq ${row.seq} breaks the hash chain.`;
    }
    if (!this.rowMatchesItsHash(row)) {
      return `Event at seq ${row.seq} fails hash verification.`;
    }
    const event = this.rowToEvent(row);
    if (event.payload.kind !== row.kind) {
      return `Event at seq ${row.seq} has a payload kind that does not match its index.`;
    }
    return null;
  }

  private rowToEvent(row: JournalRow): SessionEvent {
    return {
      contractVersion: SESSION_EVENT_CONTRACT_VERSION,
      seq: row.seq,
      sessionId: row.session_id,
      emittedAt: row.emitted_at,
      payload: JSON.parse(row.payload_json) as SessionEventPayload,
      prevHash: row.prev_hash,
      hash: row.hash,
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
