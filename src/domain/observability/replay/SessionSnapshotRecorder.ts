import { redactSecrets } from '../../security/domain/services/SecretSanitizer.js';
import type {
  ChatMessage,
  ISessionSnapshotRecorder,
  LlmResponse,
  ProviderChatOptions,
  SanitizedSessionSnapshot,
  SessionSnapshotTurn,
  ToolCall,
  ToolDefinition,
} from '../../shared/ports/executionPorts.js';

const SENSITIVE_KEY_NAMES = new Set([
  'apikey',
  'api_key',
  'token',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'secret',
  'clientsecret',
  'client_secret',
  'password',
  'passwd',
  'authorization',
  'cookie',
  'set-cookie',
  'privatekey',
  'private_key',
  'credential',
  'credentials',
  'bearer',
  'x-api-key',
]);

const REDACTED_FIELD_VALUE = '[redacted-field]';

export interface SessionSnapshotRecorderOptions {
  sessionId: string;
  now?: () => Date;
  metadata?: Record<string, unknown>;
}

interface SanitizeCounter {
  redactions: number;
}

function isSensitiveFieldKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  if (SENSITIVE_KEY_NAMES.has(normalized)) {
    return true;
  }
  return (
    normalized.endsWith('_api_key') ||
    normalized.endsWith('apikey') ||
    normalized.endsWith('_secret') ||
    normalized.endsWith('_token')
  );
}

function sanitizeString(value: string, counter: SanitizeCounter): string {
  const scrubbed = redactSecrets(value);
  if (scrubbed !== value) {
    counter.redactions += 1;
  }
  return scrubbed;
}

function sanitizeUnknown(
  value: unknown,
  counter: SanitizeCounter,
  seen: WeakSet<object>,
): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return sanitizeString(value, counter);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'function' || typeof value === 'symbol') {
    return undefined;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      return '[circular-array]';
    }
    seen.add(value);
    return value.map((item) => sanitizeUnknown(item, counter, seen));
  }
  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[circular-object]';
    }
    seen.add(value);
    const out: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'signal') {
        continue;
      }
      if (isSensitiveFieldKey(key) && entryValue !== undefined && entryValue !== null) {
        out[key] = REDACTED_FIELD_VALUE;
        counter.redactions += 1;
        continue;
      }
      const sanitizedEntry = sanitizeUnknown(entryValue, counter, seen);
      if (sanitizedEntry !== undefined) {
        out[key] = sanitizedEntry;
      }
    }
    return out;
  }
  return String(value);
}

function sanitizeRecord(
  record: Record<string, unknown> | undefined,
  counter: SanitizeCounter,
): Record<string, unknown> | undefined {
  if (!record) return undefined;
  return sanitizeUnknown(record, counter, new WeakSet<object>()) as Record<string, unknown>;
}

function sanitizeMessage(message: ChatMessage, counter: SanitizeCounter): ChatMessage {
  const base = sanitizeUnknown(message, counter, new WeakSet<object>()) as ChatMessage;
  return {
    ...base,
    content: sanitizeString(message.content ?? '', counter),
  };
}

function sanitizeToolCalls(toolCalls: ToolCall[], counter: SanitizeCounter): ToolCall[] {
  return toolCalls.map((call) => ({
    id: call.id,
    name: call.name,
    arguments: (sanitizeRecord(call.arguments, counter) ?? {}) as Record<string, unknown>,
  }));
}

function sanitizeOptions(
  options: ProviderChatOptions | undefined,
  counter: SanitizeCounter,
): ProviderChatOptions | undefined {
  if (!options) return undefined;
  return sanitizeUnknown(options, counter, new WeakSet<object>()) as ProviderChatOptions;
}

function sanitizeTools(
  tools: ToolDefinition[] | undefined,
  counter: SanitizeCounter,
): ToolDefinition[] | undefined {
  if (!tools) return undefined;
  return sanitizeUnknown(tools, counter, new WeakSet<object>()) as ToolDefinition[];
}

function sanitizeResponse(response: LlmResponse, counter: SanitizeCounter): LlmResponse {
  const sanitizedContent =
    response.content === null ? null : sanitizeString(response.content, counter);
  return {
    content: sanitizedContent,
    toolCalls: sanitizeToolCalls(response.toolCalls ?? [], counter),
    finishReason: sanitizeString(response.finishReason ?? 'stop', counter),
    ...(response.metadata ? { metadata: sanitizeRecord(response.metadata, counter) } : {}),
    ...(response.tokens ? { tokens: { ...response.tokens } } : {}),
  };
}

/**
 * Records LLM request/response turns into an offline-safe, secret-sanitized
 * replay snapshot that can run deterministic multi-turn CI tests without API keys.
 */
export class SessionSnapshotRecorder implements ISessionSnapshotRecorder {
  private readonly sessionId: string;
  private readonly now: () => Date;
  private readonly turns: SessionSnapshotTurn[] = [];
  private readonly rootMetadata?: Record<string, unknown>;
  private redactionCount = 0;

  constructor(options: SessionSnapshotRecorderOptions) {
    const trimmedSessionId = options.sessionId.trim();
    if (!trimmedSessionId) {
      throw new Error('SessionSnapshotRecorder requires a non-empty sessionId.');
    }
    this.sessionId = trimmedSessionId;
    this.now = options.now ?? (() => new Date());
    const metaCounter: SanitizeCounter = { redactions: 0 };
    this.rootMetadata = sanitizeRecord(options.metadata, metaCounter);
    this.redactionCount += metaCounter.redactions;
  }

  public recordTurn(
    input: Omit<SessionSnapshotTurn, 'turnIndex' | 'recordedAtIso'> & { turnIndex?: number },
  ): SessionSnapshotTurn {
    const counter: SanitizeCounter = { redactions: 0 };
    const turnIndex = input.turnIndex ?? this.turns.length;

    const sanitizedTurn: SessionSnapshotTurn = {
      turnIndex,
      requestMessages: input.requestMessages.map((message) => sanitizeMessage(message, counter)),
      ...(input.tools ? { tools: sanitizeTools(input.tools, counter) } : {}),
      ...(input.options ? { options: sanitizeOptions(input.options, counter) } : {}),
      response: sanitizeResponse(input.response, counter),
      recordedAtIso: this.now().toISOString(),
      ...(input.metadata ? { metadata: sanitizeRecord(input.metadata, counter) } : {}),
    };

    this.redactionCount += counter.redactions;
    this.turns.push(sanitizedTurn);
    return structuredCloneSafe(sanitizedTurn);
  }

  public exportSnapshot(): SanitizedSessionSnapshot {
    return structuredCloneSafe({
      schemaVersion: 1,
      sessionId: this.sessionId,
      recordedAtIso: this.now().toISOString(),
      sanitized: true,
      redactionCount: this.redactionCount,
      ...(this.rootMetadata ? { metadata: this.rootMetadata } : {}),
      turns: this.turns,
    });
  }

  public serializeSnapshot(): string {
    return JSON.stringify(this.exportSnapshot());
  }

  public serializePrettySnapshot(): string {
    return JSON.stringify(this.exportSnapshot(), null, 2);
  }

  public static parseSnapshot(rawJson: string): SanitizedSessionSnapshot {
    const parsed: unknown = JSON.parse(rawJson);
    return SessionSnapshotRecorder.validateSnapshot(parsed);
  }

  public static validateSnapshot(candidate: unknown): SanitizedSessionSnapshot {
    if (!candidate || typeof candidate !== 'object') {
      throw new Error('Invalid session snapshot: expected object.');
    }
    const record = candidate as Record<string, unknown>;
    if (record.schemaVersion !== 1) {
      throw new Error(`Unsupported session snapshot schemaVersion: ${String(record.schemaVersion)}.`);
    }
    if (typeof record.sessionId !== 'string' || !record.sessionId.trim()) {
      throw new Error('Invalid session snapshot: sessionId must be a non-empty string.');
    }
    if (record.sanitized !== true) {
      throw new Error('Refusing unsanitized session snapshot for offline replay.');
    }
    if (!Array.isArray(record.turns)) {
      throw new Error('Invalid session snapshot: turns must be an array.');
    }
    return structuredCloneSafe(record as unknown as SanitizedSessionSnapshot);
  }
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
