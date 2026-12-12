import { z } from 'zod';

export const SESSION_EVENT_LOG_VERSION = 1 as const;

export const SessionLogEventSchema = z.discriminatedUnion('kind', [
  z.object({
    version: z.literal(SESSION_EVENT_LOG_VERSION),
    seq: z.number().int().nonnegative(),
    timestamp: z.string().min(1),
    sessionId: z.string().min(1),
    kind: z.literal('turn.user'),
    messageId: z.string().min(1),
    content: z.string(),
  }),
  z.object({
    version: z.literal(SESSION_EVENT_LOG_VERSION),
    seq: z.number().int().nonnegative(),
    timestamp: z.string().min(1),
    sessionId: z.string().min(1),
    kind: z.literal('turn.assistant_delta'),
    messageId: z.string().min(1),
    delta: z.string(),
  }),
  z.object({
    version: z.literal(SESSION_EVENT_LOG_VERSION),
    seq: z.number().int().nonnegative(),
    timestamp: z.string().min(1),
    sessionId: z.string().min(1),
    kind: z.literal('turn.assistant_complete'),
    messageId: z.string().min(1),
    content: z.string(),
  }),
  z.object({
    version: z.literal(SESSION_EVENT_LOG_VERSION),
    seq: z.number().int().nonnegative(),
    timestamp: z.string().min(1),
    sessionId: z.string().min(1),
    kind: z.literal('tool.call'),
    messageId: z.string().min(1),
    callId: z.string().min(1),
    toolName: z.string().min(1),
    status: z.enum(['started', 'completed', 'failed']),
    summary: z.string().optional(),
  }),
]);

export type SessionLogEvent = z.infer<typeof SessionLogEventSchema>;

export interface DerivedToolCall {
  readonly callId: string;
  readonly toolName: string;
  readonly status: 'started' | 'completed' | 'failed';
  readonly summary?: string;
}

export interface DerivedSessionMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly timestamp: string;
  readonly finalized: boolean;
  readonly toolCalls: readonly DerivedToolCall[];
}

/**
 * Pure event-sourced projection folding an append-only session event stream
 * into an ordered, immutable list of conversation messages.
 */
export function deriveMessages(events: readonly SessionLogEvent[]): readonly DerivedSessionMessage[] {
  const orderedIds: string[] = [];
  const byId = new Map<
    string,
    {
      id: string;
      role: 'user' | 'assistant';
      content: string;
      timestamp: string;
      finalized: boolean;
      toolCalls: Map<string, DerivedToolCall>;
    }
  >();

  for (const event of events) {
    if (event.kind === 'turn.user') {
      if (!byId.has(event.messageId)) {
        orderedIds.push(event.messageId);
      }
      byId.set(event.messageId, {
        id: event.messageId,
        role: 'user',
        content: event.content,
        timestamp: event.timestamp,
        finalized: true,
        toolCalls: new Map(),
      });
      continue;
    }

    let entry = byId.get(event.messageId);
    if (!entry) {
      orderedIds.push(event.messageId);
      entry = {
        id: event.messageId,
        role: 'assistant',
        content: '',
        timestamp: event.timestamp,
        finalized: false,
        toolCalls: new Map(),
      };
      byId.set(event.messageId, entry);
    }

    if (event.kind === 'turn.assistant_delta') {
      entry.content += event.delta;
      entry.timestamp = event.timestamp;
    } else if (event.kind === 'turn.assistant_complete') {
      entry.content = event.content;
      entry.timestamp = event.timestamp;
      entry.finalized = true;
    } else if (event.kind === 'tool.call') {
      entry.toolCalls.set(event.callId, {
        callId: event.callId,
        toolName: event.toolName,
        status: event.status,
        summary: event.summary,
      });
    }
  }

  return orderedIds.map((id) => {
    const entry = byId.get(id)!;
    return Object.freeze({
      id: entry.id,
      role: entry.role,
      content: entry.content,
      timestamp: entry.timestamp,
      finalized: entry.finalized,
      toolCalls: Object.freeze(Array.from(entry.toolCalls.values())),
    });
  });
}
