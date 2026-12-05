import type {
  ConversationId,
  ConversationPersistencePort,
  MessageId,
  OrgId,
  PresenceStatus,
  UserId,
} from '@zavorth/gateway-client-core';
import type { OutboxRecoveryService } from '../conversation/OutboxRecoveryService.js';

export interface RealtimeTransportEvent {
  readonly id: string;
  readonly seq: number;
  readonly orgId: OrgId;
  readonly conversationId?: ConversationId;
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
}

export interface RealtimeTransportPort {
  connect(handlers: {
    readonly onOpen: () => void;
    readonly onClose: () => void;
    readonly onReady?: (payload: { readonly orgId?: OrgId; readonly userId?: UserId }) => void;
    readonly onEvent: (event: RealtimeTransportEvent) => void;
    readonly onResume: (
      events: readonly RealtimeTransportEvent[],
      cursor: number,
      truncated: boolean,
    ) => void;
  }): void;
  disconnect(): void;
  send(frame: Record<string, unknown>): void;
}

export interface RealtimeClientOptions {
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly transport: RealtimeTransportPort;
  readonly persistence?: Pick<
    ConversationPersistencePort,
    'upsertPresence' | 'upsertChannelReads' | 'upsertThreadReads'
  >;
  readonly outboxRecovery?: Pick<OutboxRecoveryService, 'recoverPending'>;
  /**
   * Invoked when the host reports that the resume cursor predates retained
   * events. Consumers must reload authoritative state for the conversation
   * plane; replay alone cannot reconstruct the gap.
   */
  readonly onResyncRequired?: (info: { readonly cursor: number }) => void;
}

export interface RealtimeReactionEntry {
  readonly emoji: string;
  readonly count: number;
  readonly reacted: boolean;
}

export interface RealtimeUpdatedMessage {
  readonly body: string;
  readonly updatedAt: number;
}

export interface RealtimeSnapshotState {
  readonly connected: boolean;
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly lastSeq: number;
  readonly presenceBySubject: ReadonlyMap<string, { readonly status: PresenceStatus; readonly updatedAt: number }>;
  readonly typingByConversation: ReadonlyMap<ConversationId, readonly string[]>;
  readonly unreadByConversation: ReadonlyMap<ConversationId, number>;
  readonly unreadByThread: ReadonlyMap<string, number>;
  readonly mentionNotifications: readonly Readonly<Record<string, unknown>>[];
  readonly approvalEventsByConversation: ReadonlyMap<ConversationId, readonly Readonly<Record<string, unknown>>[]>;
  readonly reactionsByMessage: ReadonlyMap<string, readonly RealtimeReactionEntry[]>;
  readonly updatedMessages: ReadonlyMap<string, RealtimeUpdatedMessage>;
  readonly deletedMessageIds: ReadonlySet<string>;
}

export function threadUnreadKey(conversationId: ConversationId, threadId: MessageId): string {
  return `${conversationId}::${threadId}`;
}

/**
 * Authoritative decision state per decision event type.
 *
 * The gateway publishes the state transition carried by the event type, so an
 * event without a `state` payload still describes a known state. `decision.updated`
 * is intentionally absent: it carries the state in its payload when it changes.
 */
const DECISION_STATE_BY_EVENT_TYPE: Readonly<Record<string, string>> = {
  'decision.requested': 'pending',
  'decision.answered': 'answered',
  'decision.executing': 'executing',
  'decision.completed': 'completed',
  'decision.failed': 'failed',
  'decision.uncertain': 'uncertain',
  'decision.expired': 'expired',
  'decision.cancelled': 'cancelled',
};

/**
 * Renderer/Desktop realtime client that deduplicates events by id/seq,
 * prevents stale out-of-order overwrites, reconciles local cache with the
 * authoritative server, and triggers outbox recovery on reconnect.
 */
export class RealtimeClient {
  #orgId: OrgId;
  #userId: UserId;
  readonly #transport: RealtimeTransportPort;
  readonly #persistence?: RealtimeClientOptions['persistence'];
  readonly #outboxRecovery?: RealtimeClientOptions['outboxRecovery'];
  readonly #onResyncRequired?: RealtimeClientOptions['onResyncRequired'];
  readonly #seenEventIds = new Set<string>();
  readonly #subscribedChannels = new Set<ConversationId>();
  readonly #presenceBySubject = new Map<string, { status: PresenceStatus; updatedAt: number }>();
  readonly #typingByConversation = new Map<ConversationId, Set<string>>();
  readonly #unreadByConversation = new Map<ConversationId, number>();
  readonly #unreadByThread = new Map<string, number>();
  readonly #mentionNotifications = new Map<string, Readonly<Record<string, unknown>>>();
  readonly #approvalEventsByConversation = new Map<ConversationId, Map<string, Record<string, unknown>>>();
  readonly #reactionsByMessage = new Map<string, readonly RealtimeReactionEntry[]>();
  readonly #updatedMessages = new Map<string, RealtimeUpdatedMessage>();
  readonly #deletedMessageIds = new Set<string>();
  readonly #listeners = new Set<(state: RealtimeSnapshotState) => void>();
  #connected = false;
  #lastSeq = 0;

  constructor(options: RealtimeClientOptions) {
    this.#orgId = options.orgId;
    this.#userId = options.userId;
    this.#transport = options.transport;
    this.#persistence = options.persistence;
    this.#outboxRecovery = options.outboxRecovery;
    this.#onResyncRequired = options.onResyncRequired;
  }

  get state(): RealtimeSnapshotState {
    const typing = new Map<ConversationId, readonly string[]>();
    for (const [id, set] of this.#typingByConversation.entries()) {
      typing.set(id, [...set]);
    }
    const approvals = new Map<ConversationId, readonly Readonly<Record<string, unknown>>[]>();
    for (const [id, byApprovalId] of this.#approvalEventsByConversation.entries()) {
      approvals.set(id, [...byApprovalId.values()]);
    }
    return {
      connected: this.#connected,
      orgId: this.#orgId,
      userId: this.#userId,
      lastSeq: this.#lastSeq,
      presenceBySubject: new Map(this.#presenceBySubject),
      typingByConversation: typing,
      unreadByConversation: new Map(this.#unreadByConversation),
      unreadByThread: new Map(this.#unreadByThread),
      mentionNotifications: [...this.#mentionNotifications.values()],
      approvalEventsByConversation: approvals,
      reactionsByMessage: new Map(this.#reactionsByMessage),
      updatedMessages: new Map(this.#updatedMessages),
      deletedMessageIds: new Set(this.#deletedMessageIds),
    };
  }

  subscribeListener(listener: (state: RealtimeSnapshotState) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  setIdentity(orgId?: OrgId, userId?: UserId): void {
    const nextOrgId = orgId ?? this.#orgId;
    const nextUserId = userId ?? this.#userId;
    const orgChanged = nextOrgId !== this.#orgId;
    if (!orgChanged && nextUserId === this.#userId) {
      return;
    }
    this.#orgId = nextOrgId;
    this.#userId = nextUserId;
    if (orgChanged && this.#connected) {
      void this.#outboxRecovery?.recoverPending(this.#orgId);
    }
    this.#emit();
  }

  connect(): void {
    this.#transport.connect({
      onOpen: () => {
        this.#connected = true;
        this.#transport.send({ type: 'resume', sinceSeq: this.#lastSeq });
        for (const conversationId of this.#subscribedChannels) {
          this.#transport.send({ type: 'subscribe', conversationId });
        }
        void this.#outboxRecovery?.recoverPending(this.#orgId);
        this.#emit();
      },
      onClose: () => {
        this.#connected = false;
        this.#emit();
      },
      onReady: (payload) => {
        this.setIdentity(payload.orgId, payload.userId);
      },
      onEvent: (event) => {
        void this.applyEvent(event);
      },
      onResume: (events, cursor, truncated) => {
        void this.#applyResume(events, cursor, truncated);
      },
    });
  }

  disconnect(): void {
    this.#transport.disconnect();
    this.#connected = false;
    this.#emit();
  }

  subscribeChannel(conversationId: ConversationId): void {
    this.#subscribedChannels.add(conversationId);
    this.#transport.send({ type: 'subscribe', conversationId });
  }

  setUnreadCount(conversationId: ConversationId, count: number): void {
    this.#unreadByConversation.set(conversationId, Math.max(0, count));
    this.#emit();
  }

  setThreadUnreadCount(conversationId: ConversationId, threadId: MessageId, count: number): void {
    this.#unreadByThread.set(threadUnreadKey(conversationId, threadId), Math.max(0, count));
    this.#emit();
  }

  async #applyResume(
    events: readonly RealtimeTransportEvent[],
    cursor: number,
    truncated: boolean,
  ): Promise<void> {
    if (truncated) {
      // The host dropped events before this cursor. Replayed events still apply,
      // but consumers must reload authoritative state for the missing window.
      this.#lastSeq = 0;
      this.#onResyncRequired?.({ cursor });
    }
    for (const event of events) {
      await this.applyEvent(event);
    }
    if (cursor > this.#lastSeq) {
      this.#lastSeq = cursor;
      this.#transport.send({ type: 'ack', seq: cursor });
    }
  }

  async applyEvent(event: RealtimeTransportEvent): Promise<boolean> {
    if (event.orgId !== this.#orgId) return false;
    if (this.#seenEventIds.has(event.id)) return false;
    this.#seenEventIds.add(event.id);
    if (event.seq > this.#lastSeq) {
      this.#lastSeq = event.seq;
    }

    if (event.type === 'presence.changed') {
      const subjectType = event.payload.subjectType === 'agent' ? 'agent' : 'person';
      const subjectId = String(event.payload.subjectId ?? '');
      const status = String(event.payload.status ?? 'offline') as PresenceStatus;
      const lastSeenAt = Number(event.payload.lastSeenAt ?? event.createdAt);
      const key = `${subjectType}:${subjectId}`;
      const current = this.#presenceBySubject.get(key);
      // Late events never overwrite newer presence state.
      if (!current || event.createdAt >= current.updatedAt) {
        this.#presenceBySubject.set(key, { status, updatedAt: event.createdAt });
        await this.#persistence?.upsertPresence({
          orgId: this.#orgId,
          subject: { type: subjectType, id: subjectId },
          status,
          lastSeenAt,
          updatedAt: event.createdAt,
        });
      }
    } else if ((event.type === 'typing.start' || event.type === 'typing.stop') && event.conversationId) {
      const subjectId = String(event.payload.subjectId ?? '');
      const set = this.#typingByConversation.get(event.conversationId) ?? new Set<string>();
      if (event.type === 'typing.start') set.add(subjectId);
      else set.delete(subjectId);
      this.#typingByConversation.set(event.conversationId, set);
    } else if (event.type === 'message.read' && event.conversationId) {
      const readUserId = String(event.payload.userId ?? '') as UserId;
      if (readUserId === this.#userId) {
        this.#unreadByConversation.set(event.conversationId, 0);
      }
      await this.#persistence?.upsertChannelReads({
        orgId: this.#orgId,
        channelId: event.conversationId,
        userId: readUserId,
        lastReadMessageId: (event.payload.lastReadMessageId as MessageId | null) ?? null,
        lastReadAt: Number(event.payload.lastReadAt ?? event.createdAt),
        muted: Boolean(event.payload.muted),
        updatedAt: event.createdAt,
      });
    } else if (event.type === 'thread.read' && event.conversationId) {
      const threadId = String(event.payload.threadId ?? '') as MessageId;
      const readUserId = String(event.payload.userId ?? '') as UserId;
      if (threadId) {
        if (readUserId === this.#userId) {
          this.#unreadByThread.set(threadUnreadKey(event.conversationId, threadId), 0);
        }
        await this.#persistence?.upsertThreadReads({
          orgId: this.#orgId,
          channelId: event.conversationId,
          threadId,
          userId: readUserId,
          lastReadMessageId: (event.payload.lastReadMessageId as MessageId | null) ?? null,
          lastReadAt: Number(event.payload.lastReadAt ?? event.createdAt),
          updatedAt: event.createdAt,
        });
      }
    } else if (event.type === 'message.created' && event.conversationId) {
      const authorId = String(event.payload.authorId ?? '');
      const authorType = String(event.payload.authorType ?? 'person');
      const threadId =
        typeof event.payload.threadId === 'string' && event.payload.threadId.length > 0
          ? (event.payload.threadId as MessageId)
          : null;
      if (!(authorType === 'person' && authorId === this.#userId)) {
        if (threadId) {
          const key = threadUnreadKey(event.conversationId, threadId);
          const current = this.#unreadByThread.get(key) ?? 0;
          this.#unreadByThread.set(key, current + 1);
        } else {
          const current = this.#unreadByConversation.get(event.conversationId) ?? 0;
          this.#unreadByConversation.set(event.conversationId, current + 1);
        }
      }
    } else if (event.type === 'mention.created' && event.conversationId) {
      const targetUserId = String(event.payload.userId ?? '');
      const notificationId = String(event.payload.notificationId ?? '');
      if (notificationId && targetUserId === this.#userId) {
        this.#mentionNotifications.set(notificationId, {
          ...event.payload,
          id: notificationId,
          orgId: event.orgId,
          conversationId: event.conversationId,
          createdAt: event.createdAt,
        });
      }
    } else if (event.type === 'reaction.updated' && event.conversationId) {
      const messageId = String(event.payload.messageId ?? '');
      const rawReactions = event.payload.reactions;
      if (messageId && Array.isArray(rawReactions)) {
        const parsed: RealtimeReactionEntry[] = [];
        for (const item of rawReactions) {
          if (!item || typeof item !== 'object') continue;
          const record = item as Record<string, unknown>;
          const emoji = String(record.emoji ?? '').trim();
          const count = Number(record.count ?? 0);
          if (!emoji || !Number.isFinite(count) || count <= 0) continue;
          const userIds = Array.isArray(record.userIds) ? record.userIds.map((u) => String(u)) : [];
          const reacted = typeof record.reacted === 'boolean' ? record.reacted : userIds.includes(this.#userId);
          parsed.push({ emoji, count, reacted });
        }
        this.#reactionsByMessage.set(`${event.conversationId}::${messageId}`, parsed);
      }
    } else if (event.type === 'message.updated' && event.conversationId) {
      const messageId = String(event.payload.messageId ?? '');
      const body = typeof event.payload.body === 'string' ? event.payload.body : '';
      const updatedAt = Number(event.payload.updatedAt ?? event.createdAt);
      if (messageId && body) {
        this.#updatedMessages.set(`${event.conversationId}::${messageId}`, { body, updatedAt });
      }
    } else if (event.type === 'message.deleted' && event.conversationId) {
      const messageId = String(event.payload.messageId ?? '');
      if (messageId) {
        this.#deletedMessageIds.add(`${event.conversationId}::${messageId}`);
      }
    } else if (
      (event.type === 'approval.requested' || event.type === 'approval.decided') &&
      event.conversationId
    ) {
      const approvalId = String(event.payload.approvalId ?? event.payload.id ?? '');
      if (approvalId) {
        const byId = this.#approvalEventsByConversation.get(event.conversationId) ?? new Map();
        const previous = byId.get(approvalId) ?? {};
        byId.set(approvalId, {
          ...previous,
          ...event.payload,
          id: approvalId,
          orgId: event.orgId,
          conversationId: event.conversationId,
          status:
            event.type === 'approval.requested'
              ? (event.payload.status ?? 'pending')
              : (event.payload.status ?? previous.status ?? 'approved'),
          ...(event.type === 'approval.requested' && previous.requestedAt === undefined
            ? { requestedAt: event.createdAt }
            : {}),
          ...(event.type === 'approval.decided' && previous.decidedAt === undefined
            ? { decidedAt: event.createdAt }
            : {}),
        });
        this.#approvalEventsByConversation.set(event.conversationId, byId);
      }
    } else if (
      event.type.startsWith('decision.') &&
      event.conversationId &&
      event.payload.conversationApproval === true
    ) {
      const decisionId = String(event.payload.decisionId ?? event.payload.id ?? '');
      if (decisionId) {
        const byId = this.#approvalEventsByConversation.get(event.conversationId) ?? new Map();
        const previous = byId.get(decisionId) ?? {};
        const payloadState = typeof event.payload.state === 'string' ? event.payload.state : null;
        const previousState =
          typeof previous.decisionState === 'string' ? previous.decisionState : null;
        // The event type already describes the transition it represents: an
        // `decision.answered` event without a state payload still leaves the
        // pending state, which would keep the card waiting for an answer that
        // already happened.
        const stateFromEventType = DECISION_STATE_BY_EVENT_TYPE[event.type] ?? null;
        const stateFromEvent = payloadState ?? stateFromEventType ?? previousState ?? 'pending';
        const status =
          stateFromEvent === 'denied' || stateFromEvent === 'cancelled'
            ? 'rejected'
            : stateFromEvent === 'expired'
              ? 'expired'
              : stateFromEvent === 'answered' ||
                  stateFromEvent === 'executing' ||
                  stateFromEvent === 'completed' ||
                  stateFromEvent === 'failed' ||
                  stateFromEvent === 'uncertain'
                ? 'approved'
                : 'pending';
        const executionStatus =
          stateFromEvent === 'completed'
            ? 'succeeded'
            : stateFromEvent === 'failed'
              ? 'failed'
              : stateFromEvent === 'uncertain'
                ? 'unknown'
                : stateFromEvent === 'executing'
                  ? 'executing'
                  : previous.executionStatus;
        byId.set(decisionId, {
          ...previous,
          ...event.payload,
          id: decisionId,
          orgId: event.orgId,
          conversationId: event.conversationId,
          source: 'decision',
          state: stateFromEvent,
          status,
          decisionState: stateFromEvent,
          humanWaiting: stateFromEvent === 'pending' || stateFromEvent === 'draft',
          updatedAt: event.createdAt,
          ...(event.type === 'decision.requested' && previous.requestedAt === undefined
            ? { requestedAt: event.createdAt }
            : {}),
          ...(executionStatus ? { executionStatus } : {}),
          ...(typeof event.payload.error === 'string'
            ? { executionError: event.payload.error }
            : {}),
        });
        this.#approvalEventsByConversation.set(event.conversationId, byId);
      }
    }

    this.#emit();
    return true;
  }

  #emit(): void {
    const snapshot = this.state;
    for (const listener of this.#listeners) {
      listener(snapshot);
    }
  }
}
