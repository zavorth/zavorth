import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

  it('hydrates thread messages, pins, follows, and mentions from SQLite after a restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-thread-restart-'));
    const dbPath = path.join(dir, 'threads.sqlite');
    try {
      const store1 = new SqliteGatewayConversationStore(dbPath);
      const conv1 = new GatewayConversationService({ store: store1 });
      const realtime1 = new GatewayConversationRealtimeService(conv1, { persistence: store1 });
      const service1 = new GatewayThreadPinFollowService(conv1, realtime1, () => 100, store1);
      const alice = ctx('alice', 'org-a');
      const bob = ctx('bob', 'org-a');
      const channel = conv1.createChannel(alice, { name: 'durable-thread', visibility: 'public' });
      conv1.joinConversation(bob, channel.id);

      service1.registerMessage(alice, {
        id: 'root-1' as MessageId,
        conversationId: channel.id,
        body: 'root body',
        mentions: [{ type: 'person', id: 'bob' }],
      });
      service1.registerMessage(alice, {
        id: 'reply-1' as MessageId,
        conversationId: channel.id,
        rootMessageId: 'root-1' as MessageId,
        body: 'reply body',
      });
      service1.updateMessage(alice, channel.id, 'root-1' as MessageId, 'root edited');
      service1.pinMessage(alice, channel.id, 'root-1' as MessageId);
      service1.follow(bob, channel.id, 'root-1' as MessageId);
      store1.close();

      const store2 = new SqliteGatewayConversationStore(dbPath);
      const conv2 = new GatewayConversationService({ store: store2 });
      const realtime2 = new GatewayConversationRealtimeService(conv2, { persistence: store2 });
      const service2 = new GatewayThreadPinFollowService(conv2, realtime2, () => 200, store2);

      expect(service2.listConversationMessages(alice, channel.id).map((m) => m.id)).toEqual(['root-1']);
      expect(service2.listConversationMessages(alice, channel.id)[0]?.body).toBe('root edited');
      expect(service2.listThreadMessages(alice, channel.id, 'root-1' as MessageId).map((m) => m.id))
        .toEqual(['reply-1']);
      expect(service2.listPins(alice, channel.id)).toHaveLength(1);
      expect(service2.listFollowedThreads(bob)).toHaveLength(1);
      expect(service2.listMentionNotifications(bob, true)).toHaveLength(1);
      expect(realtime2.hasMessage(alice.orgId, channel.id, 'root-1' as MessageId)).toBe(true);
      store2.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('delivers mention.created only to the mentioned user', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const service = new GatewayThreadPinFollowService(conv, realtime);

    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');
    const carol = ctx('carol', 'org-a');
    const channel = conv.createChannel(alice, { name: 'mentions', visibility: 'public' });
    conv.joinConversation(bob, channel.id);
    conv.joinConversation(carol, channel.id);

    const bobEvents: ConversationRealtimeEvent[] = [];
    const carolEvents: ConversationRealtimeEvent[] = [];
    realtime.subscribeChannel(realtime.connect(bob, (e) => bobEvents.push(e)), channel.id);
    realtime.subscribeChannel(realtime.connect(carol, (e) => carolEvents.push(e)), channel.id);

    service.registerMessage(alice, {
      id: 'root-1' as MessageId,
      conversationId: channel.id,
      body: 'ping @bob',
      mentions: [{ type: 'person', id: 'bob' }],
    });

    expect(bobEvents.filter((e) => e.type === 'mention.created')).toHaveLength(1);
    expect(carolEvents.filter((e) => e.type === 'mention.created')).toHaveLength(0);
    expect(realtime.resumeFromCursor(bob, 'device', 0).events
      .filter((e) => e.type === 'mention.created')).toHaveLength(1);
    expect(realtime.resumeFromCursor(carol, 'device', 0).events
      .filter((e) => e.type === 'mention.created')).toHaveLength(0);
  });

  it('cascades root deletion through replies, reactions, pins, follows, and mentions', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const service = new GatewayThreadPinFollowService(conv, realtime);

    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');
    const channel = conv.createChannel(alice, { name: 'cascade', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    const events: ConversationRealtimeEvent[] = [];
    realtime.subscribeChannel(realtime.connect(alice, (e) => events.push(e)), channel.id);

    service.registerMessage(alice, {
      id: 'root-1' as MessageId,
      conversationId: channel.id,
      body: 'root',
    });
    service.registerMessage(bob, {
      id: 'reply-1' as MessageId,
      conversationId: channel.id,
      rootMessageId: 'root-1' as MessageId,
      body: 'reply @alice',
      mentions: [{ type: 'person', id: 'alice' }],
    });
    service.toggleReaction(bob, channel.id, 'reply-1' as MessageId, '👍');
    service.pinMessage(alice, channel.id, 'reply-1' as MessageId);
    service.follow(bob, channel.id, 'root-1' as MessageId);
    expect(service.listMentionNotifications(alice, true)).toHaveLength(1);

    service.deleteMessage(alice, channel.id, 'root-1' as MessageId);

    expect(service.listThreadMessages(alice, channel.id, 'root-1' as MessageId)).toHaveLength(0);
    expect(service.listConversationMessages(alice, channel.id)).toHaveLength(0);
    expect(service.listPins(alice, channel.id)).toHaveLength(0);
    expect(service.listFollowedThreads(bob)).toHaveLength(0);
    expect(service.listMentionNotifications(alice, true)).toHaveLength(0);
    expect(service.listReactions(alice, channel.id)).toHaveLength(0);
    expect(events.filter((e) => e.type === 'message.deleted').map((e) => e.payload.messageId))
      .toEqual(expect.arrayContaining(['root-1', 'reply-1']));
  });

  it('lets channel moderators edit and delete messages they do not own', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const service = new GatewayThreadPinFollowService(conv, realtime);

    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');
    const channel = conv.createChannel(alice, { name: 'moderation', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    service.registerMessage(bob, {
      id: 'bob-root' as MessageId,
      conversationId: channel.id,
      body: 'bob message',
    });
    service.registerMessage(bob, {
      id: 'bob-reply' as MessageId,
      conversationId: channel.id,
      rootMessageId: 'bob-root' as MessageId,
      body: 'bob reply',
    });

    expect(() => service.updateMessage(bob, channel.id, 'bob-root' as MessageId, 'edited')).not.toThrow();
    expect(() => service.updateMessage(alice, channel.id, 'bob-root' as MessageId, 'moderated')).not.toThrow();
    expect(service.listConversationMessages(alice, channel.id)[0]?.body).toBe('moderated');

    const carol = ctx('carol', 'org-a');
    conv.joinConversation(carol, channel.id);
    expect(() => service.updateMessage(carol, channel.id, 'bob-reply' as MessageId, 'nope'))
      .toThrow(GatewayConversationError);
    expect(() => service.deleteMessage(carol, channel.id, 'bob-reply' as MessageId))
      .toThrow(GatewayConversationError);

    expect(() => service.deleteMessage(alice, channel.id, 'bob-reply' as MessageId)).not.toThrow();
  });

  it('keeps the in-memory projection bounded and reloads evicted messages from SQLite', () => {
    const store = new SqliteGatewayConversationStore(':memory:');
    const conv = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(conv);
    const service = new GatewayThreadPinFollowService(conv, realtime, () => 100, store, {
      maxTrackedMessages: 1,
      maxTrackedPins: 1,
      maxTrackedFollows: 1,
      maxTrackedMentions: 1,
      maxTrackedReactionKeys: 1,
    });
    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');
    const channel = conv.createChannel(alice, { name: 'bounded-cache', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    service.registerMessage(alice, {
      id: 'm-1' as MessageId,
      conversationId: channel.id,
      body: 'one',
      mentions: [{ type: 'person', id: 'bob' }],
    });
    service.registerMessage(alice, {
      id: 'm-2' as MessageId,
      conversationId: channel.id,
      body: 'two',
    });
    service.registerMessage(alice, {
      id: 'm-3' as MessageId,
      conversationId: channel.id,
      body: 'three',
    });
    service.pinMessage(alice, channel.id, 'm-1' as MessageId);
    service.follow(bob, channel.id, 'm-1' as MessageId);
    service.toggleReaction(bob, channel.id, 'm-2' as MessageId, '👍');

    // Store-backed reads never depend on what the bounded cache still holds.
    expect(service.listConversationMessages(alice, channel.id).map((m) => m.id))
      .toEqual(['m-1', 'm-2', 'm-3']);
    expect(service.listPins(alice, channel.id)).toHaveLength(1);
    expect(service.listFollowedThreads(bob)).toHaveLength(1);
    expect(service.listMentionNotifications(bob, true)).toHaveLength(1);
    expect(service.listReactions(alice, channel.id)).toHaveLength(1);

    // An evicted message is reloaded from SQLite before the authorization and
    // mutation checks run, so moderation never fails just because of the cap.
    expect(service.updateMessage(alice, channel.id, 'm-1' as MessageId, 'one edited').body)
      .toBe('one edited');
    expect(service.listConversationMessages(alice, channel.id).map((m) => m.body))
      .toEqual(['one edited', 'two', 'three']);
  });
});
