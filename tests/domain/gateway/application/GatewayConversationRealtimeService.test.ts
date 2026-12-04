import * as http from 'node:http';
import { describe, expect, it } from '@jest/globals';
import WebSocket from 'ws';
import type {
  MessageId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../../src/domain/gateway/application/GatewayConversationService.js';
import {
  GatewayConversationRealtimeService,
  type ConversationRealtimeEvent,
} from '../../../../src/domain/gateway/application/GatewayConversationRealtimeService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';
import { createConversationRealtimeSocketServer } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/conversationRealtimeSocket.js';

function ctx(userId: string, orgId: string): ConversationAuthContext {
  return {
    userId: userId as UserId,
    orgId: orgId as OrgId,
    orgRole: 'member',
    roles: [],
  };
}

describe('Phase 3 — Realtime, presence, reads, and device sync', () => {
  it('delivers events to two authorized clients in the same org and isolates other orgs', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');
    const mallory = ctx('mallory', 'org-b');

    const channel = conv.createChannel(alice, { name: 'general', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    const aliceEvents: ConversationRealtimeEvent[] = [];
    const bobEvents: ConversationRealtimeEvent[] = [];
    const malloryEvents: ConversationRealtimeEvent[] = [];

    const subAlice = realtime.connect(alice, (e) => aliceEvents.push(e));
    const subBob = realtime.connect(bob, (e) => bobEvents.push(e));
    const subMallory = realtime.connect(mallory, (e) => malloryEvents.push(e));

    realtime.subscribeChannel(subAlice, channel.id);
    realtime.subscribeChannel(subBob, channel.id);
    expect(() => realtime.subscribeChannel(subMallory, channel.id)).toThrow();

    realtime.recordMessageCreated({
      id: 'msg-1' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: null,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 100,
    });

    expect(aliceEvents).toHaveLength(1);
    expect(bobEvents).toHaveLength(1);
    expect(aliceEvents[0]?.id).toBe(bobEvents[0]?.id);
    expect(malloryEvents).toHaveLength(0);
  });

  it('replays missed events on reconnect by device cursor without leaking unauthorized channels', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');

    const pub = conv.createChannel(alice, { name: 'pub', visibility: 'public' });
    const priv = conv.createChannel(alice, { name: 'priv', visibility: 'private' });

    const initial = realtime.resumeFromCursor(bob, 'laptop-1', 0);
    expect(initial.events).toEqual([]);

    realtime.recordMessageCreated({
      id: 'm-pub' as MessageId,
      orgId: alice.orgId,
      conversationId: pub.id,
      threadId: null,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 100,
    });
    realtime.recordMessageCreated({
      id: 'm-priv' as MessageId,
      orgId: alice.orgId,
      conversationId: priv.id,
      threadId: null,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 101,
    });

    const resumed = realtime.resumeFromCursor(bob, 'laptop-1');
    expect(resumed.events.map((e) => e.payload.messageId)).toEqual(['m-pub']);

    // Second resume with no new events returns empty (no duplicate replay).
    expect(realtime.resumeFromCursor(bob, 'laptop-1').events).toEqual([]);
  });

  it('filters directed events out of replay for users outside targetUserIds', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');
    const channel = conv.createChannel(alice, { name: 'directed', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    realtime.publishEvent({
      orgId: alice.orgId,
      conversationId: channel.id,
      type: 'mention.created',
      payload: { messageId: 'm-mention' },
      targetUserIds: [alice.userId],
    });
    realtime.recordMessageCreated({
      id: 'm-broadcast' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: null,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 100,
    });

    expect(realtime.resumeFromCursor(bob, 'bob-device', 0).events.map((e) => e.type))
      .toEqual(['message.created']);
    expect(realtime.resumeFromCursor(alice, 'alice-device', 0).events.map((e) => e.type))
      .toEqual(['mention.created', 'message.created']);
  });

  it('bounds retained messages per conversation', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv, { maxMessagesPerConversation: 2 });
    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');
    const channel = conv.createChannel(alice, { name: 'capped-messages', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    for (const [index, id] of ['m-1', 'm-2', 'm-3'].entries()) {
      realtime.recordMessageCreated({
        id: id as MessageId,
        orgId: alice.orgId,
        conversationId: channel.id,
        threadId: 'thread-root' as MessageId,
        authorType: 'person',
        authorId: 'alice',
        createdAt: 100 + index,
      });
    }

    expect(realtime.getThreadUnreadCount(bob, channel.id, 'thread-root' as MessageId)).toBe(2);
  });

  it('bounds retained device cursors', () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv, { maxDeviceCursors: 1 });
    const alice = ctx('alice', 'org-a');
    const channel = conv.createChannel(alice, { name: 'capped-cursors', visibility: 'public' });

    realtime.recordMessageCreated({
      id: 'm-1' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: null,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 100,
    });
    realtime.acknowledgeDeviceCursor(alice, 'device-a', 1);
    realtime.acknowledgeDeviceCursor(alice, 'device-b', 1);

    // device-a was evicted, so the resume starts from zero and replays the event.
    expect(realtime.resumeFromCursor(alice, 'device-a').events.map((e) => e.payload.messageId))
      .toEqual(['m-1']);
  });

  it('keeps hidden presence as offline to others, derives agent presence from real runs, and expires stale presence', () => {
    let now = 1_000;
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:'), now: () => now });
    const realtime = new GatewayConversationRealtimeService(conv, () => now);
    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');

    const bobObserved: unknown[] = [];
    realtime.connect(bob, (e) => {
      if (e.type === 'presence.changed') bobObserved.push(e.payload);
    });

    realtime.setPersonPresence(alice, 'hidden');
    expect(bobObserved[0]).toMatchObject({ subjectId: 'alice', status: 'offline' });
    expect(realtime.listObservedPresence(bob).find((p) => p.subject.id === 'alice')?.status).toBe('offline');
    expect(realtime.listObservedPresence(alice).find((p) => p.subject.id === 'alice')?.status).toBe('hidden');

    // Agent presence derived from active work.
    realtime.setAgentRunState(alice.orgId, 'agent-1', 1);
    expect(realtime.listObservedPresence(bob).find((p) => p.subject.id === 'agent-1')?.status).toBe('busy');
    realtime.setAgentRunState(alice.orgId, 'agent-1', -1);
    expect(realtime.listObservedPresence(bob).find((p) => p.subject.id === 'agent-1')?.status).toBe('online');

    // Presence expires after TTL.
    now = 100_000;
    const expired = realtime.expireStalePresence(alice.orgId, 30_000);
    expect(expired.length).toBeGreaterThanOrEqual(2);
    expect(realtime.listObservedPresence(bob).every((p) => p.status === 'offline')).toBe(true);
  });

  it('converges reads monotonically across devices and keeps channel/thread unread counts accurate', () => {
    const now = 500;
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:'), now: () => now });
    const realtime = new GatewayConversationRealtimeService(conv, () => now);
    const alice = ctx('alice', 'org-a');
    const bob = ctx('bob', 'org-a');

    const channel = conv.createChannel(alice, { name: 'dev', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    realtime.recordMessageCreated({
      id: 'm-1' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: null,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 100,
    });
    realtime.recordMessageCreated({
      id: 'm-2' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: null,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 200,
    });
    realtime.recordMessageCreated({
      id: 't-1' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: 'm-1' as MessageId,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 250,
    });

    expect(realtime.getUnreadCount(bob, channel.id)).toBe(2);
    expect(realtime.getThreadUnreadCount(bob, channel.id, 'm-1' as MessageId)).toBe(1);

    // Device 1 marks read up to 200; late event with 100 must NOT overwrite it.
    realtime.markChannelRead(bob, {
      conversationId: channel.id,
      lastReadMessageId: 'm-2' as MessageId,
      lastReadAt: 200,
    });
    const staleAttempt = realtime.markChannelRead(bob, {
      conversationId: channel.id,
      lastReadMessageId: 'm-1' as MessageId,
      lastReadAt: 100,
    });
    expect(staleAttempt.lastReadAt).toBe(200);
    expect(realtime.getUnreadCount(bob, channel.id)).toBe(0);
    // Thread unread remains independent.
    expect(realtime.getThreadUnreadCount(bob, channel.id, 'm-1' as MessageId)).toBe(1);
  });

  it('streams real WebSocket frames between two authenticated clients', async () => {
    const conv = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const realtime = new GatewayConversationRealtimeService(conv);
    const alice = ctx('alice', 'org-ws');
    const bob = ctx('bob', 'org-ws');
    const channel = conv.createChannel(alice, { name: 'ws-room', visibility: 'public' });
    conv.joinConversation(bob, channel.id);

    const server = http.createServer();
    const socketServer = createConversationRealtimeSocketServer({
      realtime,
      authenticate: (_req, url) => (url.searchParams.get('user') === 'bob' ? bob : alice),
    });
    server.on('upgrade', (req, socket, head) => {
      socketServer.handleUpgrade(req, socket, head);
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP port');
    const port = address.port;

    const wsAlice = new WebSocket(`ws://127.0.0.1:${port}/?user=alice&deviceId=d1`);
    const wsBob = new WebSocket(`ws://127.0.0.1:${port}/?user=bob&deviceId=d2`);

    const bobMessages: Array<Record<string, unknown>> = [];
    await Promise.all([
      new Promise<void>((resolve) => wsAlice.on('open', resolve)),
      new Promise<void>((resolve) => wsBob.on('open', resolve)),
    ]);

    wsBob.on('message', (data) => {
      bobMessages.push(JSON.parse(String(data)) as Record<string, unknown>);
    });

    wsAlice.send(JSON.stringify({ type: 'subscribe', conversationId: channel.id }));
    wsBob.send(JSON.stringify({ type: 'subscribe', conversationId: channel.id }));
    await new Promise((r) => setTimeout(r, 50));

    realtime.setTyping(alice, { conversationId: channel.id, active: true });
    await new Promise((r) => setTimeout(r, 50));

    expect(
      bobMessages.some((m) => m.type === 'event' && (m.event as { type?: string }).type === 'typing.start'),
    ).toBe(true);

    wsAlice.close();
    wsBob.close();
    await socketServer.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
});
