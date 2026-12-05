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
}

export class GatewayThreadPinFollowService {
  readonly #conversations: GatewayConversationService;
  readonly #realtime: GatewayConversationRealtimeService;
  readonly #now: () => number;
  readonly #reactionStore?: ThreadPinFollowPersistencePort;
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
  ) {
    this.#conversations = conversations;
    this.#realtime = realtime;
    this.#now = now;
    this.#reactionStore = reactionStore;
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
    this.#conversations.getConversation(ctx, input.conversationId);
    const key = this.#msgKey(ctx.orgId, input.conversationId, input.id);
    const existing = this.#messages.get(key);
    if (existing) return existing;

    const rootMessageId = input.rootMessageId ?? null;
    if (rootMessageId) {
      const root = this.#messages.get(this.#msgKey(ctx.orgId, input.conversationId, rootMessageId));
      if (!root) {
        throw new GatewayConversationError('not_found', `Thread root message ${rootMessageId} not found.`);
      }
      if (root.rootMessageId !== null) {
        throw new GatewayConversationError('invalid_params', 'Nested threads are not allowed.');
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
    this.#messages.set(key, record);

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
      this.#notifications.set(notif.id, notif);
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
      });
    }

    return record;
  }

  listConversationMessages(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
  ): readonly ThreadMessage[] {
    this.#conversations.getConversation(ctx, conversationId);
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
    const results: ThreadMessage[] = [];
    for (const msg of this.#messages.values()) {
      if (msg.orgId !== ctx.orgId || msg.conversationId !== conversationId) continue;
      if (msg.rootMessageId === rootMessageId) results.push(msg);
    }
    return results.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  pinMessage(ctx: ConversationAuthContext, conversationId: ConversationId, messageId: MessageId): PinRecord {
    this.#conversations.getConversation(ctx, conversationId);
    const msg = this.#messages.get(this.#msgKey(ctx.orgId, conversationId, messageId));
    if (!msg) {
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
    this.#pins.set(key, pin);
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
    this.#conversations.getConversation(ctx, conversationId);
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
    this.#follows.set(key, record);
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
      const unreadCount = this.#realtime.getThreadUnreadCount(ctx, follow.conversationId, follow.threadId);
      results.push({ ...follow, unreadCount });
    }
    return results;
  }

  listMentionNotifications(ctx: ConversationAuthContext, unreadOnly = false): readonly MentionNotification[] {
    if (this.#reactionStore?.listMentionNotifications) {
      return this.#reactionStore.listMentionNotifications(ctx.orgId, ctx.userId, unreadOnly);
    }
    const results: MentionNotification[] = [];
    for (const notif of this.#notifications.values()) {
      if (notif.orgId !== ctx.orgId || notif.userId !== ctx.userId) continue;
      if (unreadOnly && notif.read) continue;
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
      this.#notifications.set(notificationId, { ...existing, read: true });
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
    const key = this.#msgKey(ctx.orgId, conversationId, messageId);
    const existing = this.#messages.get(key);
    if (!existing) {
      throw new GatewayConversationError('not_found', `Message ${messageId} not found.`);
    }
    const isAdmin = ctx.orgRole === 'owner' || ctx.orgRole === 'admin';
    if (!isAdmin && !(existing.authorType === 'person' && existing.authorId === ctx.userId)) {
      throw new GatewayConversationError('forbidden', 'Only the message author or an admin can edit this message.');
    }
    const updated: ThreadMessage = {
      ...existing,
      body: cleanBody,
      updatedAt: this.#now(),
    };
    this.#messages.set(key, updated);
    this.#realtime.publishEvent({
      orgId: ctx.orgId,
      conversationId,
      type: 'message.updated',
      payload: {
        messageId: updated.id,
        body: updated.body,
        updatedAt: updated.updatedAt,
      },
    });
    return updated;
  }

  deleteMessage(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    messageId: MessageId,
  ): { readonly deleted: boolean; readonly messageId: MessageId } {
    this.#conversations.getConversation(ctx, conversationId);
    const key = this.#msgKey(ctx.orgId, conversationId, messageId);
    const existing = this.#messages.get(key);
    if (!existing) {
      throw new GatewayConversationError('not_found', `Message ${messageId} not found.`);
    }
    const isAdmin = ctx.orgRole === 'owner' || ctx.orgRole === 'admin';
    if (!isAdmin && !(existing.authorType === 'person' && existing.authorId === ctx.userId)) {
      throw new GatewayConversationError('forbidden', 'Only the message author or an admin can delete this message.');
    }
    this.#messages.delete(key);
    this.#pins.delete(`${ctx.orgId}::${conversationId}::${messageId}`);
    this.#reactionStore?.deletePin?.(ctx.orgId, conversationId, messageId);
    this.#realtime.publishEvent({
      orgId: ctx.orgId,
      conversationId,
      type: 'message.deleted',
      payload: {
        messageId,
      },
    });
    return { deleted: true, messageId };
  }

  toggleReaction(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    messageId: MessageId,
    emoji: string,
  ): { readonly reacted: boolean; readonly reactions: readonly MessageReactionSummary[] } {
    this.#conversations.getConversation(ctx, conversationId);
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
        this.#reactions.set(key, users);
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
