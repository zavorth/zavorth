import { describe, expect, it } from '@jest/globals';
import type { MessageId, OrgId, UserId } from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  GatewayConversationError,
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../../src/domain/gateway/application/GatewayConversationService.js';
import {
  GatewayConversationRealtimeService,
  type ConversationRealtimeEvent,
} from '../../../../src/domain/gateway/application/GatewayConversationRealtimeService.js';
import { GatewayThreadPinFollowService } from '../../../../src/domain/gateway/application/GatewayThreadPinFollowService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';

function ctx(userId: string, orgId: string): ConversationAuthContext {
  return { userId: userId as UserId, orgId: orgId as OrgId, orgRole: 'member', roles: [] };
}

describe('Phase 4 — Threads, pins, follows, and mentions', () => {
  it('associates replies to root message, tracks independent thread reads, and preserves muted mention unreads', () => {
    let now = 100;
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:'), now: () => now });
    const realtime = new GatewayConversationRealtimeService(conv, () => now);
    const service = new GatewayThreadPinFollowService(conv, realtime, () => now);

    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');
    const channel = conv.createChannel(alice, { name: 'eng', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    const bobEvents: ConversationRealtimeEvent[] = [];
    const bobSub = realtime.connect(bob, (e) => bobEvents.push(e));
    realtime.subscribeChannel(bobSub, channel.id);

    // Bob mutes the channel.
    realtime.markChannelRead(bob, {
      conversationId: channel.id,
      lastReadMessageId: null,
      lastReadAt: 50,
      muted: true,
    });

    now = 200;
    service.registerMessage(alice, {
      id: 'root-1' as MessageId,
      conversationId: channel.id,
      body: 'Hey @bob check this',
      mentions: [
        { type: 'person', id: 'alice' },
        { type: 'person', id: 'bob' },
      ],
    });

    // Even with muted channel, mention keeps channel unread = 1, creates notification, and emits mention.created (not for self).
    expect(realtime.getUnreadCount(bob, channel.id)).toBe(1);
    expect(service.listMentionNotifications(bob, true)).toHaveLength(1);
    expect(service.listMentionNotifications(alice, true)).toHaveLength(0);
    expect(bobEvents.filter((e) => e.type === 'mention.created')).toHaveLength(1);

    // Bob follows thread and replies arrive.
    service.follow(bob, channel.id, 'root-1' as MessageId);
    now = 300;
    service.registerMessage(alice, {
      id: 'reply-1' as MessageId,
      conversationId: channel.id,
      rootMessageId: 'root-1' as MessageId,
      body: 'Reply one',
    });

    const followed = service.listFollowedThreads(bob);
    expect(followed).toHaveLength(1);
    expect(followed[0]?.unreadCount).toBe(1);

    // Reading the thread clears thread unread without touching channel read.
    realtime.markThreadRead(bob, {
      conversationId: channel.id,
      threadId: 'root-1' as MessageId,
      lastReadMessageId: 'reply-1' as MessageId,
      lastReadAt: 300,
    });
    expect(service.listFollowedThreads(bob)[0]?.unreadCount).toBe(0);
    expect(realtime.getUnreadCount(bob, channel.id)).toBe(1);
  });

  it('enforces authorization on pins/unpins and prevents duplicate pin events', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const service = new GatewayThreadPinFollowService(conv, realtime);

    const alice = ctx('alice', 'org-a');
    const outsider = ctx('outsider', 'org-a');
    const channel = conv.createChannel(alice, { name: 'priv', visibility: 'private' });

    const events: ConversationRealtimeEvent[] = [];
    const sub = realtime.connect(alice, (e) => events.push(e));
    realtime.subscribeChannel(sub, channel.id);

    service.registerMessage(alice, {
      id: 'm-1' as MessageId,
      conversationId: channel.id,
      body: 'Important',
    });

    expect(() => service.pinMessage(outsider, channel.id, 'm-1' as MessageId)).toThrow(GatewayConversationError);

    service.pinMessage(alice, channel.id, 'm-1' as MessageId);
    service.pinMessage(alice, channel.id, 'm-1' as MessageId); // idempotent, no duplicate event
    expect(events.filter((e) => e.type === 'pin.added')).toHaveLength(1);
    expect(service.listPins(alice, channel.id)).toHaveLength(1);

    service.unpinMessage(alice, channel.id, 'm-1' as MessageId);
    expect(service.listPins(alice, channel.id)).toHaveLength(0);
    expect(events.filter((e) => e.type === 'pin.removed')).toHaveLength(1);
  });
});
