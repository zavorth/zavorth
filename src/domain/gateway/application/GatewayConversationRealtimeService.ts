import crypto from 'node:crypto';
import type {
  ChannelReads,
  ConversationId,
  MessageId,
  OrgId,
  Presence,
  PresenceStatus,
  ThreadReads,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import type { DecisionEventType } from '../../../contracts/decision/DecisionContract.js';
import {
  GatewayConversationError,
  type ConversationAuthContext,
  type GatewayConversationService,
} from './GatewayConversationService.js';
import { logger } from '../../../logger.js';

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
  | 'reaction.updated'
  | 'mention.created'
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

/** Durable per-organization realtime event sequence checkpoint. */
export interface ConversationEventSeq {
  readonly orgId: OrgId;
  readonly seq: number;
}

/** Durable realtime event with its delivery audience. */
export interface PersistedConversationEvent {
  readonly event: ConversationRealtimeEvent;
  readonly targetUserIds: readonly UserId[] | null;
}

/** Durable per-device replay cursor. */
export interface ConversationDeviceCursor {
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly deviceId: string;
  readonly seq: number;
  readonly updatedAt: number;
}

/** Durable subset of realtime state owned by the host store. */
export interface ConversationRealtimePersistence {
  saveChannelRead(read: ChannelReads): void;
  listAllChannelReads(): readonly ChannelReads[];
  saveThreadRead(read: ThreadReads): void;
  listAllThreadReads(): readonly ThreadReads[];
  savePresence(presence: Presence): void;
  listAllPresence(): readonly Presence[];
  saveEventSeq(orgId: OrgId, seq: number): void;
  listAllEventSeqs(): readonly ConversationEventSeq[];
  saveEvent(event: ConversationRealtimeEvent, targetUserIds: readonly UserId[] | null): void;
  listAllEvents(): readonly PersistedConversationEvent[];
  saveDeviceCursor(cursor: ConversationDeviceCursor): void;
  listAllDeviceCursors(): readonly ConversationDeviceCursor[];
  saveMessageIndex(message: ServerMessageRecord): void;
  listAllMessageIndex(): readonly ServerMessageRecord[];
  deleteMessageIndex(orgId: OrgId, conversationId: ConversationId, messageId: MessageId): void;
}

export interface ConversationResumeResult {
  readonly cursor: number;
  readonly events: readonly ConversationRealtimeEvent[];
  readonly truncated: boolean;
}

export interface GatewayConversationRealtimeOptions {
  readonly now?: () => number;
  readonly persistence?: ConversationRealtimePersistence;
  /** Maximum retained messages per conversation. Defaults to 5,000. */
  readonly maxMessagesPerConversation?: number;
  /** Maximum retained device cursors. Defaults to 10,000. */
  readonly maxDeviceCursors?: number;
  /** Maximum retained events per organization. Defaults to 10,000. */
  readonly maxEventsPerOrg?: number;
}

export interface ConversationUnreadSummary {
  readonly conversationId: ConversationId;
  readonly unreadCount: number;
}

export interface ConversationThreadUnreadSummary {
  readonly conversationId: ConversationId;
  readonly threadId: MessageId;
  readonly unreadCount: number;
}

export interface ConversationRealtimeState {
  readonly presence: readonly Presence[];
  readonly channelReads: readonly ChannelReads[];
  readonly threadReads: readonly ThreadReads[];
  readonly unread: readonly ConversationUnreadSummary[];
  readonly threadUnread: readonly ConversationThreadUnreadSummary[];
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
  readonly #persistence?: ConversationRealtimePersistence;
  readonly #orgSeq = new Map<OrgId, number>();
  readonly #eventLog = new Map<OrgId, ConversationRealtimeEvent[]>();
  readonly #eventTargets = new Map<string, readonly UserId[]>();
  readonly #subscriptions = new Map<string, SubscriptionEntry>();
  readonly #presence = new Map<string, Presence>();
  readonly #agentActiveRuns = new Map<string, number>();
  readonly #channelReads = new Map<string, ChannelReadState>();
  readonly #threadReads = new Map<string, ThreadReadState>();
  readonly #deviceCursors = new Map<string, number>();
  readonly #messages = new Map<string, ServerMessageRecord[]>();
  readonly #maxMessagesPerConversation: number;
  readonly #maxDeviceCursors: number;
  readonly #maxEventsPerOrg: number;

  constructor(
    conversations: GatewayConversationService,
    nowOrOptions: (() => number) | GatewayConversationRealtimeOptions = {},
  ) {
    const options = typeof nowOrOptions === 'function' ? { now: nowOrOptions } : nowOrOptions;
    this.#conversations = conversations;
    this.#now = options.now ?? (() => Date.now());
    this.#persistence = options.persistence;
    this.#maxMessagesPerConversation = Math.max(1, options.maxMessagesPerConversation ?? 5_000);
    this.#maxDeviceCursors = Math.max(1, options.maxDeviceCursors ?? 10_000);
    this.#maxEventsPerOrg = Math.max(1, options.maxEventsPerOrg ?? 10_000);
    this.#hydrateFromPersistence();
  }

  #setDeviceCursor(
    orgId: OrgId,
    userId: UserId,
    deviceId: string,
    value: number,
  ): void {
    const key = `${orgId}::${userId}::${deviceId}`;
    this.#deviceCursors.set(key, value);
    this.#persistence?.saveDeviceCursor({
      orgId,
      userId,
      deviceId,
      seq: value,
      updatedAt: this.#now(),
    });
    while (this.#deviceCursors.size > this.#maxDeviceCursors) {
      const oldest = this.#deviceCursors.keys().next().value;
      if (oldest === undefined || oldest === key) break;
      this.#deviceCursors.delete(oldest);
    }
  }

  #hydrateFromPersistence(): void {
    if (!this.#persistence) return;
    for (const read of this.#persistence.listAllChannelReads()) {
      this.#channelReads.set(
        `${read.orgId}::${read.channelId}::${read.userId}`,
        {
          orgId: read.orgId,
          conversationId: read.channelId,
          userId: read.userId,
          lastReadMessageId: read.lastReadMessageId,
          lastReadAt: read.lastReadAt ?? 0,
          muted: read.muted,
          updatedAt: read.updatedAt,
        },
      );
    }
    for (const read of this.#persistence.listAllThreadReads()) {
      this.#threadReads.set(
        `${read.orgId}::${read.channelId}::${read.threadId}::${read.userId}`,
        {
          orgId: read.orgId,
          conversationId: read.channelId,
          threadId: read.threadId,
          userId: read.userId,
          lastReadMessageId: read.lastReadMessageId,
          lastReadAt: read.lastReadAt ?? 0,
          updatedAt: read.updatedAt,
        },
      );
    }
    for (const presence of this.#persistence.listAllPresence()) {
      this.#presence.set(
        presenceKey(presence.orgId, presence.subject.type, presence.subject.id),
        presence,
      );
    }
    for (const checkpoint of this.#persistence.listAllEventSeqs()) {
      if (checkpoint.seq > (this.#orgSeq.get(checkpoint.orgId) ?? 0)) {
        this.#orgSeq.set(checkpoint.orgId, checkpoint.seq);
      }
    }
    for (const persisted of this.#persistence.listAllEvents()) {
      const log = this.#eventLog.get(persisted.event.orgId) ?? [];
      log.push(persisted.event);
      if (persisted.targetUserIds) {
        this.#eventTargets.set(persisted.event.id, persisted.targetUserIds);
      }
      this.#eventLog.set(persisted.event.orgId, log);
      if (persisted.event.seq > (this.#orgSeq.get(persisted.event.orgId) ?? 0)) {
        this.#orgSeq.set(persisted.event.orgId, persisted.event.seq);
      }
    }
    for (const log of this.#eventLog.values()) {
      log.sort((a, b) => a.seq - b.seq);
      if (log.length > this.#maxEventsPerOrg) {
        const evicted = log.splice(0, log.length - this.#maxEventsPerOrg);
        for (const old of evicted) this.#eventTargets.delete(old.id);
      }
    }
    for (const cursor of this.#persistence.listAllDeviceCursors()) {
      this.#deviceCursors.set(
        `${cursor.orgId}::${cursor.userId}::${cursor.deviceId}`,
        cursor.seq,
      );
    }
    for (const message of this.#persistence.listAllMessageIndex()) {
      const key = `${message.orgId}::${message.conversationId}`;
      const list = this.#messages.get(key) ?? [];
      if (!list.some((entry) => entry.id === message.id)) {
        list.push(message);
      }
      this.#messages.set(key, list);
    }
    for (const list of this.#messages.values()) {
      list.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      if (list.length > this.#maxMessagesPerConversation) {
        list.splice(0, list.length - this.#maxMessagesPerConversation);
      }
    }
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
    const entry = this.#subscriptions.get(subscriptionId);
    this.#subscriptions.delete(subscriptionId);
    if (!entry) return;

    const hasAnotherDevice = [...this.#subscriptions.values()].some(
      (other) => other.ctx.orgId === entry.ctx.orgId && other.ctx.userId === entry.ctx.userId,
    );
    if (hasAnotherDevice) return;

    const existing = this.#presence.get(presenceKey(entry.ctx.orgId, 'person', entry.ctx.userId));
    if (existing && existing.status !== 'offline' && existing.status !== 'hidden') {
      this.setPersonPresence(entry.ctx, 'offline');
    }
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

  /**
   * Publishes exactly one sequenced frame per event.
   *
   * Deliberately not batched: each event carries its own authorization
   * targets, cursor sequence, and replay identity. Batching would couple
   * unrelated conversations and force subscribers to unpack frames just to
   * preserve per-event ordering and targeted delivery.
   */
  publishEvent(input: {
    readonly orgId: OrgId;
    readonly conversationId?: ConversationId;
    readonly type: RealtimeEventType;
    readonly payload: Readonly<Record<string, unknown>>;
    readonly targetUserIds?: readonly UserId[];
  }): ConversationRealtimeEvent {
    const nextSeq = (this.#orgSeq.get(input.orgId) ?? 0) + 1;
    const targetUserIds = input.targetUserIds
      ? [...new Set(input.targetUserIds)]
      : null;

    const event: ConversationRealtimeEvent = {
      id: `evt-${input.orgId}-${nextSeq}`,
      seq: nextSeq,
      orgId: input.orgId,
      ...(input.conversationId ? { conversationId: input.conversationId } : {}),
      type: input.type,
      payload: input.payload,
      createdAt: this.#now(),
    };

    // Persist before broadcasting so a storage failure cannot announce an event
    // that no reconnect can ever replay.
    this.#persistence?.saveEventSeq(input.orgId, nextSeq);
    this.#persistence?.saveEvent(event, targetUserIds);
    this.#orgSeq.set(input.orgId, nextSeq);

    const log = this.#eventLog.get(input.orgId) ?? [];
    log.push(event);
    if (targetUserIds) {
      this.#eventTargets.set(event.id, targetUserIds);
    }
    if (log.length > this.#maxEventsPerOrg) {
      const evicted = log.splice(0, log.length - this.#maxEventsPerOrg);
      for (const old of evicted) this.#eventTargets.delete(old.id);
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
      try {
        sub.listener(event);
      } catch (error) { logger.debug('A broken device must never fail the delivery that produced the event.', error); }
    }
    return event;
  }

  recordMessageCreated(message: ServerMessageRecord): ConversationRealtimeEvent {
    const key = `${message.orgId}::${message.conversationId}`;
    const list = this.#messages.get(key) ?? [];
    const alreadyIndexed = list.some((m) => m.id === message.id);
    if (!alreadyIndexed) {
      list.push(message);
      if (list.length > this.#maxMessagesPerConversation) {
        list.splice(0, list.length - this.#maxMessagesPerConversation);
      }
      this.#messages.set(key, list);
      this.#persistence?.saveMessageIndex(message);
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

  hasMessage(orgId: OrgId, conversationId: ConversationId, messageId: MessageId): boolean {
    const list = this.#messages.get(`${orgId}::${conversationId}`) ?? [];
    return list.some((message) => message.id === messageId);
  }

  recordMessageUpdated(input: {
    readonly orgId: OrgId;
    readonly conversationId: ConversationId;
    readonly messageId: MessageId;
    readonly body: string;
    readonly updatedAt: number;
  }): ConversationRealtimeEvent {
    return this.publishEvent({
      orgId: input.orgId,
      conversationId: input.conversationId,
      type: 'message.updated',
      payload: {
        messageId: input.messageId,
        body: input.body,
        updatedAt: input.updatedAt,
      },
    });
  }

  recordMessageDeleted(input: {
    readonly orgId: OrgId;
    readonly conversationId: ConversationId;
    readonly messageId: MessageId;
    readonly deletedAt: number;
  }): ConversationRealtimeEvent {
    const key = `${input.orgId}::${input.conversationId}`;
    const list = this.#messages.get(key);
    if (list) {
      const next = list.filter((message) => message.id !== input.messageId);
      if (next.length === 0) this.#messages.delete(key);
      else this.#messages.set(key, next);
    }
    this.#persistence?.deleteMessageIndex(
      input.orgId,
      input.conversationId,
      input.messageId,
    );
    return this.publishEvent({
      orgId: input.orgId,
      conversationId: input.conversationId,
      type: 'message.deleted',
      payload: {
        messageId: input.messageId,
        deletedAt: input.deletedAt,
      },
    });
  }

  resumeFromCursor(
    ctx: ConversationAuthContext,
    deviceId: string,
    explicitSinceSeq?: number,
  ): ConversationResumeResult {
    const cursorKey = `${ctx.orgId}::${ctx.userId}::${deviceId}`;
    const sinceSeq = explicitSinceSeq ?? this.#deviceCursors.get(cursorKey) ?? 0;
    const log = this.#eventLog.get(ctx.orgId) ?? [];
    const replay: ConversationRealtimeEvent[] = [];
    const oldestSeq = log.length > 0 ? log[0]!.seq : null;
    const latestSeq = log.length > 0
      ? log[log.length - 1]!.seq
      : (this.#orgSeq.get(ctx.orgId) ?? 0);

    const truncated =
      sinceSeq > latestSeq
      || (sinceSeq < latestSeq && (oldestSeq === null || sinceSeq < oldestSeq - 1));

    for (const event of log) {
      if (event.seq <= sinceSeq) continue;
      const targets = this.#eventTargets.get(event.id);
      if (targets && !targets.includes(ctx.userId)) continue;
      if (event.conversationId) {
        try {
          this.#conversations.getConversation(ctx, event.conversationId);
        } catch {
          continue;
        }
      }
      replay.push(event);
    }

    this.#setDeviceCursor(ctx.orgId, ctx.userId, deviceId, latestSeq);
    return { cursor: latestSeq, events: replay, truncated };
  }

  acknowledgeDeviceCursor(ctx: ConversationAuthContext, deviceId: string, seq: number): number {
    const cursorKey = `${ctx.orgId}::${ctx.userId}::${deviceId}`;
    const current = this.#deviceCursors.get(cursorKey) ?? 0;
    const next = Math.max(current, seq);
    this.#setDeviceCursor(ctx.orgId, ctx.userId, deviceId, next);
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
    this.#persistence?.savePresence(record);

    // A keepalive must refresh liveness without rebroadcasting an unchanged status.
    if (existing?.status === status) {
      return record;
    }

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

  heartbeatPersonPresence(ctx: ConversationAuthContext): Presence {
    const key = presenceKey(ctx.orgId, 'person', ctx.userId);
    return this.setPersonPresence(ctx, this.#presence.get(key)?.status ?? 'online');
  }

  setAgentRunState(orgId: OrgId, agentId: string, delta: 1 | -1): Presence {
    const key = presenceKey(orgId, 'agent', agentId);
    const nextRuns = Math.max(0, (this.#agentActiveRuns.get(key) ?? 0) + delta);
    if (nextRuns === 0) {
      this.#agentActiveRuns.delete(key);
    } else {
      this.#agentActiveRuns.set(key, nextRuns);
    }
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
    this.#persistence?.savePresence(record);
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
      this.#persistence?.savePresence(updated);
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

  expireAllStalePresence(ttlMs: number): readonly Presence[] {
    const orgIds = new Set<OrgId>();
    for (const entry of this.#presence.values()) {
      orgIds.add(entry.orgId);
    }
    const expired: Presence[] = [];
    for (const orgId of orgIds) {
      expired.push(...this.expireStalePresence(orgId, ttlMs));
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
    this.#persistence?.saveChannelRead({
      orgId: next.orgId,
      channelId: next.conversationId,
      userId: next.userId,
      lastReadMessageId: next.lastReadMessageId,
      lastReadAt: next.lastReadAt,
      muted: next.muted,
      updatedAt: next.updatedAt,
    });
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
    this.#persistence?.saveThreadRead({
      orgId: next.orgId,
      channelId: next.conversationId,
      threadId: next.threadId,
      userId: next.userId,
      lastReadMessageId: next.lastReadMessageId,
      lastReadAt: next.lastReadAt,
      updatedAt: next.updatedAt,
    });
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

  listChannelReads(ctx: ConversationAuthContext): readonly ChannelReads[] {
    return this.#listChannelReadsFor(ctx, this.#visibleConversationIds(ctx));
  }

  listThreadReads(ctx: ConversationAuthContext): readonly ThreadReads[] {
    return this.#listThreadReadsFor(ctx, this.#visibleConversationIds(ctx));
  }

  getState(ctx: ConversationAuthContext): ConversationRealtimeState {
    const conversations = this.#conversations.listConversations(ctx);
    const visible = new Set(conversations.map((conversation) => conversation.id));
    return {
      presence: this.listObservedPresence(ctx),
      channelReads: this.#listChannelReadsFor(ctx, visible),
      threadReads: this.#listThreadReadsFor(ctx, visible),
      unread: conversations.map((conversation) => ({
        conversationId: conversation.id,
        unreadCount: this.getUnreadCount(ctx, conversation.id),
      })),
      threadUnread: this.#listThreadUnreadSummaries(ctx, visible),
    };
  }

  #visibleConversationIds(ctx: ConversationAuthContext): Set<ConversationId> {
    return new Set(
      this.#conversations.listConversations(ctx).map((conversation) => conversation.id),
    );
  }

  #listChannelReadsFor(
    ctx: ConversationAuthContext,
    visible: ReadonlySet<ConversationId>,
  ): readonly ChannelReads[] {
    const reads: ChannelReads[] = [];
    for (const read of this.#channelReads.values()) {
      if (read.orgId !== ctx.orgId || read.userId !== ctx.userId) continue;
      if (!visible.has(read.conversationId)) continue;
      reads.push({
        orgId: read.orgId,
        channelId: read.conversationId,
        userId: read.userId,
        lastReadMessageId: read.lastReadMessageId,
        lastReadAt: read.lastReadAt,
        muted: read.muted,
        updatedAt: read.updatedAt,
      });
    }
    return reads.sort(
      (a, b) => b.updatedAt - a.updatedAt || a.channelId.localeCompare(b.channelId),
    );
  }

  #listThreadReadsFor(
    ctx: ConversationAuthContext,
    visible: ReadonlySet<ConversationId>,
  ): readonly ThreadReads[] {
    const reads: ThreadReads[] = [];
    for (const read of this.#threadReads.values()) {
      if (read.orgId !== ctx.orgId || read.userId !== ctx.userId) continue;
      if (!visible.has(read.conversationId)) continue;
      reads.push({
        orgId: read.orgId,
        channelId: read.conversationId,
        threadId: read.threadId,
        userId: read.userId,
        lastReadMessageId: read.lastReadMessageId,
        lastReadAt: read.lastReadAt,
        updatedAt: read.updatedAt,
      });
    }
    return reads.sort(
      (a, b) =>
        b.updatedAt - a.updatedAt
        || a.channelId.localeCompare(b.channelId)
        || a.threadId.localeCompare(b.threadId),
    );
  }

  #listThreadUnreadSummaries(
    ctx: ConversationAuthContext,
    visible: ReadonlySet<ConversationId>,
  ): readonly ConversationThreadUnreadSummary[] {
    const prefix = `${ctx.orgId}::`;
    const summaries: ConversationThreadUnreadSummary[] = [];
    for (const [key, messages] of this.#messages) {
      if (!key.startsWith(prefix)) continue;
      const conversationId = key.slice(prefix.length) as ConversationId;
      if (!visible.has(conversationId)) continue;
      const threadIds = new Set<MessageId>();
      for (const message of messages) {
        if (message.threadId) threadIds.add(message.threadId);
      }
      for (const threadId of threadIds) {
        summaries.push({
          conversationId,
          threadId,
          unreadCount: this.getThreadUnreadCount(ctx, conversationId, threadId),
        });
      }
    }
    return summaries.sort(
      (a, b) => a.conversationId.localeCompare(b.conversationId) || a.threadId.localeCompare(b.threadId),
    );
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

export function requirePresenceStatus(value: unknown): PresenceStatus {
  if (
    value === 'online'
    || value === 'away'
    || value === 'busy'
    || value === 'hidden'
    || value === 'offline'
  ) {
    return value;
  }
  throw new GatewayConversationError(
    'invalid_params',
    `Unsupported presence status: ${String(value)}.`,
  );
}
