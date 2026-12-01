import path from 'node:path';
import type {
  Channel,
  ChannelReads,
  ClientId,
  ConversationAuthor,
  ConversationId,
  ConversationMessageListQuery,
  ConversationRetentionQuery,
  ConversationSubmissionCompletion,
  ConversationSubmissionFailure,
  ConversationSubmissionKey,
  ConversationSubmissionStart,
  Message,
  MessageId,
  OrgId,
  OutboxLeaseClaim,
  OutboxReconciliationMark,
  Presence,
  SessionId,
  ThreadReads,
  UserId,
} from '@zavorth/gateway-client-core';

const MAX_ID_LENGTH = 512;
const MAX_NAME_LENGTH = 2_000;
const MAX_BODY_LENGTH = 2_000_000;
const MAX_JSON_LENGTH = 8_000_000;

export function parseChannel(value: unknown): Channel {
  const record = requireRecord(value, 'channel');
  const kind = requiredEnum(record.kind, ['channel', 'dm'] as const, 'channel.kind');
  const sessionId = optionalString(record.sessionId, 'channel.sessionId') as SessionId | undefined;
  const memberSessionIds = stringArray(record.memberSessionIds, 'channel.memberSessionIds') as SessionId[];
  if (kind === 'dm' && !sessionId) throw new Error('A direct channel requires sessionId.');
  if (kind === 'dm' && memberSessionIds.length === 0) {
    throw new Error('A direct channel requires its member session.');
  }
  return {
    id: requiredString(record.id, 'channel.id') as ConversationId,
    orgId: requiredString(record.orgId, 'channel.orgId') as OrgId,
    backend: requiredEnum(record.backend, ['local', 'gateway'] as const, 'channel.backend'),
    kind,
    name: requiredString(record.name, 'channel.name', MAX_NAME_LENGTH),
    visibility: requiredEnum(
      record.visibility,
      ['public', 'private', 'role_restricted', 'user_only'] as const,
      'channel.visibility',
    ),
    audienceRoleIds: stringArray(record.audienceRoleIds, 'channel.audienceRoleIds'),
    memberSessionIds,
    createdByUserId: requiredString(record.createdByUserId, 'channel.createdByUserId') as UserId,
    createdAt: timestamp(record.createdAt, 'channel.createdAt'),
    updatedAt: timestamp(record.updatedAt, 'channel.updatedAt'),
    ...(optionalString(record.topic, 'channel.topic', MAX_BODY_LENGTH)
      ? { topic: optionalString(record.topic, 'channel.topic', MAX_BODY_LENGTH) }
      : {}),
    ...(optionalString(record.dmKey, 'channel.dmKey')
      ? { dmKey: optionalString(record.dmKey, 'channel.dmKey') }
      : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(record.leaderSessionId === null
      ? { leaderSessionId: null }
      : optionalString(record.leaderSessionId, 'channel.leaderSessionId')
        ? { leaderSessionId: optionalString(record.leaderSessionId, 'channel.leaderSessionId') as SessionId }
        : {}),
    ...(record.routing === undefined
      ? {}
      : { routing: requiredEnum(record.routing, ['everyone', 'lead', 'auto'] as const, 'channel.routing') }),
    ...(record.archivedAt === null
      ? { archivedAt: null }
      : record.archivedAt === undefined
        ? {}
        : { archivedAt: timestamp(record.archivedAt, 'channel.archivedAt') }),
    ...(record.metadata === undefined ? {} : { metadata: jsonMetadata(record.metadata, 'channel.metadata') }),
  };
}

export function parseMessage(value: unknown): Message {
  const record = requireRecord(value, 'message');
  return {
    id: requiredString(record.id, 'message.id') as MessageId,
    orgId: requiredString(record.orgId, 'message.orgId') as OrgId,
    channelId: requiredString(record.channelId, 'message.channelId') as ConversationId,
    author: parseAuthor(record.author),
    role: requiredEnum(record.role, ['user', 'assistant', 'system', 'tool'] as const, 'message.role'),
    body: requiredString(record.body, 'message.body', MAX_BODY_LENGTH, true),
    createdAt: timestamp(record.createdAt, 'message.createdAt'),
    updatedAt: timestamp(record.updatedAt, 'message.updatedAt'),
    ...(optionalString(record.clientId, 'message.clientId')
      ? { clientId: optionalString(record.clientId, 'message.clientId') as ClientId }
      : {}),
    ...(record.threadId === null
      ? { threadId: null }
      : optionalString(record.threadId, 'message.threadId')
        ? { threadId: optionalString(record.threadId, 'message.threadId') as MessageId }
        : {}),
    ...(record.metadata === undefined ? {} : { metadata: jsonMetadata(record.metadata, 'message.metadata') }),
  };
}

export function parseChannelReads(value: unknown): ChannelReads {
  const record = requireRecord(value, 'channelReads');
  return {
    orgId: requiredString(record.orgId, 'channelReads.orgId') as OrgId,
    channelId: requiredString(record.channelId, 'channelReads.channelId') as ConversationId,
    userId: requiredString(record.userId, 'channelReads.userId') as UserId,
    lastReadMessageId: nullableId(record.lastReadMessageId, 'channelReads.lastReadMessageId') as MessageId | null,
    lastReadAt: nullableTimestamp(record.lastReadAt, 'channelReads.lastReadAt'),
    muted: requiredBoolean(record.muted, 'channelReads.muted'),
    updatedAt: timestamp(record.updatedAt, 'channelReads.updatedAt'),
  };
}

export function parseThreadReads(value: unknown): ThreadReads {
  const record = requireRecord(value, 'threadReads');
  return {
    orgId: requiredString(record.orgId, 'threadReads.orgId') as OrgId,
    channelId: requiredString(record.channelId, 'threadReads.channelId') as ConversationId,
    threadId: requiredString(record.threadId, 'threadReads.threadId') as MessageId,
    userId: requiredString(record.userId, 'threadReads.userId') as UserId,
    lastReadMessageId: nullableId(record.lastReadMessageId, 'threadReads.lastReadMessageId') as MessageId | null,
    lastReadAt: nullableTimestamp(record.lastReadAt, 'threadReads.lastReadAt'),
    updatedAt: timestamp(record.updatedAt, 'threadReads.updatedAt'),
  };
}

export function parsePresence(value: unknown): Presence {
  const record = requireRecord(value, 'presence');
  const subject = requireRecord(record.subject, 'presence.subject');
  return {
    orgId: requiredString(record.orgId, 'presence.orgId') as OrgId,
    subject: {
      type: requiredEnum(subject.type, ['person', 'agent'] as const, 'presence.subject.type'),
      id: requiredString(subject.id, 'presence.subject.id'),
    },
    status: requiredEnum(record.status, ['online', 'away', 'busy', 'hidden', 'offline'] as const, 'presence.status'),
    lastSeenAt: timestamp(record.lastSeenAt, 'presence.lastSeenAt'),
    updatedAt: timestamp(record.updatedAt, 'presence.updatedAt'),
  };
}

export function parseSubmissionKey(value: unknown): ConversationSubmissionKey {
  const record = requireRecord(value, 'submissionKey');
  return {
    orgId: requiredString(record.orgId, 'submissionKey.orgId') as OrgId,
    userId: requiredString(record.userId, 'submissionKey.userId') as UserId,
    clientId: requiredString(record.clientId, 'submissionKey.clientId') as ClientId,
  };
}

export function parseSubmissionStart(value: unknown): ConversationSubmissionStart {
  const record = requireRecord(value, 'submission');
  const key = parseSubmissionKey(record.key);
  const channel = parseChannel(record.channel);
  const message = parseMessage(record.message);
  if (channel.orgId !== key.orgId || message.orgId !== key.orgId || message.channelId !== channel.id) {
    throw new Error('The submission organization and channel must match its message.');
  }
  if (message.clientId !== key.clientId || message.author.type !== 'person' || message.author.id !== key.userId) {
    throw new Error('The submission message must belong to its person and client id.');
  }
  return {
    key,
    channel,
    message,
    fingerprint: requiredString(record.fingerprint, 'submission.fingerprint', MAX_JSON_LENGTH),
    createdAt: timestamp(record.createdAt, 'submission.createdAt'),
    ...(record.payloadJson === undefined
      ? {}
      : { payloadJson: jsonText(record.payloadJson, 'submission.payloadJson') }),
  };
}

export function parseSubmissionCompletion(value: unknown): ConversationSubmissionCompletion {
  const record = requireRecord(value, 'completion');
  return {
    key: parseSubmissionKey(record.key),
    resultJson: jsonText(record.resultJson, 'completion.resultJson'),
    updatedAt: timestamp(record.updatedAt, 'completion.updatedAt'),
    ...(record.workerId === undefined
      ? {}
      : { workerId: requiredString(record.workerId, 'completion.workerId') }),
  };
}

export function parseSubmissionFailure(value: unknown): ConversationSubmissionFailure {
  const record = requireRecord(value, 'failure');
  return {
    key: parseSubmissionKey(record.key),
    error: requiredString(record.error, 'failure.error', 8_000, true),
    updatedAt: timestamp(record.updatedAt, 'failure.updatedAt'),
    ...(record.workerId === undefined
      ? {}
      : { workerId: requiredString(record.workerId, 'failure.workerId') }),
  };
}

export function parseMessageListQuery(value: unknown): ConversationMessageListQuery {
  const record = requireRecord(value, 'messageQuery');
  const limit = record.limit === undefined ? 1_000 : integer(record.limit, 'messageQuery.limit', 1, 5_000);
  const beforeRecord = record.before === undefined ? null : requireRecord(record.before, 'messageQuery.before');
  return {
    orgId: requiredString(record.orgId, 'messageQuery.orgId') as OrgId,
    channelId: requiredString(record.channelId, 'messageQuery.channelId') as ConversationId,
    limit,
    ...(beforeRecord
      ? {
          before: {
            createdAt: timestamp(beforeRecord.createdAt, 'messageQuery.before.createdAt'),
            id: requiredString(beforeRecord.id, 'messageQuery.before.id'),
          },
        }
      : {}),
  };
}

export function parseBackupDestination(value: unknown): string {
  const raw = requiredString(value, 'backupDestination', 4_096);
  if (raw === ':memory:' || raw.trim() === ':memory:') {
    throw new Error('Backup destination must be a filesystem path.');
  }
  return path.resolve(raw);
}

export function parseRetentionQuery(value: unknown): ConversationRetentionQuery {
  const record = requireRecord(value, 'retentionQuery');
  return {
    olderThanMs: integer(record.olderThanMs, 'retentionQuery.olderThanMs', 60_000, Number.MAX_SAFE_INTEGER),
    ...(record.now === undefined ? {} : { now: timestamp(record.now, 'retentionQuery.now') }),
  };
}

export function parseOutboxLeaseClaim(value: unknown): OutboxLeaseClaim {
  const record = requireRecord(value, 'outboxLeaseClaim');
  return {
    key: parseSubmissionKey(record.key),
    workerId: requiredString(record.workerId, 'outboxLeaseClaim.workerId'),
    leaseDurationMs: integer(record.leaseDurationMs, 'outboxLeaseClaim.leaseDurationMs', 1_000, 3_600_000),
    now: timestamp(record.now, 'outboxLeaseClaim.now'),
  };
}

export function parseOutboxReconciliationMark(value: unknown): OutboxReconciliationMark {
  const record = requireRecord(value, 'outboxReconciliationMark');
  return {
    key: parseSubmissionKey(record.key),
    workerId: requiredString(record.workerId, 'outboxReconciliationMark.workerId'),
    error: requiredString(record.error, 'outboxReconciliationMark.error', 8_000, true),
    nextAttemptAt: timestamp(record.nextAttemptAt, 'outboxReconciliationMark.nextAttemptAt'),
    updatedAt: timestamp(record.updatedAt, 'outboxReconciliationMark.updatedAt'),
  };
}

export function parseRecoverableLimit(value: unknown): number {
  if (value === undefined) return 100;
  return integer(value, 'recoverableLimit', 1, 1_000);
}

export function requiredString(
  value: unknown,
  label: string,
  maxLength = MAX_ID_LENGTH,
  allowEmpty = false,
): string {
  if (typeof value !== 'string') throw new Error(`${label} must be a string.`);
  if (!allowEmpty && value.trim().length === 0) throw new Error(`${label} must not be empty.`);
  if (value.length > maxLength) throw new Error(`${label} exceeds ${maxLength} characters.`);
  return value;
}

export function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

export function timestamp(value: unknown, label: string): number {
  return integer(value, label, 0, Number.MAX_SAFE_INTEGER);
}

export function jsonText(value: unknown, label: string): string {
  const text = requiredString(value, label, MAX_JSON_LENGTH, true);
  JSON.parse(text);
  return text;
}

function parseAuthor(value: unknown): ConversationAuthor {
  const record = requireRecord(value, 'message.author');
  return {
    type: requiredEnum(record.type, ['person', 'agent', 'system'] as const, 'message.author.type'),
    id: requiredString(record.id, 'message.author.id'),
  };
}

function jsonMetadata(value: unknown, label: string): Readonly<Record<string, unknown>> {
  const record = requireRecord(value, label);
  const text = JSON.stringify(record);
  if (text === undefined || text.length > MAX_JSON_LENGTH) {
    throw new Error(`${label} exceeds ${MAX_JSON_LENGTH} characters.`);
  }
  const normalized: unknown = JSON.parse(text);
  return requireRecord(normalized, label);
}

function stringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.length > 10_000) throw new Error(`${label} must be a bounded array.`);
  return [...new Set(value.map((entry, index) => requiredString(entry, `${label}[${index}]`)))];
}

function optionalString(value: unknown, label: string, maxLength = MAX_ID_LENGTH): string | undefined {
  if (value === undefined || value === null) return undefined;
  const result = requiredString(value, label, maxLength);
  return result;
}

function nullableId(value: unknown, label: string): string | null {
  if (value === null) return null;
  return requiredString(value, label);
}

function nullableTimestamp(value: unknown, label: string): number | null {
  if (value === null) return null;
  return timestamp(value, label);
}

function requiredBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${label} must be a boolean.`);
  return value;
}

function integer(value: unknown, label: string, minimum: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${label} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

function requiredEnum<const Values extends readonly string[]>(
  value: unknown,
  values: Values,
  label: string,
): Values[number] {
  if (typeof value !== 'string' || !values.includes(value)) {
    throw new Error(`${label} has an unsupported value.`);
  }
  return value as Values[number];
}
