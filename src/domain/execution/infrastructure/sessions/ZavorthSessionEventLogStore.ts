/**
 * Event-log-backed implementation of the `ZavorthSessionStoreAdapter` port,
 * adopted by `ZavorthSessionForkEngine`. Sessions are reconstructed by
 * replaying the append-only log; writes become appends, so a write that would
 * truncate history is rejected instead of silently rewriting the log.
 */

import {
  SessionEventLogService,
  type SessionCreatedPayload,
  type SessionEvent,
  type SessionForkedPayload,
  type SessionMessageAppendedPayload,
} from './SessionEventLogService.js';
import type {
  ZavorthSessionRecord,
  ZavorthSessionStoreAdapter,
  ZavorthSessionTranscriptMessage,
} from './ZavorthSessionForkEngine.js';

const KNOWN_ENGINE_ROLES = new Set(['system', 'user', 'assistant', 'tool', 'orchestrator']);

/** Maps a mirrored role outside the engine's union onto its closest carrier. */
function engineRole(role: string): ZavorthSessionTranscriptMessage['role'] {
  return (KNOWN_ENGINE_ROLES.has(role) ? role : 'orchestrator') as ZavorthSessionTranscriptMessage['role'];
}

function emittedAtMs(emittedAt: string): number {
  const parsed = Date.parse(emittedAt);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function messageAppendedEvents(events: readonly SessionEvent[]): Array<SessionEvent & { payload: SessionMessageAppendedPayload }> {
  return events.filter(
    (event): event is SessionEvent & { payload: SessionMessageAppendedPayload } =>
      event.payload.kind === 'message.appended',
  );
}

function createdEventOf(events: readonly SessionEvent[]): SessionEvent & { payload: SessionCreatedPayload } | undefined {
  return events.find(
    (event): event is SessionEvent & { payload: SessionCreatedPayload } => event.payload.kind === 'session.created',
  );
}

function lastForkedEventOf(events: readonly SessionEvent[]): SessionEvent & { payload: SessionForkedPayload } | undefined {
  const forked = events.filter(
    (event): event is SessionEvent & { payload: SessionForkedPayload } => event.payload.kind === 'session.forked',
  );
  return forked[forked.length - 1];
}

function recordFromEvents(sessionId: string, events: readonly SessionEvent[]): ZavorthSessionRecord {
  const createdEvent = createdEventOf(events);
  const lastForked = lastForkedEventOf(events);

  const messages: ZavorthSessionTranscriptMessage[] = messageAppendedEvents(events).map((event) => ({
    id: `evt_${event.payload.turnIndex}`,
    role: engineRole(event.payload.role),
    text: event.payload.content,
    timestamp: emittedAtMs(event.emittedAt),
    metadata: { turnIndex: event.payload.turnIndex },
  }));

  return {
    id: sessionId,
    title: createdEvent?.payload.title ?? '',
    createdAt: createdEvent ? emittedAtMs(createdEvent.emittedAt) : 0,
    updatedAt: events.length > 0 ? emittedAtMs(events[events.length - 1].emittedAt) : 0,
    messages,
    lineage: lastForked
      ? {
          parentSessionId: lastForked.payload.parentSessionId,
          forkPointMessageId: null,
          // The log stores the exclusive retained-turn count; the engine
          // lineage stores the inclusive index of the last copied turn.
          forkPointTurnIndex: lastForked.payload.forkPointTurnIndex - 1,
          branchTitle: createdEvent?.payload.title ?? '',
          forkedAt: emittedAtMs(lastForked.emittedAt),
          originatingSurface: 'event-log',
        }
      : null,
    metadata: lastForked ? { isFork: true } : {},
  };
}

export class ZavorthSessionEventLogStore implements ZavorthSessionStoreAdapter {
  constructor(private readonly log: SessionEventLogService) {}

  public async getSession(sessionId: string): Promise<ZavorthSessionRecord | null> {
    const replay = this.log.replay(sessionId);
    if (replay.integrity === 'missing') return null;
    if (replay.integrity === 'broken') {
      throw new Error(`Event log for '${sessionId}' is corrupt: ${replay.error}`);
    }
    if (replay.events.length === 0) return null;
    return recordFromEvents(sessionId, replay.events);
  }

  public async saveSession(record: ZavorthSessionRecord): Promise<void> {
    const replay = this.log.replay(record.id);
    if (replay.integrity === 'broken') {
      throw new Error(`Event log for '${record.id}' is corrupt: ${replay.error}`);
    }

    const loggedTurns = messageAppendedEvents(replay.events).length;
    const messages = Array.isArray(record.messages) ? record.messages : [];
    if (messages.length < loggedTurns) {
      throw new Error(
        `saveSession for '${record.id}' would truncate the append-only event log ` +
          `(${loggedTurns} logged turns, ${messages.length} provided).`,
      );
    }

    const hasCreatedEvent = replay.events.some((event) => event.payload.kind === 'session.created');
    if (!hasCreatedEvent) {
      this.log.append(record.id, {
        kind: 'session.created',
        title: record.title ?? '',
        directory: '',
        model: '',
      });
    }

    for (let turnIndex = loggedTurns; turnIndex < messages.length; turnIndex += 1) {
      const message = messages[turnIndex];
      this.log.append(record.id, {
        kind: 'message.appended',
        turnIndex,
        role: message.role,
        content: message.text,
      });
    }

    const hasForkedEvent = replay.events.some((event) => event.payload.kind === 'session.forked');
    if (record.lineage && !hasForkedEvent) {
      this.log.append(record.id, {
        kind: 'session.forked',
        parentSessionId: record.lineage.parentSessionId,
        forkPointTurnIndex: record.lineage.forkPointTurnIndex + 1,
      });
    }
  }

  public async listBranches(parentSessionId: string): Promise<ZavorthSessionRecord[]> {
    const branches: ZavorthSessionRecord[] = [];
    for (const sessionId of this.log.listSessionIdsWithEvents()) {
      const replay = this.log.replay(sessionId);
      if (replay.integrity === 'broken') {
        throw new Error(`Event log for '${sessionId}' is corrupt: ${replay.error}`);
      }
      const lastForked = lastForkedEventOf(replay.events);
      if (lastForked && lastForked.payload.parentSessionId === parentSessionId) {
        branches.push(recordFromEvents(sessionId, replay.events));
      }
    }
    return branches;
  }
}
