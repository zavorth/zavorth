import crypto from 'node:crypto';
import type {
  ConversationId,
  MessageId,
  OrgId,
  Presence,
  PresenceStatus,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import type { DecisionEventType } from '../../../contracts/decision/DecisionContract.js';
import {
  GatewayConversationError,
  type ConversationAuthContext,
  type GatewayConversationService,
} from './GatewayConversationService.js';

export type RealtimeEventType =
  | 'message.created'
  | 'message.updated'
  | 'message.deleted'
  | 'message.read'
  | 'thread.read'
  | 'presence.changed'
  | 'typing.start'
  | 'typing.stop'
  | 'conversation.created'
  | 'conversation.updated'
  | 'thread.created'
  | 'thread.updated'
  | 'pin.added'
  | 'pin.removed'
  | 'approval.requested'
  | 'approval.decided'
  | DecisionEventType;

export interface ConversationRealtimeEvent {
  readonly id: string;
  readonly seq: number;
  readonly orgId: OrgId;
  readonly conversationId?: ConversationId;
  readonly type: RealtimeEventType;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
}

export interface ChannelReadState {
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly userId: UserId;
  readonly lastReadMessageId: MessageId | null;
  readonly lastReadAt: number;
  readonly muted: boolean;
  readonly updatedAt: number;
}

export interface ThreadReadState {
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly threadId: MessageId;
  readonly userId: UserId;
  readonly lastReadMessageId: MessageId | null;
  readonly lastReadAt: number;
  readonly updatedAt: number;
}

export interface ServerMessageRecord {
  readonly id: MessageId;
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly threadId: MessageId | null;
  readonly authorType: 'person' | 'agent' | 'system';
  readonly authorId: string;
  readonly createdAt: number;
  readonly mentionedUserIds?: readonly string[];
}

export type RealtimeSubscriber = (event: ConversationRealtimeEvent) => void;

interface SubscriptionEntry {
  readonly id: string;
  readonly ctx: ConversationAuthContext;
  readonly channels: Set<ConversationId>;
  readonly listener: RealtimeSubscriber;
}

/**
 * Authoritative host-side realtime coordinator: sequenced org events,
 * presence with hidden->offline privacy, monotonic read cursors,
 * device resume cursors, and replay.
 */
export class GatewayConversationRealtimeService {
  readonly #conversations: GatewayConversationService;
  readonly #now: () => number;
  readonly #orgSeq = new Map<OrgId, number>();
  readonly #eventLog = new Map<OrgId, ConversationRealtimeEvent[]>();
  readonly #subscriptions = new Map<string, SubscriptionEntry>();
  readonly #presence = new Map<string, Presence>();
  readonly #agentActiveRuns = new Map<string, number>();
  readonly #channelReads = new Map<string, ChannelReadState>();
  readonly #threadReads = new Map<string, ThreadReadState>();
  readonly #deviceCursors = new Map<string, number>();
  readonly #messages = new Map<string, ServerMessageRecord[]>();

  constructor(conversations: GatewayConversationService, now: () => number = () => Date.now()) {
    this.#conversations = conversations;
    this.#now = now;
  }

  connect(ctx: ConversationAuthContext, listener: RealtimeSubscriber): string {
    const id = `sub-${crypto.randomUUID()}`;
    this.#subscriptions.set(id, {
      id,
      ctx,
      channels: new Set(),
      listener,
    });
    return id;
  }

  disconnect(subscriptionId: string): void {
    this.#subscriptions.delete(subscriptionId);
  }

  subscribeChannel(subscriptionId: string, conversationId: ConversationId): void {
    const entry = this.#subscriptions.get(subscriptionId);
    if (!entry) {
      throw new GatewayConversationError('not_found', 'Realtime subscription not found.');
    }
    // Enforces server-side read authorization on subscription.
    this.#conversations.getConversation(entry.ctx, conversationId);
    entry.channels.add(conversationId);
  }

  unsubscribeChannel(subscriptionId: string, conversationId: ConversationId): void {
    this.#subscriptions.get(subscriptionId)?.channels.delete(conversationId);
  }

  publishEvent(input: {
    readonly orgId: OrgId;
    readonly conversationId?: ConversationId;
    readonly type: RealtimeEventType;
    readonly payload: Readonly<Record<string, unknown>>;
    readonly targetUserIds?: readonly UserId[];
  }): ConversationRealtimeEvent {
    const nextSeq = (this.#orgSeq.get(input.orgId) ?? 0) + 1;
    this.#orgSeq.set(input.orgId, nextSeq);

    const event: ConversationRealtimeEvent = {
      id: `evt-${input.orgId}-${nextSeq}`,
      seq: nextSeq,
      orgId: input.orgId,
      ...(input.conversationId ? { conversationId: input.conversationId } : {}),
      type: input.type,
      payload: input.payload,
      createdAt: this.#now(),
    };

    const log = this.#eventLog.get(input.orgId) ?? [];
    log.push(event);
    if (log.length > 10_000) {
      log.splice(0, log.length - 10_000);
    }
    this.#eventLog.set(input.orgId, log);

    for (const sub of this.#subscriptions.values()) {
      if (sub.ctx.orgId !== input.orgId) continue;
      if (input.targetUserIds && !input.targetUserIds.includes(sub.ctx.userId)) continue;
      if (input.conversationId) {
        if (!sub.channels.has(input.conversationId)) continue;
        try {
          this.#conversations.getConversation(sub.ctx, input.conversationId);
        } catch {
          continue;
        }
      }
      sub.listener(event);
    }
    return event;
  }

  recordMessageCreated(message: ServerMessageRecord): ConversationRealtimeEvent {
    const key = `${message.orgId}::${message.conversationId}`;
    const list = this.#messages.get(key) ?? [];
    if (!list.some((m) => m.id === message.id)) {
      list.push(message);
      this.#messages.set(key, list);
    }
    return this.publishEvent({
      orgId: message.orgId,
      conversationId: message.conversationId,
      type: 'message.created',
      payload: {
        messageId: message.id,
        threadId: message.threadId,
        authorType: message.authorType,
        authorId: message.authorId,
        createdAt: message.createdAt,
        mentionedUserIds: message.mentionedUserIds ?? [],
      },
    });
  }

  resumeFromCursor(
    ctx: ConversationAuthContext,
    deviceId: string,
    explicitSinceSeq?: number,
  ): { readonly cursor: number; readonly events: readonly ConversationRealtimeEvent[] } {
    const cursorKey = `${ctx.orgId}::${ctx.userId}::${deviceId}`;
    const sinceSeq = explicitSinceSeq ?? this.#deviceCursors.get(cursorKey) ?? 0;
    const log = this.#eventLog.get(ctx.orgId) ?? [];
    const replay: ConversationRealtimeEvent[] = [];

    for (const event of log) {
      if (event.seq <= sinceSeq) continue;
      if (event.conversationId) {
        try {
          this.#conversations.getConversation(ctx, event.conversationId);
        } catch {
          continue;
        }
      }
      replay.push(event);
    }

    const latestSeq = log.length > 0 ? log[log.length - 1]!.seq : sinceSeq;
    this.#deviceCursors.set(cursorKey, latestSeq);
    return { cursor: latestSeq, events: replay };
  }

  acknowledgeDeviceCursor(ctx: ConversationAuthContext, deviceId: string, seq: number): number {
    const cursorKey = `${ctx.orgId}::${ctx.userId}::${deviceId}`;
    const current = this.#deviceCursors.get(cursorKey) ?? 0;
    const next = Math.max(current, seq);
    this.#deviceCursors.set(cursorKey, next);
    return next;
  }

  setPersonPresence(ctx: ConversationAuthContext, status: PresenceStatus): Presence {
    const now = this.#now();
    const key = presenceKey(ctx.orgId, 'person', ctx.userId);
    const existing = this.#presence.get(key);
    if (existing && existing.updatedAt > now) {
      return existing;
    }
    const record: Presence = {
      orgId: ctx.orgId,
      subject: { type: 'person', id: ctx.userId },
      status,
      lastSeenAt: now,
      updatedAt: now,
    };
    this.#presence.set(key, record);

    // Hidden never leaks online status to other users.
    const observedStatus: PresenceStatus = status === 'hidden' ? 'offline' : status;
    this.publishEvent({
      orgId: ctx.orgId,
      type: 'presence.changed',
      payload: {
        subjectType: 'person',
        subjectId: ctx.userId,
        status: observedStatus,
        lastSeenAt: now,
      },
    });
    return record;
  }

  setAgentRunState(orgId: OrgId, agentId: string, delta: 1 | -1): Presence {
    const key = presenceKey(orgId, 'agent', agentId);
    const nextRuns = Math.max(0, (this.#agentActiveRuns.get(key) ?? 0) + delta);
    this.#agentActiveRuns.set(key, nextRuns);
    const now = this.#now();
    const status: PresenceStatus = nextRuns > 0 ? 'busy' : 'online';
    const record: Presence = {
      orgId,
      subject: { type: 'agent', id: agentId },
      status,
      lastSeenAt: now,
      updatedAt: now,
    };
    this.#presence.set(key, record);
    this.publishEvent({
      orgId,
      type: 'presence.changed',
      payload: {
        subjectType: 'agent',
        subjectId: agentId,
        status,
        activeRuns: nextRuns,
        lastSeenAt: now,
      },
    });
    return record;
  }

  expireStalePresence(orgId: OrgId, ttlMs: number): readonly Presence[] {
    const now = this.#now();
    const expired: Presence[] = [];
    for (const [key, entry] of this.#presence.entries()) {
      if (entry.orgId !== orgId || entry.status === 'offline') continue;
      if (entry.subject.type === 'agent' && (this.#agentActiveRuns.get(key) ?? 0) > 0) continue;
      if (now - entry.lastSeenAt < ttlMs) continue;
      const updated: Presence = { ...entry, status: 'offline', updatedAt: now };
      this.#presence.set(key, updated);
      expired.push(updated);
      this.publishEvent({
        orgId,
        type: 'presence.changed',
        payload: {
          subjectType: entry.subject.type,
          subjectId: entry.subject.id,
          status: 'offline',
          lastSeenAt: entry.lastSeenAt,
        },
      });
    }
    return expired;
  }

  listObservedPresence(ctx: ConversationAuthContext): readonly Presence[] {
    const results: Presence[] = [];
    for (const entry of this.#presence.values()) {
      if (entry.orgId !== ctx.orgId) continue;
      const isSelf = entry.subject.type === 'person' && entry.subject.id === ctx.userId;
      results.push({
        ...entry,
        status: !isSelf && entry.status === 'hidden' ? 'offline' : entry.status,
      });
    }
    return results;
  }

  markChannelRead(
    ctx: ConversationAuthContext,
    input: {
      readonly conversationId: ConversationId;
      readonly lastReadMessageId: MessageId | null;
      readonly lastReadAt: number;
      readonly muted?: boolean;
    },
  ): ChannelReadState {
    this.#conversations.getConversation(ctx, input.conversationId);
    const key = `${ctx.orgId}::${input.conversationId}::${ctx.userId}`;
    const existing = this.#channelReads.get(key);
    // Monotonic convergence: late/older events never overwrite newer read cursor.
    if (existing && existing.lastReadAt > input.lastReadAt) {
      return existing;
    }
    const now = this.#now();
    const next: ChannelReadState = {
      orgId: ctx.orgId,
      conversationId: input.conversationId,
      userId: ctx.userId,
      lastReadMessageId: input.lastReadMessageId,
      lastReadAt: input.lastReadAt,
      muted: input.muted ?? existing?.muted ?? false,
      updatedAt: now,
    };
    this.#channelReads.set(key, next);
    this.publishEvent({
      orgId: ctx.orgId,
      conversationId: input.conversationId,
      type: 'message.read',
      payload: {
        userId: ctx.userId,
        lastReadMessageId: next.lastReadMessageId,
        lastReadAt: next.lastReadAt,
        muted: next.muted,
      },
    });
    return next;
  }

  markThreadRead(
    ctx: ConversationAuthContext,
    input: {
      readonly conversationId: ConversationId;
      readonly threadId: MessageId;
      readonly lastReadMessageId: MessageId | null;
      readonly lastReadAt: number;
    },
  ): ThreadReadState {
    this.#conversations.getConversation(ctx, input.conversationId);
    const key = `${ctx.orgId}::${input.conversationId}::${input.threadId}::${ctx.userId}`;
    const existing = this.#threadReads.get(key);
    if (existing && existing.lastReadAt > input.lastReadAt) {
      return existing;
    }
    const now = this.#now();
    const next: ThreadReadState = {
      orgId: ctx.orgId,
      conversationId: input.conversationId,
      threadId: input.threadId,
      userId: ctx.userId,
      lastReadMessageId: input.lastReadMessageId,
      lastReadAt: input.lastReadAt,
      updatedAt: now,
    };
    this.#threadReads.set(key, next);
    this.publishEvent({
      orgId: ctx.orgId,
      conversationId: input.conversationId,
      type: 'thread.read',
      payload: {
        userId: ctx.userId,
        threadId: input.threadId,
        lastReadMessageId: next.lastReadMessageId,
        lastReadAt: next.lastReadAt,
      },
    });
    return next;
  }

  getUnreadCount(ctx: ConversationAuthContext, conversationId: ConversationId): number {
    this.#conversations.getConversation(ctx, conversationId);
    const read = this.#channelReads.get(`${ctx.orgId}::${conversationId}::${ctx.userId}`);
    const lastReadAt = read?.lastReadAt ?? 0;
    const messages = this.#messages.get(`${ctx.orgId}::${conversationId}`) ?? [];
    let count = 0;
    for (const msg of messages) {
      if (msg.threadId !== null) continue;
      if (msg.authorType === 'person' && msg.authorId === ctx.userId) continue;
      if (msg.createdAt <= lastReadAt) continue;
      if (read?.muted && !(msg.mentionedUserIds ?? []).includes(ctx.userId)) continue;
      count += 1;
    }
    return count;
  }

  getThreadUnreadCount(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    threadId: MessageId,
  ): number {
    this.#conversations.getConversation(ctx, conversationId);
    const read = this.#threadReads.get(`${ctx.orgId}::${conversationId}::${threadId}::${ctx.userId}`);
    const lastReadAt = read?.lastReadAt ?? 0;
    const messages = this.#messages.get(`${ctx.orgId}::${conversationId}`) ?? [];
    let count = 0;
    for (const msg of messages) {
      if (msg.threadId !== threadId) continue;
      if (msg.authorType === 'person' && msg.authorId === ctx.userId) continue;
      if (msg.createdAt <= lastReadAt) continue;
      count += 1;
    }
    return count;
  }

  setTyping(
    ctx: ConversationAuthContext,
    input: {
      readonly conversationId: ConversationId;
      readonly active: boolean;
      readonly threadId?: MessageId | null;
      readonly subjectType?: 'person' | 'agent';
      readonly subjectId?: string;
    },
  ): ConversationRealtimeEvent {
    this.#conversations.getConversation(ctx, input.conversationId);
    return this.publishEvent({
      orgId: ctx.orgId,
      conversationId: input.conversationId,
      type: input.active ? 'typing.start' : 'typing.stop',
      payload: {
        subjectType: input.subjectType ?? 'person',
        subjectId: input.subjectId ?? ctx.userId,
        threadId: input.threadId ?? null,
      },
    });
  }
}

function presenceKey(orgId: OrgId, type: 'person' | 'agent', id: string): string {
  return `${orgId}::${type}::${id}`;
}
