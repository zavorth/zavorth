import crypto from 'node:crypto';
import type {
  ConversationId,
  MessageId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  GatewayConversationError,
  type ConversationAuthContext,
  type GatewayConversationService,
} from './GatewayConversationService.js';
import type { GatewayConversationRealtimeService } from './GatewayConversationRealtimeService.js';

export interface ThreadMessage {
  readonly id: MessageId;
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly rootMessageId: MessageId | null;
  readonly authorType: 'person' | 'agent' | 'system';
  readonly authorId: string;
  readonly body: string;
  readonly mentions: readonly { readonly type: 'person' | 'agent'; readonly id: string }[];
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
  readonly updatedAt?: number;
}

export interface PinRecord {
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly messageId: MessageId;
  readonly pinnedBy: UserId;
  readonly pinnedAt: number;
}

export interface FollowRecord {
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly conversationId: ConversationId;
  readonly threadId: MessageId | null;
  readonly followedAt: number;
}

export interface MentionNotification {
  readonly id: string;
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly conversationId: ConversationId;
  readonly messageId: MessageId;
  readonly threadId: MessageId | null;
  readonly authorId: string;
  readonly read: boolean;
  readonly createdAt: number;
}

export interface MessageReactionSummary {
  readonly messageId: MessageId;
  readonly emoji: string;
  readonly count: number;
  readonly reacted: boolean;
}

export interface ThreadPinFollowPersistencePort {
  toggleMessageReaction(input: {
    readonly orgId: OrgId;
    readonly conversationId: ConversationId;
    readonly messageId: MessageId;
    readonly userId: UserId;
    readonly emoji: string;
    readonly createdAt: number;
  }): boolean;
  listMessageReactions(orgId: OrgId, conversationId: ConversationId): readonly {
    readonly messageId: MessageId;
    readonly userId: UserId;
    readonly emoji: string;
  }[];
  upsertPin?(pin: PinRecord): void;
  deletePin?(orgId: OrgId, conversationId: ConversationId, messageId: MessageId): boolean;
  listPins?(orgId: OrgId, conversationId: ConversationId): readonly PinRecord[];
  upsertFollow?(follow: FollowRecord): void;
  deleteFollow?(
    orgId: OrgId,
    userId: UserId,
    conversationId: ConversationId,
    threadId: MessageId | null,
  ): boolean;
  listFollows?(orgId: OrgId, userId: UserId): readonly FollowRecord[];
  upsertMentionNotification?(notif: MentionNotification): void;
  listMentionNotifications?(orgId: OrgId, userId: UserId, unreadOnly?: boolean): readonly MentionNotification[];
  markMentionNotificationRead?(orgId: OrgId, userId: UserId, notificationId: string): boolean;
  listAllThreadMessages?(): readonly ThreadMessage[];
  getThreadMessage?(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): ThreadMessage | null;
  listThreadMessages?(
    orgId: OrgId,
    conversationId: ConversationId,
  ): readonly ThreadMessage[];
  saveThreadMessage?(message: ThreadMessage): void;
  deleteThreadMessage?(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): boolean;
  deleteThreadReplies?(
    orgId: OrgId,
    conversationId: ConversationId,
    rootMessageId: MessageId,
  ): readonly MessageId[];
  deleteMentionNotificationsForMessage?(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): void;
  deleteReactionsForMessage?(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): void;
  deleteFollowsForThread?(
    orgId: OrgId,
    conversationId: ConversationId,
    threadId: MessageId,
  ): void;
}

/** Bounded in-memory projections; the persistence store remains authoritative. */
const DEFAULT_MAX_TRACKED_THREAD_MESSAGES = 10_000;
const DEFAULT_MAX_TRACKED_PINS = 10_000;
const DEFAULT_MAX_TRACKED_FOLLOWS = 10_000;
const DEFAULT_MAX_TRACKED_MENTIONS = 10_000;
const DEFAULT_MAX_TRACKED_REACTION_KEYS = 20_000;

export interface GatewayThreadPinFollowOptions {
  readonly maxTrackedMessages?: number;
  readonly maxTrackedPins?: number;
  readonly maxTrackedFollows?: number;
  readonly maxTrackedMentions?: number;
  readonly maxTrackedReactionKeys?: number;
}

function boundedLimit(value: number | undefined, fallback: number, label: string): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`GatewayThreadPinFollowService ${label} must be a positive integer.`);
  }
  return value;
}

function rememberBounded<K, V>(map: Map<K, V>, key: K, value: V, limit: number): void {
  // Delete before set so an update also refreshes insertion order (LRU-ish).
  map.delete(key);
  map.set(key, value);
  while (map.size > limit) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export class GatewayThreadPinFollowService {
  readonly #conversations: GatewayConversationService;
  readonly #realtime: GatewayConversationRealtimeService;
  readonly #now: () => number;
  readonly #reactionStore?: ThreadPinFollowPersistencePort;
  readonly #maxTrackedMessages: number;
  readonly #maxTrackedPins: number;
  readonly #maxTrackedFollows: number;
  readonly #maxTrackedMentions: number;
  readonly #maxTrackedReactionKeys: number;
  readonly #messages = new Map<string, ThreadMessage>();
  readonly #pins = new Map<string, PinRecord>();
  readonly #follows = new Map<string, FollowRecord>();
  readonly #notifications = new Map<string, MentionNotification>();
  readonly #reactions = new Map<string, Set<string>>();

  constructor(
    conversations: GatewayConversationService,
    realtime: GatewayConversationRealtimeService,
    now: () => number = () => Date.now(),
    reactionStore?: ThreadPinFollowPersistencePort,
    options?: GatewayThreadPinFollowOptions,
  ) {
    this.#conversations = conversations;
    this.#realtime = realtime;
    this.#now = now;
    this.#reactionStore = reactionStore;
    this.#maxTrackedMessages = boundedLimit(
      options?.maxTrackedMessages,
      DEFAULT_MAX_TRACKED_THREAD_MESSAGES,
      'maxTrackedMessages',
    );
    this.#maxTrackedPins = boundedLimit(
      options?.maxTrackedPins,
      DEFAULT_MAX_TRACKED_PINS,
      'maxTrackedPins',
    );
    this.#maxTrackedFollows = boundedLimit(
      options?.maxTrackedFollows,
      DEFAULT_MAX_TRACKED_FOLLOWS,
      'maxTrackedFollows',
    );
    this.#maxTrackedMentions = boundedLimit(
      options?.maxTrackedMentions,
      DEFAULT_MAX_TRACKED_MENTIONS,
      'maxTrackedMentions',
    );
    this.#maxTrackedReactionKeys = boundedLimit(
      options?.maxTrackedReactionKeys,
      DEFAULT_MAX_TRACKED_REACTION_KEYS,
      'maxTrackedReactionKeys',
    );
    for (const message of reactionStore?.listAllThreadMessages?.() ?? []) {
      this.#rememberMessage(message);
    }
  }

  #rememberMessage(message: ThreadMessage): void {
    rememberBounded(
      this.#messages,
      this.#msgKey(message.orgId, message.conversationId, message.id),
      message,
      this.#maxTrackedMessages,
    );
  }

  #getMessage(
    orgId: OrgId,
    conversationId: ConversationId,
    messageId: MessageId,
  ): ThreadMessage | undefined {
    const key = this.#msgKey(orgId, conversationId, messageId);
    const cached = this.#messages.get(key);
    if (cached) return cached;
    const stored = this.#reactionStore?.getThreadMessage?.(orgId, conversationId, messageId);
    if (!stored) return undefined;
    this.#rememberMessage(stored);
    return stored;
  }

  registerMessage(
    ctx: ConversationAuthContext,
    input: {
      readonly id: MessageId;
      readonly conversationId: ConversationId;
      readonly rootMessageId?: MessageId | null;
      readonly authorType?: 'person' | 'agent' | 'system';
      readonly authorId?: string;
      readonly body: string;
      readonly mentions?: readonly { readonly type: 'person' | 'agent'; readonly id: string }[];
      readonly metadata?: Readonly<Record<string, unknown>>;
    },
  ): ThreadMessage {
    this.#conversations.assertCanWriteConversation(ctx, input.conversationId);
    const existing = this.#getMessage(ctx.orgId, input.conversationId, input.id);
    if (existing) return existing;

    const rootMessageId = input.rootMessageId ?? null;
    if (rootMessageId) {
      const root = this.#getMessage(ctx.orgId, input.conversationId, rootMessageId);
      if (root) {
        if (root.rootMessageId !== null) {
          throw new GatewayConversationError('invalid_params', 'Nested threads are not allowed.');
        }
      } else if (!this.#realtime.hasMessage(ctx.orgId, input.conversationId, rootMessageId)) {
        throw new GatewayConversationError('not_found', `Thread root message ${rootMessageId} not found.`);
      }
    }

    const now = this.#now();
    const mentions = input.mentions ?? [];
    const authorType = input.authorType ?? 'person';
    const authorId = input.authorId ?? ctx.userId;

    const record: ThreadMessage = {
      id: input.id,
      orgId: ctx.orgId,
      conversationId: input.conversationId,
      rootMessageId,
      authorType,
      authorId,
      body: input.body,
      mentions,
      ...(input.metadata ? { metadata: input.metadata } : {}),
      createdAt: now,
    };
    this.#rememberMessage(record);
    this.#reactionStore?.saveThreadMessage?.(record);

    const mentionedUserIds = mentions.filter((m) => m.type === 'person').map((m) => m.id);
    this.#realtime.recordMessageCreated({
      id: record.id,
      orgId: record.orgId,
      conversationId: record.conversationId,
      threadId: rootMessageId,
      authorType,
      authorId,
      createdAt: now,
      mentionedUserIds,
    });

    if (rootMessageId) {
      const replyCount = this.listThreadMessages(ctx, input.conversationId, rootMessageId).length;
      this.#realtime.publishEvent({
        orgId: ctx.orgId,
        conversationId: input.conversationId,
        type: replyCount === 1 ? 'thread.created' : 'thread.updated',
        payload: { rootMessageId, replyId: record.id, replyCount },
      });
    }

    for (const userId of new Set(mentionedUserIds)) {
      if (authorType === 'person' && userId === authorId) continue;
      if (!this.#canReadConversation(ctx.orgId, input.conversationId, userId)) continue;
      const notif: MentionNotification = {
        id: `mention-${crypto.randomUUID()}`,
        orgId: ctx.orgId,
        userId: userId as UserId,
        conversationId: input.conversationId,
        messageId: record.id,
        threadId: rootMessageId,
        authorId,
        read: false,
        createdAt: now,
      };
      rememberBounded(this.#notifications, notif.id, notif, this.#maxTrackedMentions);
      this.#reactionStore?.upsertMentionNotification?.(notif);
      this.#realtime.publishEvent({
        orgId: ctx.orgId,
        conversationId: input.conversationId,
        type: 'mention.created',
        payload: {
          notificationId: notif.id,
          userId: notif.userId,
          messageId: notif.messageId,
          threadId: notif.threadId,
          authorId: notif.authorId,
        },
        targetUserIds: [notif.userId],
      });
    }

    return record;
  }

  listConversationMessages(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
  ): readonly ThreadMessage[] {
    this.#conversations.getConversation(ctx, conversationId);
    const stored = this.#reactionStore?.listThreadMessages?.(ctx.orgId, conversationId);
    if (stored) {
      for (const message of stored) this.#rememberMessage(message);
      return stored
        .filter((message) => message.rootMessageId === null)
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    }
    const results: ThreadMessage[] = [];
    for (const msg of this.#messages.values()) {
      if (msg.orgId !== ctx.orgId || msg.conversationId !== conversationId) continue;
      if (msg.rootMessageId === null) results.push(msg);
    }
    return results.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  listThreadMessages(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    rootMessageId: MessageId,
  ): readonly ThreadMessage[] {
    this.#conversations.getConversation(ctx, conversationId);
    const stored = this.#reactionStore?.listThreadMessages?.(ctx.orgId, conversationId);
    if (stored) {
      for (const message of stored) this.#rememberMessage(message);
      return stored
        .filter((message) => message.rootMessageId === rootMessageId)
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    }
    const results: ThreadMessage[] = [];
    for (const msg of this.#messages.values()) {
      if (msg.orgId !== ctx.orgId || msg.conversationId !== conversationId) continue;
      if (msg.rootMessageId === rootMessageId) results.push(msg);
    }
    return results.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  pinMessage(ctx: ConversationAuthContext, conversationId: ConversationId, messageId: MessageId): PinRecord {
    this.#conversations.assertCanWriteConversation(ctx, conversationId);
    const msg = this.#getMessage(ctx.orgId, conversationId, messageId);
    if (!msg && !this.#realtime.hasMessage(ctx.orgId, conversationId, messageId)) {
      throw new GatewayConversationError('not_found', `Message ${messageId} not found.`);
    }
    const key = `${ctx.orgId}::${conversationId}::${messageId}`;
    const existing = this.#pins.get(key);
    if (existing) return existing;

    const pin: PinRecord = {
      orgId: ctx.orgId,
      conversationId,
      messageId,
      pinnedBy: ctx.userId,
      pinnedAt: this.#now(),
    };
    rememberBounded(this.#pins, key, pin, this.#maxTrackedPins);
    this.#reactionStore?.upsertPin?.(pin);
    this.#realtime.publishEvent({
      orgId: ctx.orgId,
      conversationId,
      type: 'pin.added',
      payload: { messageId, pinnedBy: ctx.userId },
    });
    return pin;
  }

  unpinMessage(ctx: ConversationAuthContext, conversationId: ConversationId, messageId: MessageId): boolean {
    this.#conversations.assertCanWriteConversation(ctx, conversationId);
    const key = `${ctx.orgId}::${conversationId}::${messageId}`;
    const deletedFromStore = this.#reactionStore?.deletePin?.(ctx.orgId, conversationId, messageId) ?? false;
    const deleted = this.#pins.delete(key) || deletedFromStore;
    if (deleted) {
      this.#realtime.publishEvent({
        orgId: ctx.orgId,
        conversationId,
        type: 'pin.removed',
        payload: { messageId, unpinnedBy: ctx.userId },
      });
    }
    return deleted;
  }

  listPins(ctx: ConversationAuthContext, conversationId: ConversationId): readonly PinRecord[] {
    this.#conversations.getConversation(ctx, conversationId);
    if (this.#reactionStore?.listPins) {
      return this.#reactionStore.listPins(ctx.orgId, conversationId);
    }
    const results: PinRecord[] = [];
    for (const pin of this.#pins.values()) {
      if (pin.orgId === ctx.orgId && pin.conversationId === conversationId) {
        results.push(pin);
      }
    }
    return results.sort((a, b) => b.pinnedAt - a.pinnedAt);
  }

  follow(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    threadId: MessageId | null = null,
  ): FollowRecord {
    this.#conversations.getConversation(ctx, conversationId);
    const key = this.#followKey(ctx.orgId, ctx.userId, conversationId, threadId);
    const existing = this.#follows.get(key);
    if (existing) return existing;
    const record: FollowRecord = {
      orgId: ctx.orgId,
      userId: ctx.userId,
      conversationId,
      threadId,
      followedAt: this.#now(),
    };
    rememberBounded(this.#follows, key, record, this.#maxTrackedFollows);
    this.#reactionStore?.upsertFollow?.(record);
    return record;
  }

  unfollow(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    threadId: MessageId | null = null,
  ): boolean {
    this.#conversations.getConversation(ctx, conversationId);
    const deletedFromStore =
      this.#reactionStore?.deleteFollow?.(ctx.orgId, ctx.userId, conversationId, threadId) ?? false;
    return this.#follows.delete(this.#followKey(ctx.orgId, ctx.userId, conversationId, threadId)) || deletedFromStore;
  }

  listFollowedThreads(ctx: ConversationAuthContext): readonly (FollowRecord & { readonly unreadCount: number })[] {
    const source = this.#reactionStore?.listFollows
      ? this.#reactionStore.listFollows(ctx.orgId, ctx.userId)
      : [...this.#follows.values()];
    const results: Array<FollowRecord & { readonly unreadCount: number }> = [];
    for (const follow of source) {
      if (follow.orgId !== ctx.orgId || follow.userId !== ctx.userId || !follow.threadId) continue;
      if (!this.#canReadConversation(ctx.orgId, follow.conversationId, ctx.userId)) continue;
      const unreadCount = this.#realtime.getThreadUnreadCount(ctx, follow.conversationId, follow.threadId);
      results.push({ ...follow, unreadCount });
    }
    return results;
  }

  listMentionNotifications(ctx: ConversationAuthContext, unreadOnly = false): readonly MentionNotification[] {
    const source = this.#reactionStore?.listMentionNotifications
      ? this.#reactionStore.listMentionNotifications(ctx.orgId, ctx.userId, unreadOnly)
      : [...this.#notifications.values()];
    const results: MentionNotification[] = [];
    for (const notif of source) {
      if (notif.orgId !== ctx.orgId || notif.userId !== ctx.userId) continue;
      if (unreadOnly && notif.read) continue;
      if (!this.#canReadConversation(ctx.orgId, notif.conversationId, ctx.userId)) continue;
      results.push(notif);
    }
    return results.sort((a, b) => b.createdAt - a.createdAt);
  }

  markMentionRead(ctx: ConversationAuthContext, notificationId: string): void {
    const updatedStore = this.#reactionStore?.markMentionNotificationRead?.(
      ctx.orgId,
      ctx.userId,
      notificationId,
    );
    const existing = this.#notifications.get(notificationId);
    if (!updatedStore && (!existing || existing.orgId !== ctx.orgId || existing.userId !== ctx.userId)) {
      throw new GatewayConversationError('not_found', 'Mention notification not found.');
    }
    if (existing) {
      rememberBounded(
        this.#notifications,
        notificationId,
        { ...existing, read: true },
        this.#maxTrackedMentions,
      );
    }
  }

  updateMessage(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    messageId: MessageId,
    body: string,
  ): ThreadMessage {
    this.#conversations.getConversation(ctx, conversationId);
    const cleanBody = body.trim();
    if (!cleanBody) {
      throw new GatewayConversationError('invalid_params', 'Message body must not be empty.');
    }
    const existing = this.#getMessage(ctx.orgId, conversationId, messageId);
    if (!existing) {
      throw new GatewayConversationError('not_found', `Message ${messageId} not found.`);
    }
    const canManage = this.#conversations.canManageConversation(ctx, conversationId);
    if (!canManage && !(existing.authorType === 'person' && existing.authorId === ctx.userId)) {
      throw new GatewayConversationError(
        'forbidden',
        'Only the message author or a channel moderator can edit this message.',
      );
    }
    const updated: ThreadMessage = {
      ...existing,
      body: cleanBody,
      updatedAt: this.#now(),
    };
    this.#rememberMessage(updated);
    this.#reactionStore?.saveThreadMessage?.(updated);
    this.#realtime.recordMessageUpdated({
      orgId: ctx.orgId,
      conversationId,
      messageId: updated.id,
      body: updated.body,
      updatedAt: updated.updatedAt ?? this.#now(),
    });
    return updated;
  }

  deleteMessage(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    messageId: MessageId,
  ): { readonly deleted: boolean; readonly messageId: MessageId } {
    this.#conversations.getConversation(ctx, conversationId);
    const existing = this.#getMessage(ctx.orgId, conversationId, messageId);
    if (!existing) {
      throw new GatewayConversationError('not_found', `Message ${messageId} not found.`);
    }
    const canManage = this.#conversations.canManageConversation(ctx, conversationId);
    if (!canManage && !(existing.authorType === 'person' && existing.authorId === ctx.userId)) {
      throw new GatewayConversationError(
        'forbidden',
        'Only the message author or a channel moderator can delete this message.',
      );
    }

    const cascadedIds = new Set<MessageId>([messageId]);
    for (const replyId of this.#reactionStore?.deleteThreadReplies?.(
      ctx.orgId,
      conversationId,
      messageId,
    ) ?? []) {
      cascadedIds.add(replyId);
    }
    for (const [candidateKey, candidate] of this.#messages) {
      if (
        candidate.orgId === ctx.orgId
        && candidate.conversationId === conversationId
        && candidate.rootMessageId === messageId
      ) {
        cascadedIds.add(candidate.id);
        this.#messages.delete(candidateKey);
      }
    }

    for (const removedId of cascadedIds) {
      this.#messages.delete(this.#msgKey(ctx.orgId, conversationId, removedId));
      this.#pins.delete(`${ctx.orgId}::${conversationId}::${removedId}`);
      this.#reactionStore?.deletePin?.(ctx.orgId, conversationId, removedId);
      this.#reactionStore?.deleteReactionsForMessage?.(ctx.orgId, conversationId, removedId);
      const reactionPrefix = `${ctx.orgId}::${conversationId}::${removedId}::`;
      for (const reactionKey of this.#reactions.keys()) {
        if (reactionKey.startsWith(reactionPrefix)) {
          this.#reactions.delete(reactionKey);
        }
      }
      this.#reactionStore?.deleteMentionNotificationsForMessage?.(
        ctx.orgId,
        conversationId,
        removedId,
      );
      this.#reactionStore?.deleteThreadMessage?.(ctx.orgId, conversationId, removedId);
      if (removedId !== messageId) {
        this.#realtime.recordMessageDeleted({
          orgId: ctx.orgId,
          conversationId,
          messageId: removedId,
          deletedAt: this.#now(),
        });
      }
    }
    this.#reactionStore?.deleteFollowsForThread?.(ctx.orgId, conversationId, messageId);
    for (const [followKey, follow] of this.#follows) {
      if (
        follow.orgId === ctx.orgId
        && follow.conversationId === conversationId
        && follow.threadId !== null
        && cascadedIds.has(follow.threadId)
      ) {
        this.#follows.delete(followKey);
      }
    }
    for (const [notifKey, notif] of this.#notifications) {
      if (cascadedIds.has(notif.messageId)) {
        this.#notifications.delete(notifKey);
      }
    }
    this.#realtime.recordMessageDeleted({
      orgId: ctx.orgId,
      conversationId,
      messageId,
      deletedAt: this.#now(),
    });
    return { deleted: true, messageId };
  }

  toggleReaction(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    messageId: MessageId,
    emoji: string,
  ): { readonly reacted: boolean; readonly reactions: readonly MessageReactionSummary[] } {
    this.#conversations.assertCanWriteConversation(ctx, conversationId);
    if (
      !this.#messages.has(this.#msgKey(ctx.orgId, conversationId, messageId))
      && !this.#realtime.hasMessage(ctx.orgId, conversationId, messageId)
    ) {
      throw new GatewayConversationError('not_found', `Message ${messageId} not found.`);
    }
    const cleanEmoji = emoji.trim();
    if (!cleanEmoji || cleanEmoji.length > 32) {
      throw new GatewayConversationError('invalid_params', 'Invalid reaction emoji.');
    }
    let reacted: boolean;
    if (this.#reactionStore) {
      reacted = this.#reactionStore.toggleMessageReaction({
        orgId: ctx.orgId,
        conversationId,
        messageId,
        userId: ctx.userId,
        emoji: cleanEmoji,
        createdAt: this.#now(),
      });
    } else {
      const key = `${ctx.orgId}::${conversationId}::${messageId}::${cleanEmoji}`;
      let users = this.#reactions.get(key);
      if (!users) {
        users = new Set();
        rememberBounded(this.#reactions, key, users, this.#maxTrackedReactionKeys);
      }
      if (users.has(ctx.userId)) {
        users.delete(ctx.userId);
        reacted = false;
      } else {
        users.add(ctx.userId);
        reacted = true;
      }
    }
    const reactions = this.listReactions(ctx, conversationId).filter((r) => r.messageId === messageId);
    this.#realtime.publishEvent({
      orgId: ctx.orgId,
      conversationId,
      type: 'reaction.updated',
      payload: {
        conversationId,
        messageId,
        emoji: cleanEmoji,
        userId: ctx.userId,
        reacted,
        reactions,
      },
    });
    return { reacted, reactions };
  }

  listReactions(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
  ): readonly MessageReactionSummary[] {
    this.#conversations.getConversation(ctx, conversationId);
    const counts = new Map<string, { messageId: MessageId; emoji: string; users: Set<string> }>();
    if (this.#reactionStore) {
      for (const row of this.#reactionStore.listMessageReactions(ctx.orgId, conversationId)) {
        const key = `${row.messageId}::${row.emoji}`;
        let entry = counts.get(key);
        if (!entry) {
          entry = { messageId: row.messageId, emoji: row.emoji, users: new Set() };
          counts.set(key, entry);
        }
        entry.users.add(row.userId);
      }
    } else {
      const prefix = `${ctx.orgId}::${conversationId}::`;
      for (const [key, users] of this.#reactions.entries()) {
        if (!key.startsWith(prefix) || users.size === 0) continue;
        const rest = key.slice(prefix.length);
        const sep = rest.indexOf('::');
        if (sep === -1) continue;
        const messageId = rest.slice(0, sep) as MessageId;
        const emoji = rest.slice(sep + 2);
        counts.set(`${messageId}::${emoji}`, { messageId, emoji, users: new Set(users) });
      }
    }
    const result: MessageReactionSummary[] = [];
    for (const entry of counts.values()) {
      if (entry.users.size === 0) continue;
      result.push({
        messageId: entry.messageId,
        emoji: entry.emoji,
        count: entry.users.size,
        reacted: entry.users.has(ctx.userId),
      });
    }
    return result;
  }

  assertThreadRoot(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    rootMessageId: MessageId,
  ): void {
    this.#conversations.getConversation(ctx, conversationId);
    if (this.#messages.has(this.#msgKey(ctx.orgId, conversationId, rootMessageId))) return;
    if (this.#realtime.hasMessage(ctx.orgId, conversationId, rootMessageId)) return;
    throw new GatewayConversationError(
      'not_found',
      `Thread root message ${rootMessageId} not found.`,
    );
  }

  #canReadConversation(
    orgId: OrgId,
    conversationId: ConversationId,
    userId: string,
  ): boolean {
    try {
      this.#conversations.getConversation(
        {
          orgId,
          userId: userId as UserId,
          orgRole: 'member',
          roles: [],
        },
        conversationId,
      );
      return true;
    } catch (error: unknown) {
      if (
        error instanceof GatewayConversationError
        && (error.code === 'forbidden' || error.code === 'not_found')
      ) {
        return false;
      }
      throw error;
    }
  }

  #msgKey(orgId: OrgId, conversationId: ConversationId, id: MessageId): string {
    return `${orgId}::${conversationId}::${id}`;
  }

  #followKey(
    orgId: OrgId,
    userId: UserId,
    conversationId: ConversationId,
    threadId: MessageId | null,
  ): string {
    return `${orgId}::${userId}::${conversationId}::${threadId ?? 'channel'}`;
  }
}
