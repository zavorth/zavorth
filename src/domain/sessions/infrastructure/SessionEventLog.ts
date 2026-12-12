import fs from 'node:fs';
import path from 'node:path';
import {
  SESSION_EVENT_LOG_VERSION,
  SessionLogEventSchema,
  deriveMessages,
  type DerivedSessionMessage,
  type SessionLogEvent,
} from '../domain/SessionEventLogProjection.js';

export type SessionAppendInput =
  | { readonly kind: 'turn.user'; readonly messageId: string; readonly content: string }
  | { readonly kind: 'turn.assistant_delta'; readonly messageId: string; readonly delta: string }
  | { readonly kind: 'turn.assistant_complete'; readonly messageId: string; readonly content: string }
  | {
      readonly kind: 'tool.call';
      readonly messageId: string;
      readonly callId: string;
      readonly toolName: string;
      readonly status: 'started' | 'completed' | 'failed';
      readonly summary?: string;
    };

/**
 * Append-only JSONL session event store with boundary Zod validation and
 * pure projection derivation (`deriveMessages`).
 */
export class SessionEventLog {
  readonly #baseDir: string;

  constructor(baseDir: string) {
    this.#baseDir = baseDir;
    fs.mkdirSync(this.#baseDir, { recursive: true });
  }

  private getSessionFilePath(sessionId: string): string {
    const safeId = sessionId.replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(this.#baseDir, `${safeId}.v${SESSION_EVENT_LOG_VERSION}.jsonl`);
  }

  public readEvents(sessionId: string): readonly SessionLogEvent[] {
    const filePath = this.getSessionFilePath(sessionId);
    if (!fs.existsSync(filePath)) {
      return [];
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const events: SessionLogEvent[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parsedJson = JSON.parse(trimmed) as unknown;
      const validated = SessionLogEventSchema.safeParse(parsedJson);
      if (validated.success) {
        events.push(validated.data);
      }
    }
    return events;
  }

  public append(sessionId: string, input: SessionAppendInput): SessionLogEvent {
    const existing = this.readEvents(sessionId);
    const nextSeq = existing.length;
    const base = {
      version: SESSION_EVENT_LOG_VERSION,
      seq: nextSeq,
      timestamp: new Date().toISOString(),
      sessionId,
    };
    const event = SessionLogEventSchema.parse({ ...base, ...input });
    const filePath = this.getSessionFilePath(sessionId);
    fs.appendFileSync(filePath, `${JSON.stringify(event)}\n`, 'utf8');
    return event;
  }

  public deriveConversationMessages(sessionId: string): readonly DerivedSessionMessage[] {
    return deriveMessages(this.readEvents(sessionId));
  }
}
