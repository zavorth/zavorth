/**
 * Session fork service — the single owner of session branching.
 *
 * The journal decides where the branch is cut and records the lineage; the
 * session record is materialized as the branch's projection. Every surface
 * (CLI, ACP, desktop, dashboard) forks through this service, so a session has
 * one history and one lineage no matter which surface branched it.
 */

import * as crypto from 'node:crypto';
import { SessionEventJournal } from './SessionEventJournal.js';
import { SessionJournalProjection } from './SessionJournalProjection.js';
import { SessionPersistenceService, type SessionRecord } from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';
import type {
  SessionForkFailureReason,
  SessionForkOptions,
  SessionForkOutcome,
  SessionForkPort,
} from '../../../../shared/infrastructure/storage/SessionForkRuntime.js';

export class SessionForkService implements SessionForkPort {
  constructor(
    private readonly journal: SessionEventJournal,
    private readonly projection: SessionJournalProjection,
  ) {}

  public forkFromTurn(
    sourceSessionId: string,
    retainedTurns: number,
    options: SessionForkOptions = {},
  ): SessionForkOutcome {
    const parent = this.projection.resolveRecord(sourceSessionId);
    if (!parent) {
      return this.failure(
        sourceSessionId,
        `Session '${sourceSessionId}' not found.`,
        'not-found',
        options,
      );
    }

    const messages = parent.messages ?? [];
    if (!Number.isInteger(retainedTurns) || retainedTurns < 0 || retainedTurns > messages.length) {
      return this.failure(
        sourceSessionId,
        `Turn index ${retainedTurns} is out of bounds (session has ${messages.length} turns).`,
        'out-of-bounds',
        options,
      );
    }

    return this.fork(parent, retainedTurns, options);
  }

  public forkWholeSession(sourceSessionId: string, options: SessionForkOptions = {}): SessionForkOutcome {
    const parent = this.projection.resolveRecord(sourceSessionId);
    if (!parent) {
      return this.failure(
        sourceSessionId,
        `Session '${sourceSessionId}' not found.`,
        'not-found',
        options,
      );
    }

    const retainedTurns = (parent.messages ?? []).length;
    const title = options.title?.trim() || `Branch of ${parent.title || 'Session'}`;
    return this.fork(parent, retainedTurns, { ...options, title });
  }

  /** Branches that already exist under the given parent. */
  public listBranchSessionIds(parentSessionId: string): string[] {
    return this.journal.listChildSessionIds(parentSessionId);
  }

  private fork(
    parent: SessionRecord,
    retainedTurns: number,
    options: SessionForkOptions,
  ): SessionForkOutcome {
    // The journal must know the whole parent history before the cut is taken,
    // otherwise the branch would inherit a partial history.
    this.projection.syncRecordToJournal(parent);

    const newSessionId =
      options.newSessionId ?? `ses_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const title = options.title?.trim() || `${parent.title || 'Session'} (fork @ turn ${retainedTurns})`;
    const surface = options.surface?.trim() || 'generic';

    const fork = this.journal.forkByPrefix(parent.id, retainedTurns, { newSessionId, title });
    if (!fork.ok) {
      return this.failure(
        parent.id,
        fork.error ?? 'The session journal refused the fork.',
        'journal-refused',
        options,
      );
    }

    // The branch's history is the parent's prefix; the journal already holds
    // it. Reading the materialized state is enough to prove the branch
    // exists, so the fork never replays the whole history again.
    const branchState = this.journal.readState(newSessionId);
    if (!branchState.exists) {
      return this.failure(
        parent.id,
        `The forked session '${newSessionId}' is missing from the journal.`,
        'journal-refused',
        options,
      );
    }

    const forkedAt = branchState.timeUpdated;
    if (!forkedAt) {
      return this.failure(
        parent.id,
        `The forked session '${newSessionId}' has no canonical creation time.`,
        'journal-refused',
        options,
      );
    }

    try {
      SessionPersistenceService.saveSession(
        this.buildBranchRecord(parent, newSessionId, title, retainedTurns, forkedAt, options.metadata),
      );
    } catch (error: unknown) {
      return this.failure(
        parent.id,
        `The forked session '${newSessionId}' could not be materialized: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'journal-refused',
        options,
      );
    }

    return {
      ok: true,
      newSessionId,
      parentSessionId: parent.id,
      retainedTurns,
      title,
      forkedAt,
      surface,
    };
  }

  private buildBranchRecord(
    parent: SessionRecord,
    newSessionId: string,
    title: string,
    retainedTurns: number,
    forkedAt: string,
    metadata: Record<string, unknown> | undefined,
  ): SessionRecord {
    return {
      id: newSessionId,
      parentId: parent.id,
      title,
      directory: parent.directory,
      model: parent.model,
      variant: parent.variant,
      // The branch owns its own spend: the copied history keeps its cost
      // attributed to the parent session.
      cost: 0,
      costStatus: 'complete',
      unpricedTurns: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 },
      todos: (parent.todos ?? []).map((todo) => ({
        ...todo,
        id: `todo_${crypto.randomBytes(4).toString('hex')}`,
        sessionId: newSessionId,
      })),
      messagesCount: retainedTurns,
      messages: (parent.messages ?? [])
        .slice(0, retainedTurns)
        .map((message, index) => ({
          ...message,
          metadata: {
            ...(message.metadata ?? {}),
            forkSourceMessageId: message.id ?? `evt_${index}`,
          },
        })),
      ...(parent.metadata || metadata
        ? { metadata: { ...(parent.metadata ?? {}), ...(metadata ?? {}) } }
        : {}),
      timeCreated: forkedAt,
      timeUpdated: forkedAt,
    };
  }

  private failure(
    parentSessionId: string,
    error: string,
    reason: SessionForkFailureReason,
    options: SessionForkOptions,
  ): SessionForkOutcome {
    return {
      ok: false,
      newSessionId: '',
      parentSessionId,
      retainedTurns: 0,
      title: '',
      forkedAt: '',
      surface: options.surface?.trim() || 'generic',
      error,
      reason,
    };
  }
}
