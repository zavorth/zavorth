/**
 * Session journal projection.
 *
 * The event journal is the durable history of a session; the session record is
 * its projection. This class is the single place that maps one onto the other:
 * the mirror, the journal-backed store and the fork service all go through it,
 * so "which events describe this record" is decided in exactly one place.
 */

import {
  SessionEventJournal,
  type SessionEvent,
} from './SessionEventJournal.js';
import {
  SessionPersistenceService,
  type SessionCostStatus,
  type SessionRecord,
  type SessionTokensUsage,
} from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';

/** What the journal knows about a session, without the record store. */
export type SessionProjection = {
  readonly sessionId: string;
  readonly title: string;
  readonly directory: string;
  readonly model: string;
  readonly messages: NonNullable<SessionRecord['messages']>;
  readonly parentId: string | null;
  /** Retained turns of the branch (exclusive bound), null for a root session. */
  readonly forkPointTurnIndex: number | null;
  readonly tokens: SessionTokensUsage;
  readonly cost: number;
  readonly unpricedTurns: number;
  readonly costStatus: SessionCostStatus;
  readonly timeCreated: string;
  readonly timeUpdated: string;
};

/** Outcome of bringing a record into the journal. */
export type SessionSyncResult = {
  readonly appendedCreation: boolean;
  readonly appendedMessages: number;
  readonly appendedLineage: boolean;
  /** The record is shorter than the journal: the append-only history wins. */
  readonly truncated: boolean;
};

/** Materialized token spend of one session. */
export type SessionUsageProjection = {
  readonly sessionId: string;
  readonly turns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly costUsd: number;
  readonly unpricedTurns: number;
  readonly costStatus: SessionCostStatus;
  readonly pendingTurns: number;
};

/** Projection seam consumed by the session token meter. */
export interface SessionUsageProjectionPort {
  projectUsageToRecord(sessionId: string): boolean;
}

export type SessionSyncOptions = {
  /**
   * Retained turns of the branch (exclusive bound). Defaults to the record's
   * message count, which is what a branch copied whole carries.
   */
  readonly forkPointTurnIndex?: number;
};

const EMPTY_SYNC_RESULT: SessionSyncResult = {
  appendedCreation: false,
  appendedMessages: 0,
  appendedLineage: false,
  truncated: false,
};

function normalizeMessageContent(content: unknown): string {
  if (typeof content === 'string') return content;
  return JSON.stringify(content) ?? '';
}

export class SessionJournalProjection implements SessionUsageProjectionPort {
  constructor(private readonly journal: SessionEventJournal) {}

  /**
   * Records the session creation and every message the journal is missing.
   * Idempotent by construction: it reads the journal state first and appends
   * only the difference, so mirroring the same record twice is a no-op.
   */
  public syncRecordToJournal(record: SessionRecord, options: SessionSyncOptions = {}): SessionSyncResult {
    const state = this.journal.readState(record.id);
    const messages = record.messages ?? [];

    if (messages.length < state.messageCount) {
      return { ...EMPTY_SYNC_RESULT, truncated: true };
    }

    let appendedCreation = false;
    if (!state.hasCreatedEvent) {
      this.journal.append(record.id, {
        kind: 'session.created',
        title: record.title || 'Untitled',
        directory: record.directory ?? '',
        model: record.model ?? '',
      });
      appendedCreation = true;
    }

    let appendedMessages = 0;
    for (let turnIndex = state.highestTurnIndex + 1; turnIndex < messages.length; turnIndex += 1) {
      const message = messages[turnIndex];
      this.journal.append(record.id, {
        kind: 'message.appended',
        turnIndex,
        role: message.role,
        content: normalizeMessageContent(message.content),
      });
      appendedMessages += 1;
    }

    let appendedLineage = false;
    if (record.parentId && !state.hasForkedEvent) {
      this.journal.append(record.id, {
        kind: 'session.forked',
        parentSessionId: record.parentId,
        forkPointTurnIndex: options.forkPointTurnIndex ?? messages.length,
      });
      appendedLineage = true;
    }

    return { appendedCreation, appendedMessages, appendedLineage, truncated: false };
  }

  /** Materializes the session from the journal alone. */
  public projectSession(sessionId: string): SessionProjection | null {
    const events: SessionEvent[] = [];
    let sinceSeq = 0;
    for (;;) {
      const replay = this.journal.replay(sessionId, { sinceSeq, maxEvents: 5_000 });
      if (replay.integrity === 'missing') return null;
      if (replay.integrity === 'broken') {
        throw new Error(`Event journal for '${sessionId}' is corrupt: ${replay.error}`);
      }
      events.push(...replay.events);
      if (!replay.truncated) break;
      sinceSeq = replay.nextSeq;
    }

    const projection = this.projectEvents(sessionId, events);
    if (!projection) return null;
    const usage = this.projectUsage(sessionId);
    return {
      ...projection,
      tokens: {
        input: usage.inputTokens,
        output: usage.outputTokens,
        reasoning: usage.reasoningTokens,
        cache_read: usage.cacheReadTokens,
        cache_write: usage.cacheWriteTokens,
      },
      cost: usage.costUsd,
      unpricedTurns: usage.unpricedTurns,
      costStatus: usage.costStatus,
    };
  }

  /**
   * Resolves the session record: the stored record when it exists (it carries
   * the rich fields), otherwise the journal projection.
   */
  public resolveRecord(sessionId: string): SessionRecord | null {
    const stored = SessionPersistenceService.getSession(sessionId);
    if (stored) return stored;
    const projection = this.projectSession(sessionId);
    return projection ? this.toSessionRecord(projection) : null;
  }

  /** Builds a session record from a journal projection. */
  public toSessionRecord(projection: SessionProjection, base?: Partial<SessionRecord>): SessionRecord {
    return {
      id: projection.sessionId,
      parentId: projection.parentId,
      title: projection.title,
      directory: projection.directory,
      model: projection.model,
      variant: base?.variant ?? '',
      cost: projection.cost,
      costStatus: projection.costStatus,
      unpricedTurns: projection.unpricedTurns,
      tokens: { ...projection.tokens },
      todos: base?.todos ?? [],
      messagesCount: projection.messages.length,
      messages: projection.messages.map((message) => ({ ...message })),
      timeCreated: projection.timeCreated,
      timeUpdated: projection.timeUpdated,
    };
  }

  /** Materialized token spend, read from the journal checkpoint. */
  public projectUsage(sessionId: string): SessionUsageProjection {
    const totals = this.journal.readState(sessionId).tokenTotals;
    return {
      sessionId,
      turns: totals.turns,
      inputTokens: totals.inputTokens,
      outputTokens: totals.outputTokens,
      reasoningTokens: totals.reasoningTokens,
      cacheReadTokens: totals.cacheReadTokens,
      cacheWriteTokens: totals.cacheWriteTokens,
      costUsd: totals.costUsd,
      unpricedTurns: totals.unpricedTurns,
      costStatus: totals.unpricedTurns > 0 ? 'partial' : 'complete',
      pendingTurns: totals.pendingTurns,
    };
  }

  /** Projects the journal spend onto the stored session record. */
  public projectUsageToRecord(sessionId: string): boolean {
    const usage = this.projectUsage(sessionId);
    if (!SessionPersistenceService.getSession(sessionId)) return false;
    const updated = SessionPersistenceService.updateSession(sessionId, {
      cost: usage.costUsd,
      costStatus: usage.costStatus,
      unpricedTurns: usage.unpricedTurns,
      tokens: {
        input: usage.inputTokens,
        output: usage.outputTokens,
        reasoning: usage.reasoningTokens,
        cache_read: usage.cacheReadTokens,
        cache_write: usage.cacheWriteTokens,
      },
    });
    return updated !== null;
  }

  private projectEvents(sessionId: string, events: readonly SessionEvent[]): SessionProjection | null {
    if (events.length === 0) return null;

    let title = '';
    let directory = '';
    let model = '';
    let parentId: string | null = null;
    let forkPointTurnIndex: number | null = null;
    const messages: NonNullable<SessionRecord['messages']> = [];
    const tokens: SessionTokensUsage = {
      input: 0,
      output: 0,
      reasoning: 0,
      cache_read: 0,
      cache_write: 0,
    };
    let cost = 0;
    let unpricedTurns = 0;

    for (const event of events) {
      const payload = event.payload;
      switch (payload.kind) {
        case 'session.created':
          title = payload.title;
          directory = payload.directory;
          model = payload.model;
          break;
        case 'message.appended':
          messages.push({
            role: payload.role,
            content: payload.content,
            timestamp: event.emittedAt,
          });
          break;
        case 'session.forked':
          parentId = payload.parentSessionId;
          forkPointTurnIndex = payload.forkPointTurnIndex;
          break;
        case 'tokens.recorded':
          tokens.input += payload.inputTokens;
          tokens.output += payload.outputTokens;
          tokens.reasoning += payload.reasoningTokens ?? 0;
          tokens.cache_read += payload.cacheReadTokens ?? 0;
          tokens.cache_write += payload.cacheWriteTokens ?? 0;
          cost += payload.costUsd ?? 0;
          if (payload.costUsd === undefined || payload.costUsd === null) unpricedTurns += 1;
          break;
        default:
          // Lifecycle and audit events do not shape the session record.
          break;
      }
    }

    return {
      sessionId,
      title,
      directory,
      model,
      messages,
      parentId,
      forkPointTurnIndex,
      tokens,
      cost,
      unpricedTurns,
      costStatus: unpricedTurns > 0 ? 'partial' : 'complete',
      timeCreated: events[0].emittedAt,
      timeUpdated: events[events.length - 1].emittedAt,
    };
  }
}
