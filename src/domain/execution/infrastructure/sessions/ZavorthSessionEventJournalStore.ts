/**
 * Journal-backed implementation of the `ZavorthSessionStoreAdapter` port.
 *
 * The adapter is a shape translator: the event journal owns the history and
 * the lineage, the projection owns the record mapping, and this class only
 * speaks the fork engine's vocabulary.
 */

import {
  SessionEventJournal,
} from './SessionEventJournal.js';
import { SessionJournalProjection } from './SessionJournalProjection.js';
import type {
  ZavorthSessionLineage,
  ZavorthSessionRecord,
  ZavorthSessionStoreAdapter,
  ZavorthSessionTranscriptMessage,
} from './ZavorthSessionForkEngine.js';
import type { SessionRecord } from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';
import type { SessionForkPort } from '../../../../shared/infrastructure/storage/SessionForkRuntime.js';

const KNOWN_ENGINE_ROLES = new Set(['system', 'user', 'assistant', 'tool', 'orchestrator']);

/** Maps a mirrored role outside the engine's union onto its closest carrier. */
function engineRole(role: string): ZavorthSessionTranscriptMessage['role'] {
  return (KNOWN_ENGINE_ROLES.has(role) ? role : 'orchestrator') as ZavorthSessionTranscriptMessage['role'];
}

function toEpochMs(value: string | number | undefined, fallback: number): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? fallback : parsed;
  }
  return fallback;
}

/** Engine transcript message of the turn at `turnIndex`. */
function engineMessageId(turnIndex: number): string {
  return `evt_${turnIndex}`;
}

function toEngineRecord(record: SessionRecord): ZavorthSessionRecord {
  const messages = record.messages ?? [];
  const transcript: ZavorthSessionTranscriptMessage[] = messages.map((message, turnIndex) => ({
    id: message.id ?? engineMessageId(turnIndex),
    role: engineRole(message.role),
    text: message.content,
    timestamp: toEpochMs(message.timestamp, 0),
    metadata: { ...(message.metadata ?? {}), turnIndex },
  }));

  const parentId = record.parentId ?? null;
  return {
    id: record.id,
    title: record.title,
    createdAt: toEpochMs(record.timeCreated, 0),
    updatedAt: toEpochMs(record.timeUpdated, 0),
    messages: transcript,
    lineage: parentId
      ? {
          parentSessionId: parentId,
          forkPointMessageId: messages.length > 0 ? engineMessageId(messages.length - 1) : null,
          // The journal stores the exclusive retained-turn count; the engine
          // lineage stores the inclusive index of the last copied turn.
          forkPointTurnIndex: messages.length - 1,
          branchTitle: record.title,
          forkedAt: toEpochMs(record.timeCreated, 0),
          originatingSurface: 'event-journal',
        }
      : null,
    metadata: parentId ? { isFork: true } : {},
  };
}

function toSessionRecord(record: ZavorthSessionRecord): SessionRecord {
  const messages = record.messages ?? [];
  const parentId = record.lineage?.parentSessionId ?? null;
  return {
    id: record.id,
    parentId,
    title: record.title,
    directory: '',
    model: '',
    variant: '',
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 },
    todos: [],
    messagesCount: messages.length,
    messages: messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.text,
      timestamp: new Date(toEpochMs(message.timestamp, 0)).toISOString(),
      ...(message.metadata ? { metadata: { ...message.metadata } } : {}),
    })),
    timeCreated: new Date(toEpochMs(record.createdAt, 0)).toISOString(),
    timeUpdated: new Date(toEpochMs(record.updatedAt, 0)).toISOString(),
  };
}

export type ZavorthSessionEventJournalStoreOptions = {
  readonly journal: SessionEventJournal;
  readonly projection: SessionJournalProjection;
  readonly forkOwner: SessionForkPort;
};

export class ZavorthSessionEventJournalStore implements ZavorthSessionStoreAdapter {
  private readonly journal: SessionEventJournal;
  private readonly projection: SessionJournalProjection;
  private readonly forkOwner: SessionForkPort;

  constructor(options: ZavorthSessionEventJournalStoreOptions) {
    this.journal = options.journal;
    this.projection = options.projection;
    this.forkOwner = options.forkOwner;
  }

  public async getSession(sessionId: string): Promise<ZavorthSessionRecord | null> {
    const record = this.projection.resolveRecord(sessionId);
    return record ? toEngineRecord(record) : null;
  }

  public async saveSession(record: ZavorthSessionRecord): Promise<void> {
    const state = this.journal.readState(record.id);
    if ((record.messages?.length ?? 0) < state.messageCount) {
      throw new Error(
        `saveSession for '${record.id}' would truncate the append-only event journal ` +
          `(${state.messageCount} logged turns).`,
      );
    }

    // The engine carries the exact fork point; the journal stores it when the
    // projection derives the lineage from the record.
    this.projection.syncRecordToJournal(toSessionRecord(record), {
      ...(record.lineage ? { forkPointTurnIndex: record.lineage.forkPointTurnIndex + 1 } : {}),
    });
  }

  /**
   * Branches a session through the process-wide fork owner.
   *
   * The adapter only translates the owner's canonical outcome into the fork
   * engine's vocabulary; it never copies history or writes lineage itself.
   */
  public async forkByPrefix(
    sourceSessionId: string,
    retainedTurns: number,
    options: {
      newSessionId?: string;
      title?: string;
      surface?: string;
      metadata?: Record<string, unknown>;
    } = {},
  ): Promise<{
    ok: boolean;
    forkedSessionId: string | null;
    sourceSessionId: string;
    messagesCopied: number;
    lineage: ZavorthSessionLineage | null;
    error: string | null;
  }> {
    const outcome = this.forkOwner.forkFromTurn(sourceSessionId, retainedTurns, {
      ...(options.newSessionId ? { newSessionId: options.newSessionId } : {}),
      ...(options.title ? { title: options.title } : {}),
      ...(options.surface ? { surface: options.surface } : {}),
      ...(options.metadata ? { metadata: options.metadata } : {}),
    });
    if (!outcome.ok) {
      return {
        ok: false,
        forkedSessionId: null,
        sourceSessionId,
        messagesCopied: 0,
        lineage: null,
        error: outcome.error ?? 'The session fork owner refused the fork.',
      };
    }

    const forkedAt = Date.parse(outcome.forkedAt);
    if (!Number.isFinite(forkedAt)) {
      return {
        ok: false,
        forkedSessionId: null,
        sourceSessionId,
        messagesCopied: 0,
        lineage: null,
        error: `The session fork owner returned an invalid creation time for '${outcome.newSessionId}'.`,
      };
    }

    return {
      ok: true,
      forkedSessionId: outcome.newSessionId,
      sourceSessionId: outcome.parentSessionId,
      messagesCopied: outcome.retainedTurns,
      lineage: {
        parentSessionId: outcome.parentSessionId,
        forkPointMessageId: outcome.retainedTurns > 0
          ? engineMessageId(outcome.retainedTurns - 1)
          : null,
        forkPointTurnIndex: outcome.retainedTurns - 1,
        branchTitle: outcome.title,
        forkedAt,
        originatingSurface: outcome.surface,
      },
      error: null,
    };
  }

  public async listBranches(parentSessionId: string): Promise<ZavorthSessionRecord[]> {
    const branches: ZavorthSessionRecord[] = [];
    for (const sessionId of this.journal.listChildSessionIds(parentSessionId)) {
      const record = await this.getSession(sessionId);
      if (record) branches.push(record);
    }
    return branches;
  }
}
