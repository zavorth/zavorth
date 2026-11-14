/**
 * Session event log mirror.
 *
 * Mirrors the session persistence lifecycle into the session event journal.
 * The mirror is idempotent and reconcilable: it hydrates its position from
 * the journal itself (so a process restart never re-emits events), and any
 * event lost to a transient write failure is re-emitted on the next lifecycle
 * event or by an explicit `reconcile` call.
 *
 * A mirror failure never breaks session writes: it is recorded in the health
 * snapshot and retried later.
 */

import { logger } from '../../../../logger.js';
import {
  SessionEventJournal,
  getSharedSessionEventJournal,
  type SessionEventPayload,
} from './SessionEventJournal.js';
import { SessionJournalProjection, type SessionSyncResult } from './SessionJournalProjection.js';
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

let sharedMirror: SessionEventLogMirror | null = null;

/**
 * The mirror of this process.
 *
 * The session lifecycle is mirrored once per process: a second mirror would
 * duplicate every event, so the composition root and the diagnostics share
 * this instance.
 */
export function getSharedSessionEventLogMirror(): SessionEventLogMirror {
  if (!sharedMirror) {
    const journal = getSharedSessionEventJournal();
    sharedMirror = new SessionEventLogMirror(journal, new SessionJournalProjection(journal));
    sharedMirror.attach();
  }
  return sharedMirror;
}

/** Detaches and releases the process-wide mirror (tests and shutdown). */
export function resetSharedSessionEventLogMirror(): void {
  sharedMirror?.detach();
  sharedMirror = null;
}

export class SessionEventLogMirror {
  private readonly trackedSessions = new Set<string>();
  private detachHook: (() => void) | null = null;
  private lastError: string | null = null;
  private lastFailureAt: string | null = null;
  private failedOperations = 0;
  private recoveredAppends = 0;

  constructor(
    private readonly journal: SessionEventJournal,
    private readonly projection: SessionJournalProjection,
  ) {}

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
      trackedSessions: this.trackedSessions.size,
      lastError: this.lastError,
      lastFailureAt: this.lastFailureAt,
      recoveredAppends: this.recoveredAppends,
    };
  }

  /**
   * Re-emits anything the journal is missing for this session. Returns how
   * many events were recovered.
   *
   * The materialized checkpoint is rebuilt from the event log first: a repair
   * must look at the events themselves, not at a cached summary of them.
   */
  public reconcile(session: SessionRecord): number {
    this.journal.rebuildCheckpoint(session.id);
    const before = this.journal.readState(session.id).messageCount;
    const synced = this.sync(session);
    const after = this.journal.readState(session.id).messageCount;
    const recovered = Math.max(0, after - before);
    if (recovered > 0) {
      logger.warn(`Session event log mirror recovered ${recovered} missing event(s) for session '${session.id}'.`);
    }
    if (synced.truncated) {
      logger.warn(
        `Session '${session.id}' shrank to ${session.messages?.length ?? 0} messages; ` +
          'the append-only event journal cannot express truncation and was not rewritten.',
      );
    }
    return recovered;
  }

  private handleLifecycle = (event: SessionLifecycleEvent, session: SessionRecord): void => {
    try {
      this.recordLifecycle(event, session);
      this.markRecovered();
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.lastFailureAt = new Date().toISOString();
      logger.error(`Session event log mirror failed to record '${event}' for session '${session.id}'`, error);
    }
  };

  private recordLifecycle(event: SessionLifecycleEvent, session: SessionRecord): void {
    this.trackedSessions.add(session.id);
    switch (event) {
      case 'created':
      case 'updated':
        this.mirrorActivity(session);
        break;
      case 'closed':
        this.appendTerminal(session.id, 'session.closed');
        break;
      case 'archived':
        this.appendTerminal(session.id, 'session.archived');
        break;
      case 'deleted':
        this.appendTerminal(session.id, 'session.deleted');
        break;
    }
  }

  private mirrorActivity(session: SessionRecord): void {
    const synced = this.sync(session);
    if (synced.truncated) {
      logger.warn(
        `Session '${session.id}' shrank to ${session.messages?.length ?? 0} messages; ` +
          'the append-only event journal cannot express truncation and was not rewritten.',
      );
    }
  }

  /** Brings the record into the journal, counting a failed attempt. */
  private sync(session: SessionRecord): SessionSyncResult {
    try {
      return this.projection.syncRecordToJournal(session);
    } catch (error) {
      this.failedOperations += 1;
      throw error;
    }
  }

  /** A successful operation after a failure closes the degraded window. */
  private markRecovered(): void {
    if (this.failedOperations === 0) return;
    this.recoveredAppends += this.failedOperations;
    this.failedOperations = 0;
    this.lastError = null;
    this.lastFailureAt = null;
  }

  /**
   * Terminal lifecycle events are recorded once: the session store may emit
   * the same event twice (for example on deletion), and a restarted process
   * must not append a second copy either.
   */
  private appendTerminal(
    sessionId: string,
    kind: 'session.closed' | 'session.archived' | 'session.deleted',
  ): void {
    const state = this.journal.readState(sessionId);
    if (state.lastEventKind === kind) return;
    this.append(sessionId, { kind });
  }

  private append(sessionId: string, payload: SessionEventPayload): void {
    try {
      this.journal.append(sessionId, payload);
    } catch (error) {
      this.failedOperations += 1;
      throw error;
    }
  }
}
