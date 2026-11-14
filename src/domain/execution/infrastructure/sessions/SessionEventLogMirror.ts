/**
 * Session event log mirror.
 *
 * Mirrors the existing session persistence lifecycle into the session event
 * journal. The mirror is idempotent and reconcilable: it hydrates its
 * position from the journal itself (so a process restart never re-emits
 * events), and any event lost to a transient write failure is re-emitted on
 * the next lifecycle event or by an explicit `reconcile` call.
 *
 * A mirror failure never breaks session writes: it is recorded in the health
 * snapshot and retried later.
 */

import { logger } from '../../../../logger.js';
import {
  SessionEventJournal,
  type SessionEventPayload,
} from './SessionEventJournal.js';
import {
  SessionPersistenceService,
  type SessionLifecycleEvent,
  type SessionRecord,
} from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';

export type SessionEventLogHealth = {
  readonly status: 'ok' | 'degraded';
  readonly trackedSessions: number;
  readonly lastError: string | null;
  readonly lastFailureAt: string | null;
  /** Appends that failed earlier and later succeeded. */
  readonly recoveredAppends: number;
};

type MirrorSessionState = {
  /** Next message index expected in the journal. */
  nextTurnIndex: number;
  hasCreatedEvent: boolean;
  hasForkedEvent: boolean;
};

function normalizeMessageContent(content: unknown): string {
  if (typeof content === 'string') return content;
  return JSON.stringify(content) ?? '';
}

export class SessionEventLogMirror {
  private readonly sessionStates = new Map<string, MirrorSessionState>();
  private detachHook: (() => void) | null = null;
  private lastError: string | null = null;
  private lastFailureAt: string | null = null;
  private failedAppends = 0;
  private recoveredAppends = 0;

  constructor(private readonly journal: SessionEventJournal) {}

  public attach(): void {
    if (this.detachHook) return;
    this.detachHook = SessionPersistenceService.onLifecycle(this.handleLifecycle);
  }

  public detach(): void {
    this.detachHook?.();
    this.detachHook = null;
  }

  /** Operator-facing health of the mirroring path. */
  public getHealth(): SessionEventLogHealth {
    return {
      status: this.lastError ? 'degraded' : 'ok',
      trackedSessions: this.sessionStates.size,
      lastError: this.lastError,
      lastFailureAt: this.lastFailureAt,
      recoveredAppends: this.recoveredAppends,
    };
  }

  /**
   * Re-emits anything the journal is missing for this session. Returns how
   * many events were recovered.
   */
  public reconcile(session: SessionRecord): number {
    const before = this.journal.readState(session.id).messageCount;
    // The cached position may be ahead of the journal (an append failed
    // earlier), so reconciliation always re-hydrates from the journal truth.
    this.sessionStates.delete(session.id);
    this.recordSessionActivity(session);
    const after = this.journal.readState(session.id).messageCount;
    const recovered = Math.max(0, after - before);
    if (recovered > 0) {
      logger.warn(`Session event log mirror recovered ${recovered} missing event(s) for session '${session.id}'.`);
    }
    return recovered;
  }

  private handleLifecycle = (event: SessionLifecycleEvent, session: SessionRecord): void => {
    try {
      this.recordLifecycle(event, session);
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.lastFailureAt = new Date().toISOString();
      logger.error(`Session event log mirror failed to record '${event}' for session '${session.id}'`, error);
    }
  };

  private recordLifecycle(event: SessionLifecycleEvent, session: SessionRecord): void {
    switch (event) {
      case 'created':
      case 'updated':
        this.recordSessionActivity(session);
        break;
      case 'closed':
        this.append(session.id, { kind: 'session.closed' });
        this.sessionStates.delete(session.id);
        break;
      case 'archived':
        this.append(session.id, { kind: 'session.archived' });
        this.sessionStates.delete(session.id);
        break;
      case 'deleted':
        this.append(session.id, { kind: 'session.deleted' });
        this.sessionStates.delete(session.id);
        break;
    }
  }

  private recordSessionActivity(session: SessionRecord): void {
    const state = this.stateFor(session.id);

    if (!state.hasCreatedEvent) {
      this.append(session.id, {
        kind: 'session.created',
        title: session.title,
        directory: session.directory,
        model: session.model,
      });
      state.hasCreatedEvent = true;
    }

    this.diffMessages(session, state);

    if (session.parentId && !state.hasForkedEvent) {
      this.append(session.id, {
        kind: 'session.forked',
        parentSessionId: session.parentId,
        forkPointTurnIndex: (session.messages ?? []).length,
      });
      state.hasForkedEvent = true;
    }
  }

  private diffMessages(session: SessionRecord, state: MirrorSessionState): void {
    const messages = session.messages ?? [];

    for (let turnIndex = state.nextTurnIndex; turnIndex < messages.length; turnIndex += 1) {
      const message = messages[turnIndex];
      this.append(session.id, {
        kind: 'message.appended',
        turnIndex,
        role: message.role,
        content: normalizeMessageContent(message.content),
      });
      state.nextTurnIndex = turnIndex + 1;
    }

    if (messages.length < state.nextTurnIndex) {
      logger.warn(
        `Session '${session.id}' shrank from ${state.nextTurnIndex} to ${messages.length} messages; ` +
          'the event journal cannot express truncation and was not rewritten (append-only).',
      );
    }
  }

  /**
   * Hydrates the mirror position from the journal, so events already recorded
   * (by this or another process) are never emitted twice.
   */
  private stateFor(sessionId: string): MirrorSessionState {
    const cached = this.sessionStates.get(sessionId);
    if (cached) return cached;

    const journalState = this.journal.readState(sessionId);
    const hydrated: MirrorSessionState = {
      nextTurnIndex: journalState.highestTurnIndex + 1,
      hasCreatedEvent: journalState.hasCreatedEvent,
      hasForkedEvent: journalState.hasForkedEvent,
    };
    this.sessionStates.set(sessionId, hydrated);
    return hydrated;
  }

  private append(sessionId: string, payload: SessionEventPayload): void {
    try {
      this.journal.append(sessionId, payload);
    } catch (error) {
      this.failedAppends += 1;
      throw error;
    }
    if (this.failedAppends > 0) {
      this.recoveredAppends += this.failedAppends;
      this.failedAppends = 0;
      this.lastError = null;
      this.lastFailureAt = null;
    }
  }
}
