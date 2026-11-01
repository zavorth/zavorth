import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import type { NormalizedInboundMessage } from '../../../../contracts/runtime/ChannelsRuntimePort.js';

export type CanonicalChannelPlatform =
  | 'web'
  | 'telegram'
  | 'discord'
  | 'slack'
  | 'whatsapp'
  | 'signal'
  | 'imessage'
  | 'teams'
  | 'email'
  | 'api';

export type CanonicalChannelInboundMessage = {
  platform: CanonicalChannelPlatform;
  userId: string;
  chatId: string;
  rawText: string;
  messageId: string | null;
  receivedAt: string;
  normalizedInboundMessage?: NormalizedInboundMessage;
  [key: string]: unknown;
};

export type CanonicalChannelOutboundEnvelope = {
  id: string;
  createdAt: string;
  platform: CanonicalChannelPlatform;
  transport: string;
  recipients: string[];
  message: string;
  payload: Record<string, unknown> | null;
  [key: string]: unknown;
};

/**
 * Canonical channel delivery lifecycle status.
 *
 * - `sent`: Confirmed delivered via a verified live transport (HTTP 200, bot API, WebSocket ACK).
 * - `pending`: Accepted into local outbox / buffer, but pending an external bridge consumer or manual dispatch.
 * - `failed`: Transport execution attempted and returned an error or unrecoverable rejection.
 * - `queued`: In-memory runtime queue has accepted message for near-term scheduled dispatch.
 */
export type ChannelDeliveryStatus = 'sent' | 'pending' | 'failed' | 'queued';

/**
 * Underlying transport mechanism executing message delivery.
 */
export type ChannelTransportType = 'native-api' | 'bridge-http' | 'webhook' | 'local-outbox' | 'web-realtime';

/**
 * Canonical ledger record for channel message delivery.
 */
export interface ChannelDeliveryLedgerEntry {
  readonly id: string;
  readonly messageId: string;
  readonly channel: string;
  readonly profileId?: string | null;
  readonly target?: string | null;
  readonly status: ChannelDeliveryStatus;
  readonly reason?: string | null;
  readonly transport: ChannelTransportType;
  readonly confirmedDelivery: boolean;
  readonly timestamp: string;
  readonly payload?: Record<string, unknown> | null;
}

export function createDeliveryLedgerEntry(input: {
  id?: string;
  messageId?: string;
  channel: string;
  profileId?: string | null;
  target?: string | null;
  status: ChannelDeliveryStatus;
  reason?: string | null;
  transport?: ChannelTransportType;
  confirmedDelivery?: boolean;
  timestamp?: string;
  payload?: Record<string, unknown> | null;
}): ChannelDeliveryLedgerEntry {
  return {
    id: input.id || randomUUID(),
    messageId: input.messageId || randomUUID(),
    channel: String(input.channel || '').trim().toLowerCase(),
    profileId: input.profileId ? String(input.profileId).trim().toLowerCase() : 'default',
    target: input.target ? String(input.target).trim() : null,
    status: input.status,
    reason: input.reason ?? null,
    transport: input.transport || 'local-outbox',
    confirmedDelivery: Boolean(input.confirmedDelivery),
    timestamp: input.timestamp || new Date().toISOString(),
    payload: input.payload ?? null,
  };
}

type BuildInboundChannelEventInput = {
  platform: CanonicalChannelPlatform;
  userId: string;
  chatId: string;
  rawText: string;
  messageId?: string | null;
  now?: Date;
  fields?: Record<string, unknown>;
};

type BuildOutboundChannelEnvelopeInput = {
  platform: CanonicalChannelPlatform;
  transport: string;
  message: string;
  recipients?: Array<unknown> | null;
  payload?: Record<string, unknown> | null;
  now?: Date;
  fields?: Record<string, unknown>;
};

export function buildInboundChannelEvent(input: BuildInboundChannelEventInput) {
  const platform = normalizePlatform(input.platform);
  const messageId = normalizeNullable(input.messageId);
  const data: CanonicalChannelInboundMessage = {
    platform,
    userId: normalizeRequired(input.userId, 'userId'),
    chatId: normalizeRequired(input.chatId, 'chatId'),
    rawText: String(input.rawText || '').trim(),
    messageId,
    receivedAt: (input.now || new Date()).toISOString(),
    ...sanitizeExtraFields(input.fields),
  };
  data.normalizedInboundMessage = buildNormalizedInboundMessageFromChannelMessage(data);

  return {
    type: 'public_ws' as const,
    payload: {
      id: `${platform}-${messageId || randomUUID()}`,
      type: 'event' as const,
      payload: {
        topic: 'im_message',
        data,
      },
    },
  };
}

export type CanonicalChannelOutboundReply = {
  platform: CanonicalChannelPlatform;
  chatId: string;
  userId: string;
  text: string;
  createdAt: string;
};

type BuildOutboundReplyEventInput = {
  platform: CanonicalChannelPlatform;
  chatId: string;
  userId: string;
  text: string;
  now?: Date;
};

export function buildOutboundReplyEvent(input: BuildOutboundReplyEventInput) {
  const data: CanonicalChannelOutboundReply = {
    platform: normalizePlatform(input.platform),
    chatId: normalizeRequired(input.chatId, 'chatId'),
    userId: normalizeRequired(input.userId, 'userId'),
    text: String(input.text ?? ''),
    createdAt: (input.now || new Date()).toISOString(),
  };
  return {
    type: 'public_ws' as const,
    payload: {
      id: `${data.platform}-reply-${randomUUID()}`,
      type: 'event' as const,
      payload: {
        topic: 'im_reply',
        data,
      },
    },
  };
}

export function extractChannelMeshReplyEvent(
  event: unknown,
  platform: CanonicalChannelPlatform | string,
): CanonicalChannelOutboundReply | null {
  const data = extractChannelMeshOutboundEventData(event, platform, 'im_reply');
  if (!data || typeof data.text !== 'string') return null;
  return {
    platform: normalizePlatform(data.platform as CanonicalChannelPlatform),
    chatId: String(data.chatId || ''),
    userId: String(data.userId || ''),
    text: data.text,
    createdAt: String(data.createdAt || ''),
  };
}

/**
 * Outbound in-place update of an already-sent surface message (an approval
 * prompt card, for example). Surfaces that cannot edit their own messages
 * must treat this envelope as a hint and fall back to a fresh reply instead.
 */
export type CanonicalChannelOutboundReplyEdit = {
  platform: CanonicalChannelPlatform;
  chatId: string;
  userId: string;
  messageId: string;
  text: string;
  createdAt: string;
};

type BuildOutboundReplyEditEventInput = {
  platform: CanonicalChannelPlatform;
  chatId: string;
  userId: string;
  messageId: string | number;
  text: string;
  now?: Date;
};

export function buildOutboundReplyEditEvent(input: BuildOutboundReplyEditEventInput) {
  const data: CanonicalChannelOutboundReplyEdit = {
    platform: normalizePlatform(input.platform),
    chatId: normalizeRequired(input.chatId, 'chatId'),
    userId: normalizeRequired(input.userId, 'userId'),
    messageId: normalizeRequired(input.messageId, 'messageId'),
    text: String(input.text ?? ''),
    createdAt: (input.now || new Date()).toISOString(),
  };
  return {
    type: 'public_ws' as const,
    payload: {
      id: `${data.platform}-reply-edit-${randomUUID()}`,
      type: 'event' as const,
      payload: {
        topic: 'im_reply_edit',
        data,
      },
    },
  };
}

export function extractChannelMeshReplyEditEvent(
  event: unknown,
  platform: CanonicalChannelPlatform | string,
): CanonicalChannelOutboundReplyEdit | null {
  const data = extractChannelMeshOutboundEventData(event, platform, 'im_reply_edit');
  if (!data || typeof data.text !== 'string' || !normalizeNullable(data.messageId)) return null;
  return {
    platform: normalizePlatform(data.platform as CanonicalChannelPlatform),
    chatId: String(data.chatId || ''),
    userId: String(data.userId || ''),
    messageId: String(data.messageId),
    text: data.text,
    createdAt: String(data.createdAt || ''),
  };
}

export type BuildOutboundTypingEventInput = {
  platform: CanonicalChannelPlatform;
  chatId: string;
  userId: string;
};

export function buildOutboundTypingEvent(input: BuildOutboundTypingEventInput) {
  const data = {
    platform: normalizePlatform(input.platform),
    chatId: normalizeRequired(input.chatId, 'chatId'),
    userId: normalizeRequired(input.userId, 'userId'),
  };
  return {
    type: 'public_ws' as const,
    payload: {
      id: `${data.platform}-typing-${randomUUID()}`,
      type: 'event' as const,
      payload: {
        topic: 'im_typing',
        data,
      },
    },
  };
}

export function extractChannelMeshTypingEvent(
  event: unknown,
  platform: CanonicalChannelPlatform | string,
): { chatId: string; userId: string } | null {
  const data = extractChannelMeshOutboundEventData(event, platform, 'im_typing');
  if (!data) return null;
  return {
    chatId: String(data.chatId || ''),
    userId: String(data.userId || ''),
  };
}

function extractChannelMeshOutboundEventData(
  event: unknown,
  platform: CanonicalChannelPlatform | string,
  topic: string,
): Record<string, unknown> | null {
  if (!event || typeof event !== 'object') return null;
  const gatewayEvent = event as { type?: unknown; payload?: { payload?: { topic?: unknown; data?: unknown } } };
  if (gatewayEvent.type !== 'public_ws') return null;
  const inner = gatewayEvent.payload?.payload;
  if (!inner || inner.topic !== topic) return null;
  const data = inner.data;
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const expectedPlatform = normalizePlatform(platform as CanonicalChannelPlatform);
  const actualPlatform = normalizePlatform(record.platform as CanonicalChannelPlatform);
  if (actualPlatform !== expectedPlatform) return null;
  return record;
}

export function buildNormalizedInboundMessageFromChannelMessage(
  message: CanonicalChannelInboundMessage,
): NormalizedInboundMessage {
  const platform = normalizePlatform(message.platform);
  const userId = normalizeRequired(message.userId, 'userId');
  const chatId = normalizeRequired(message.chatId, 'chatId');
  const sessionId = `${platform}:${chatId}`;
  const messageId = normalizeNullable(message.messageId);
  const channelFields = extractChannelFields(message);

  return {
    requestId: messageId ? `${platform}:${messageId}` : undefined,
    traceId: null,
    userId,
    sessionId,
    channel: 'api',
    text: String(message.rawText || '').trim(),
    workspace: null,
    requestedTools: [],
    replyPort: {
      id: `${sessionId}:channel-mesh`,
      label: `${platform} Channel Mesh`,
      kind: 'api',
      status: 'available',
      primary: true,
      description: 'Normalized non-Telegram channel for the Zavorth Agent Gateway.',
    },
    metadata: {
      source: 'channel-mesh',
      surface: platform,
      platform,
      channelPlatform: platform,
      channelUserId: userId,
      chatId,
      messageId,
      receivedAt: normalizeRequired(message.receivedAt, 'receivedAt'),
      normalizedInboundMessage: true,
      canonicalChannelInboundMessage: true,
      channelFields,
    },
  };
}

export function buildOutboundChannelEnvelope(
  input: BuildOutboundChannelEnvelopeInput,
): CanonicalChannelOutboundEnvelope {
  const platform = normalizePlatform(input.platform);
  return {
    id: `${platform}-${randomUUID()}`,
    createdAt: (input.now || new Date()).toISOString(),
    platform,
    transport: String(input.transport || '').trim() || 'local-outbox',
    recipients: normalizeRecipients(input.recipients || []),
    message: String(input.message || '').trim(),
    payload: input.payload && typeof input.payload === 'object' ? input.payload : null,
    ...sanitizeExtraFields(input.fields),
  };
}

/**
 * Persists any outbound envelope that carries the two required identity fields
 * (`id`, `createdAt`). Channel gateways keep their own envelope shapes — this
 * helper is the single write mechanism (dir, filename, format) shared by all.
 */
export function persistChannelOutboxEnvelope(
  outboxDir: string,
  envelope: { id: string; createdAt: string } & Record<string, unknown>,
): string {
  const targetDir = path.resolve(outboxDir);
  fs.mkdirSync(targetDir, { recursive: true });
  const targetFile = path.join(
    targetDir,
    `${String(envelope.createdAt || '').replace(/[:.]/g, '-')}-${String(envelope.id || '').trim()}.json`,
  );
  fs.writeFileSync(targetFile, `${JSON.stringify(envelope, null, 2)}\n`, 'utf8');
  return targetFile;
}

function normalizePlatform(input: CanonicalChannelPlatform): CanonicalChannelPlatform {
  return String(input || '').trim().toLowerCase() as CanonicalChannelPlatform;
}

function normalizeRequired(input: unknown, field: string): string {
  const normalized = String(input || '').trim();
  if (!normalized) {
    throw new Error(`${field} is required for the canonical channel contract.`);
  }
  return normalized;
}

function normalizeNullable(input: unknown): string | null {
  const normalized = String(input || '').trim();
  return normalized || null;
}

function normalizeRecipients(input: Array<unknown>): string[] {
  return Array.from(
    new Set(
      input
        .map((entry) => String(entry || '').trim())
        .filter(Boolean),
    ),
  );
}

function sanitizeExtraFields(input: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (!String(key || '').trim() || value === undefined) {
      continue;
    }
    output[key] = value;
  }
  return output;
}

function extractChannelFields(input: CanonicalChannelInboundMessage): Record<string, unknown> {
  const core = new Set([
    'platform',
    'userId',
    'chatId',
    'rawText',
    'messageId',
    'receivedAt',
    'normalizedInboundMessage',
  ]);
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!core.has(key) && value !== undefined) {
      output[key] = value;
    }
  }
  return output;
}
