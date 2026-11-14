/**
 * Append-only, hash-chained session event log.
 *
 * One JSONL file per session under `<sessions-root>/events/`. Events are added
 * and never rewritten; replay walks the file and verifies sequence continuity
 * and the sha256 hash chain, so tampering and truncation are detectable.
 *
 * This service is additive: it mirrors the existing session persistence
 * lifecycle through `SessionEventLogMirror` and never replaces the JSON or
 * SQLite stores.
 */

import * as fs from 'fs';
import * as path from 'path';
import { createHash, randomBytes } from 'node:crypto';
import { logger } from '../../../../logger.js';
import {
  SessionPersistenceService,
  type SessionLifecycleEvent,
  type SessionRecord,
} from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';

export const SESSION_EVENT_CONTRACT_VERSION = 'session.event/v1';

const GENESIS_PREV_HASH = 'genesis';
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const MAX_REPLAY_EVENTS_DEFAULT = 50_000;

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

type SessionEventEnvelopeBase = {
  contractVersion: typeof SESSION_EVENT_CONTRACT_VERSION;
  seq: number;
  sessionId: string;
  emittedAt: string;
  prevHash: string;
  hash: string;
};

/**
 * The event kind lives inside `payload`, so the envelope needs no
 * discriminator of its own — one source of truth, no casts at construction.
 */
export interface SessionEvent extends SessionEventEnvelopeBase {
  payload: SessionEventPayload;
}

export type SessionEventLogReplay = {
  readonly events: readonly SessionEvent[];
  readonly integrity: 'ok' | 'broken' | 'missing';
  readonly truncated: boolean;
  readonly error?: string;
};

export type SessionForkByPrefixResult = {
  readonly ok: boolean;
  readonly newSessionId: string;
  readonly copiedEvents: number;
  readonly error?: string;
};

type ChainState = { seq: number; hash: string };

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

function normalizeMessageContent(content: unknown): string {
  if (typeof content === 'string') return content;
  return JSON.stringify(content) ?? '';
}

export class SessionEventLogService {
  private readonly eventsDir: string;
  private readonly maxReplayEvents: number;
  private readonly chainState = new Map<string, ChainState>();
  private readonly brokenChains = new Set<string>();

  constructor(options: { eventsDir?: string; maxReplayEvents?: number } = {}) {
    this.eventsDir = options.eventsDir ?? path.join(SessionPersistenceService.getStorageDir(), 'events');
    this.maxReplayEvents = Math.max(1, options.maxReplayEvents ?? MAX_REPLAY_EVENTS_DEFAULT);
  }

  /** Appends one event to a session log, extending the hash chain. */
  public append(sessionId: string, payload: SessionEventPayload): SessionEvent {
    this.assertValidSessionId(sessionId);
    if (this.brokenChains.has(sessionId)) {
      throw new Error(`Session event log for '${sessionId}' has a broken hash chain; refusing to append.`);
    }
    this.ensureChainState(sessionId);

    const previous = this.chainState.get(sessionId) ?? { seq: 0, hash: GENESIS_PREV_HASH };
    const envelope: SessionEvent = {
      contractVersion: SESSION_EVENT_CONTRACT_VERSION,
      seq: previous.seq + 1,
      sessionId,
      emittedAt: new Date().toISOString(),
      payload,
      prevHash: previous.hash,
      hash: '',
    };
    envelope.hash = sha256(this.hashableText(envelope));
    envelope.hash = sha256(this.hashableText(envelope));

    fs.mkdirSync(this.eventsDir, { recursive: true });
    fs.appendFileSync(this.eventFile(sessionId), `${JSON.stringify(envelope)}\n`, 'utf-8');
    this.chainState.set(sessionId, { seq: envelope.seq, hash: envelope.hash });
    return envelope;
  }

  /**
   * Replays a session log verifying the hash chain. Stops at the first broken
   * line and reports it; missing files replay as empty.
   */
  public replay(sessionId: string, options: { maxEvents?: number } = {}): SessionEventLogReplay {
    this.assertValidSessionId(sessionId);
    return this.replayInternal(sessionId, Math.max(1, options.maxEvents ?? this.maxReplayEvents), true);
  }

  /**
   * Creates a new session log holding the source history up to (and excluding)
   * the fork turn, plus a `session.forked` event referencing the parent.
   * The source log is never modified.
   */
  public forkByPrefix(
    sourceSessionId: string,
    forkPointTurnIndex: number,
    options: { newSessionId?: string } = {},
  ): SessionForkByPrefixResult {
    const replay = this.replayInternal(sourceSessionId, Number.MAX_SAFE_INTEGER, false);
    if (replay.integrity === 'missing') {
      return this.forkFailure(sourceSessionId, '', `No event log exists for session '${sourceSessionId}'.`);
    }
    if (replay.integrity === 'broken') {
      return this.forkFailure(sourceSessionId, '', `Source event log is corrupt: ${replay.error}`);
    }

    const createdEvent = replay.events.find((event) => event.payload.kind === 'session.created');
    if (!createdEvent) {
      return this.forkFailure(
        sourceSessionId,
        '',
        `Event log for '${sourceSessionId}' has no 'session.created' event; cannot fork.`,
      );
    }

    const highestTurnIndex = replay.events.reduce(
      (highest, event) => (event.payload.kind === 'message.appended' ? Math.max(highest, event.payload.turnIndex) : highest),
      -1,
    );
    if (!Number.isInteger(forkPointTurnIndex) || forkPointTurnIndex < 0 || forkPointTurnIndex > highestTurnIndex + 1) {
      return this.forkFailure(
        sourceSessionId,
        '',
        `Fork turn index ${forkPointTurnIndex} is out of bounds (log holds turns 0..${highestTurnIndex + 1}).`,
      );
    }

    const newSessionId = options.newSessionId ?? `ses_${randomBytes(6).toString('hex')}`;
    this.assertValidSessionId(newSessionId);
    if (fs.existsSync(this.eventFile(newSessionId))) {
      return this.forkFailure(sourceSessionId, newSessionId, `Event log for '${newSessionId}' already exists.`);
    }

    const copiedPayloads: SessionEventPayload[] = replay.events
      .filter((event) => this.isCopyableForFork(event, forkPointTurnIndex))
      .map((event) => event.payload);

    try {
      for (const payload of copiedPayloads) {
        this.append(newSessionId, payload);
      }
      this.append(newSessionId, {
        kind: 'session.forked',
        parentSessionId: sourceSessionId,
        forkPointTurnIndex,
      });
    } catch (error) {
      this.removePartialForkLog(newSessionId);
      throw error instanceof Error ? error : new Error(String(error));
    }

    return { ok: true, newSessionId, copiedEvents: copiedPayloads.length };
  }

  /** Lists session ids that own an event log file. */
  public listSessionIdsWithEvents(): string[] {
    if (!fs.existsSync(this.eventsDir)) return [];
    return fs
      .readdirSync(this.eventsDir)
      .filter((name) => name.endsWith('.jsonl'))
      .map((name) => name.slice(0, -'.jsonl'.length));
  }

  /** Whether a previous replay marked this session's chain as broken. */
  public isChainBroken(sessionId: string): boolean {
    return this.brokenChains.has(sessionId);
  }

  private replayInternal(sessionId: string, maxEvents: number, markState: boolean): SessionEventLogReplay {
    const file = this.eventFile(sessionId);
    if (!fs.existsSync(file)) {
      return { events: [], integrity: 'missing', truncated: false };
    }

    const events: SessionEvent[] = [];
    const lines = fs.readFileSync(file, 'utf-8').split('\n');
    let truncated = false;

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex].trim();
      if (line === '') continue;

      const failure = this.verifiedEvent(line, lineIndex, events);
      if (failure) {
        if (markState) this.brokenChains.add(sessionId);
        return { events, integrity: 'broken', truncated: false, error: failure };
      }
      if (events.length >= maxEvents) {
        truncated = lines.slice(lineIndex + 1).some((later) => later.trim() !== '');
        break;
      }
    }

    if (markState && !truncated) {
      this.brokenChains.delete(sessionId);
      const last = events[events.length - 1];
      this.chainState.set(sessionId, last ? { seq: last.seq, hash: last.hash } : { seq: 0, hash: GENESIS_PREV_HASH });
    }

    return { events, integrity: 'ok', truncated };
  }

  private verifiedEvent(line: string, lineIndex: number, events: SessionEvent[]): string | null {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return `Line ${lineIndex + 1} is not valid JSON.`;
    }

    const event = parsed as SessionEvent;
    if (event?.contractVersion !== SESSION_EVENT_CONTRACT_VERSION) {
      return `Line ${lineIndex + 1} has an unsupported contract version.`;
    }

    const expectedSeq = events.length + 1;
    if (event.seq !== expectedSeq) {
      return `Line ${lineIndex + 1} has seq ${event.seq}, expected ${expectedSeq}.`;
    }
    if (event.prevHash !== (events[events.length - 1]?.hash ?? GENESIS_PREV_HASH)) {
      return `Line ${lineIndex + 1} breaks the hash chain at seq ${event.seq}.`;
    }
    if (event.hash !== sha256(this.hashableText(event))) {
      return `Line ${lineIndex + 1} fails hash verification at seq ${event.seq}.`;
    }

    events.push(event);
    return null;
  }

  private hashableText(event: Omit<SessionEvent, 'hash'>): string {
    return canonicalJson({
      contractVersion: event.contractVersion,
      seq: event.seq,
      sessionId: event.sessionId,
      emittedAt: event.emittedAt,
      payload: event.payload,
      prevHash: event.prevHash,
    });
  }

  private isCopyableForFork(event: SessionEvent, forkPointTurnIndex: number): boolean {
    if (event.payload.kind === 'session.created') return true;
    if (event.payload.kind === 'message.appended') return event.payload.turnIndex < forkPointTurnIndex;
    return false;
  }

  private ensureChainState(sessionId: string): void {
    if (this.chainState.has(sessionId)) return;
    this.replayInternal(sessionId, Number.MAX_SAFE_INTEGER, true);
  }

  private removePartialForkLog(newSessionId: string): void {
    try {
      fs.rmSync(this.eventFile(newSessionId), { force: true });
    } catch (error) {
      logger.error(`Failed to remove partial fork event log '${newSessionId}'`, error);
    }
  }

  private forkFailure(sourceSessionId: string, newSessionId: string, error: string): SessionForkByPrefixResult {
    return { ok: false, newSessionId, copiedEvents: 0, error };
  }

  private eventFile(sessionId: string): string {
    return path.join(this.eventsDir, `${sessionId}.jsonl`);
  }

  private assertValidSessionId(sessionId: string): void {
    if (!sessionId || !SESSION_ID_PATTERN.test(sessionId)) {
      throw new Error(`Invalid session id '${sessionId}' for the event log (expected [A-Za-z0-9_-]+).`);
    }
  }
}

/**
 * Mirrors the existing session persistence lifecycle into the event log.
 * A mirror failure is logged with context and never breaks session writes.
 */
export class SessionEventLogMirror {
  private readonly shadowMessageCounts = new Map<string, number>();
  private detachHook: (() => void) | null = null;

  constructor(private readonly log: SessionEventLogService) {}

  public attach(): void {
    if (this.detachHook) return;
    this.detachHook = SessionPersistenceService.onLifecycle(this.handleLifecycle);
  }

  public detach(): void {
    this.detachHook?.();
    this.detachHook = null;
  }

  private handleLifecycle = (event: SessionLifecycleEvent, session: SessionRecord): void => {
    try {
      this.recordLifecycle(event, session);
    } catch (error) {
      logger.error(`Session event log mirror failed to record '${event}' for session '${session.id}'`, error);
    }
  };

  private recordLifecycle(event: SessionLifecycleEvent, session: SessionRecord): void {
    switch (event) {
      case 'created':
      case 'updated':
        this.recordSessionActivity(event, session);
        break;
      case 'closed':
        this.log.append(session.id, { kind: 'session.closed' });
        this.shadowMessageCounts.delete(session.id);
        break;
      case 'archived':
        this.log.append(session.id, { kind: 'session.archived' });
        this.shadowMessageCounts.delete(session.id);
        break;
      case 'deleted':
        this.log.append(session.id, { kind: 'session.deleted' });
        this.shadowMessageCounts.delete(session.id);
        break;
    }
  }

  private recordSessionActivity(event: SessionLifecycleEvent, session: SessionRecord): void {
    const unseenBefore = !this.shadowMessageCounts.has(session.id);
    if (unseenBefore) {
      this.log.append(session.id, {
        kind: 'session.created',
        title: session.title,
        directory: session.directory,
        model: session.model,
      });
    }
    this.diffMessages(session);
    if (unseenBefore && session.parentId) {
      this.log.append(session.id, {
        kind: 'session.forked',
        parentSessionId: session.parentId,
        forkPointTurnIndex: (session.messages ?? []).length,
      });
    }
  }

  private diffMessages(session: SessionRecord): void {
    const messages = session.messages ?? [];
    const previousCount = this.shadowMessageCounts.get(session.id) ?? 0;

    // The shadow count advances per emitted event, so a failed append resumes
    // at the right position instead of duplicating already-logged messages.
    for (let turnIndex = previousCount; turnIndex < messages.length; turnIndex += 1) {
      const message = messages[turnIndex];
      this.log.append(session.id, {
        kind: 'message.appended',
        turnIndex,
        role: message.role,
        content: normalizeMessageContent(message.content),
      });
      this.shadowMessageCounts.set(session.id, turnIndex + 1);
    }

    if (messages.length < previousCount) {
      logger.warn(
        `Session '${session.id}' shrank from ${previousCount} to ${messages.length} messages; ` +
          'the event log cannot express truncation in session.event/v1 and was not rewritten (append-only).',
      );
    }
  }
}
