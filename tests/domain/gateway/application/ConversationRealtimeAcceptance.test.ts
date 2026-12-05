import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import WebSocket from 'ws';
import type {
  Channel,
  ClientId,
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
  type ConversationRealtimeState,
} from '../../../../src/domain/gateway/application/GatewayConversationRealtimeService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import {
  createConversationRealtimeSocketServer,
  type ConversationRealtimeSocketOptions,
  type ConversationRealtimeSocketServer,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/conversationRealtimeSocket.js';
import type { GatewayControlSocketDeps } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketTypes.js';

const tempDirs: string[] = [];
const stores: SqliteGatewayConversationStore[] = [];
const socketServers: ConversationRealtimeSocketServer[] = [];
const httpServers: http.Server[] = [];
const rawSockets: WebSocket[] = [];

afterEach(async () => {
  for (const ws of rawSockets.splice(0)) {
    try {
      ws.terminate();
    } catch {
      // The socket may already be closed.
    }
  }
  for (const socketServer of socketServers.splice(0)) {
    await socketServer.close().catch(() => undefined);
  }
  for (const server of httpServers.splice(0)) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  for (const store of stores.splice(0)) store.close();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-conversation-realtime-'));
  tempDirs.push(dir);
  return path.join(dir, 'conversations.sqlite');
}

function actor(
  userId: string,
  orgId: string,
  orgRole: 'owner' | 'admin' | 'member' = 'member',
): ConversationAuthContext {
  return {
    userId: userId as UserId,
    orgId: orgId as OrgId,
    orgRole,
    roles: [],
  };
}

async function startSocketServer(
  realtime: GatewayConversationRealtimeService,
  resolveUserId: (url: URL) => string,
  extraOptions: Partial<Pick<
    ConversationRealtimeSocketOptions,
    'maxPayloadBytes' | 'messageRateLimitPerMinute' | 'pingIntervalMs'
  >> = {},
): Promise<{ readonly port: number }> {
  const server = http.createServer();
  httpServers.push(server);
  const socketServer = createConversationRealtimeSocketServer({
    realtime,
    presenceSweepIntervalMs: 0,
    authenticate: (_req, url) => actor(resolveUserId(url), 'org-realtime'),
    ...extraOptions,
  });
  socketServers.push(socketServer);
  server.on('upgrade', (req, socket, head) => socketServer.handleUpgrade(req, socket, head));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP port');
  return { port: address.port };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

interface WsHarness {
  readonly ws: WebSocket;
  readonly frames: Record<string, unknown>[];
  send(payload: Record<string, unknown>): void;
  waitFor(
    predicate: (frame: Record<string, unknown>) => boolean,
    timeoutMs?: number,
  ): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

function openRealtimeSocket(port: number, userId: string, deviceId: string): Promise<WsHarness> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/?user=${userId}&deviceId=${deviceId}`);
    const frames: Record<string, unknown>[] = [];
    const listeners = new Set<(frame: Record<string, unknown>) => void>();

    ws.on('message', (data) => {
      const frame = JSON.parse(String(data)) as Record<string, unknown>;
      frames.push(frame);
      for (const listener of [...listeners]) listener(frame);
    });
    ws.on('error', reject);
    ws.on('open', () => {
      const harness: WsHarness = {
        ws,
        frames,
        send(payload) {
          ws.send(JSON.stringify(payload));
        },
        waitFor(predicate, timeoutMs = 4_000) {
          const existing = frames.find(predicate);
          if (existing) return Promise.resolve(existing);
          return new Promise((resolveFrame, rejectFrame) => {
            const timer = setTimeout(() => {
              listeners.delete(onFrame);
              rejectFrame(
                new Error(`Timed out waiting for frame. Received: ${JSON.stringify(frames)}`),
              );
            }, timeoutMs);
            const onFrame = (frame: Record<string, unknown>): void => {
              if (!predicate(frame)) return;
              clearTimeout(timer);
              listeners.delete(onFrame);
              resolveFrame(frame);
            };
            listeners.add(onFrame);
          });
        },
        close() {
          if (ws.readyState === WebSocket.CLOSED) return Promise.resolve();
          return new Promise<void>((resolveClose) => {
            ws.once('close', () => resolveClose());
            ws.close();
          });
        },
      };
      resolve(harness);
    });
  });
}

function openRawRealtimeSocket(port: number, userId: string): Promise<{
  readonly ws: WebSocket;
  readonly closed: Promise<number>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/?user=${userId}&deviceId=raw`);
    rawSockets.push(ws);
    const closed = new Promise<number>((resolveClose) => {
      ws.on('close', (code) => resolveClose(code));
    });
    ws.on('error', reject);
    ws.on('open', () => resolve({ ws, closed }));
  });
}

function eventByType(
  frame: Record<string, unknown>,
  type: string,
): ConversationRealtimeEvent | null {
  if (frame.type !== 'event') return null;
  const event = frame.event as ConversationRealtimeEvent | undefined;
  return event?.type === type ? event : null;
}

function presenceEvents(harness: WsHarness): Array<Record<string, unknown>> {
  return harness.frames
    .filter((frame) => eventByType(frame, 'presence.changed'))
    .map((frame) => (frame.event as ConversationRealtimeEvent).payload as Record<string, unknown>);
}

async function rpc(
  deps: GatewayControlSocketDeps,
  method: string,
  params: Record<string, unknown> = {},
): Promise<{ readonly response?: unknown; readonly error?: { code: string; message: string } }> {
  let response: unknown;
  let error: { code: string; message: string } | undefined;
  await handleGatewayControlSocketMessage({
    rawMessage: JSON.stringify({ id: 'request-1', method, params }),
    state: { sessionId: 'session-realtime', heartbeat: null, unsubscribe: null, controlPlane: null },
    deps,
    activateSession: async () => {},
    sendResponse: (_id, payload) => {
      response = payload;
    },
    sendError: (_id, code, message) => {
      error = { code, message };
    },
    sendEvent: () => {},
  });
  return { response, error };
}

function createDeps(
  service: GatewayConversationService,
  realtime: GatewayConversationRealtimeService,
  auth: ConversationAuthContext,
  result: Record<string, unknown> = { ok: true },
): GatewayControlSocketDeps {
  return {
    conversationService: service,
    realtimeService: realtime,
    getAuthContext: () => auth,
    getUserId: () => auth.userId,
    processChatSend: async () => result,
    opsControl: {
      resolveChatAttachments: (attachments: readonly unknown[]) => attachments,
    },
  } as unknown as GatewayControlSocketDeps;
}

function channelOf(result: { readonly response?: unknown }): Channel {
  return (result.response as { conversation: Channel }).conversation;
}

describe('Phase 3 — Realtime and presence acceptance', () => {
  it('publishes message.created once, counts unread, and clears them on read', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const alice = actor('alice', 'org-realtime', 'owner');
    const bob = actor('bob', 'org-realtime');
    const channel = channelOf(await rpc(
      createDeps(service, realtime, alice),
      'conversation.create',
      { name: 'general', visibility: 'public' },
    ));

    const { port } = await startSocketServer(realtime, (url) => url.searchParams.get('user') ?? '');
    const aliceSocket = await openRealtimeSocket(port, 'alice', 'alice-desktop');
    const bobSocket = await openRealtimeSocket(port, 'bob', 'bob-laptop');
    await aliceSocket.waitFor((frame) => frame.type === 'ready');
    await bobSocket.waitFor((frame) => frame.type === 'ready');
    aliceSocket.send({ type: 'subscribe', conversationId: channel.id });
    bobSocket.send({ type: 'subscribe', conversationId: channel.id });
    await aliceSocket.waitFor((frame) => frame.type === 'subscribed');
    await bobSocket.waitFor((frame) => frame.type === 'subscribed');

    const aliceDeps = createDeps(service, realtime, alice, {
      ok: true,
      messageId: 'host-message-1',
    });
    const sent = await rpc(aliceDeps, 'conversation.send', {
      conversationId: channel.id,
      clientId: 'client-1',
      body: 'hello phase three',
    });
    expect(sent.error).toBeUndefined();

    const created = await bobSocket.waitFor((frame) => eventByType(frame, 'message.created') !== null);
    expect(eventByType(created, 'message.created')?.payload).toMatchObject({
      messageId: 'host-message-1',
      authorType: 'person',
      authorId: 'alice',
    });

    const replay = await rpc(aliceDeps, 'conversation.send', {
      conversationId: channel.id,
      clientId: 'client-1',
      body: 'hello phase three',
    });
    expect((replay.response as { replayed: boolean }).replayed).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(
      bobSocket.frames.filter((frame) => eventByType(frame, 'message.created') !== null),
    ).toHaveLength(1);

    const bobStateBefore = (await rpc(createDeps(service, realtime, bob), 'conversation.realtime.state'))
      .response as ConversationRealtimeState;
    expect(bobStateBefore.unread).toContainEqual({
      conversationId: channel.id,
      unreadCount: 1,
    });
    const aliceStateBefore = (await rpc(aliceDeps, 'conversation.realtime.state'))
      .response as ConversationRealtimeState;
    expect(aliceStateBefore.unread).toContainEqual({
      conversationId: channel.id,
      unreadCount: 0,
    });

    const read = await rpc(createDeps(service, realtime, bob), 'conversation.read', {
      conversationId: channel.id,
      lastReadMessageId: 'host-message-1',
      lastReadAt: Date.now() + 1_000,
    });
    expect(read.error).toBeUndefined();
    await aliceSocket.waitFor((frame) => eventByType(frame, 'message.read') !== null);

    const bobStateAfter = (await rpc(createDeps(service, realtime, bob), 'conversation.realtime.state'))
      .response as ConversationRealtimeState;
    expect(bobStateAfter.unread).toContainEqual({
      conversationId: channel.id,
      unreadCount: 0,
    });
    expect(bobStateAfter.channelReads).toContainEqual(expect.objectContaining({
      channelId: channel.id,
      lastReadMessageId: 'host-message-1',
      muted: false,
    }));

    await aliceSocket.close();
    await bobSocket.close();
  });

  it('streams presence in real time, hides hidden users, and rejects invalid frames', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const alice = actor('alice', 'org-realtime', 'owner');
    const bob = actor('bob', 'org-realtime');
    service.createChannel(alice, { name: 'presence-room', visibility: 'public' });

    const { port } = await startSocketServer(realtime, (url) => url.searchParams.get('user') ?? '');
    const aliceSocket = await openRealtimeSocket(port, 'alice', 'alice-desktop');
    const bobSocket = await openRealtimeSocket(port, 'bob', 'bob-laptop');
    await aliceSocket.waitFor((frame) => frame.type === 'ready');
    await bobSocket.waitFor((frame) => frame.type === 'ready');

    aliceSocket.send({ type: 'heartbeat', status: 'away' });
    const away = await bobSocket.waitFor(
      (frame) => eventByType(frame, 'presence.changed') !== null
        && (frame.event as ConversationRealtimeEvent).payload.status === 'away',
    );
    expect((away.event as ConversationRealtimeEvent).payload).toMatchObject({
      subjectId: 'alice',
      status: 'away',
    });

    aliceSocket.send({ type: 'heartbeat', status: 'hidden' });
    await bobSocket.waitFor(
      (frame) => eventByType(frame, 'presence.changed') !== null
        && (frame.event as ConversationRealtimeEvent).payload.status === 'offline',
    );

    const bobState = (await rpc(createDeps(service, realtime, bob), 'conversation.realtime.state'))
      .response as ConversationRealtimeState;
    expect(bobState.presence.find((entry) => entry.subject.id === 'alice')?.status).toBe('offline');
    const aliceState = (await rpc(createDeps(service, realtime, alice), 'conversation.realtime.state'))
      .response as ConversationRealtimeState;
    expect(aliceState.presence.find((entry) => entry.subject.id === 'alice')?.status).toBe('hidden');

    const beforeHeartbeat = bobSocket.frames.length;
    aliceSocket.send({ type: 'heartbeat' });
    bobSocket.send({ type: 'snapshot' });
    const bobSnapshot = await bobSocket.waitFor((frame) => frame.type === 'snapshot');
    const heartbeatPresenceEvents = bobSocket.frames
      .slice(beforeHeartbeat)
      .filter((frame) => {
        const event = eventByType(frame, 'presence.changed');
        return event !== null && event.payload.subjectId === 'alice';
      });
    expect(heartbeatPresenceEvents).toHaveLength(0);
    expect((bobSnapshot.state as ConversationRealtimeState).presence
      .find((entry) => entry.subject.id === 'alice')?.status).toBe('offline');

    aliceSocket.send({ type: 'snapshot' });
    const aliceSnapshot = await aliceSocket.waitFor((frame) => frame.type === 'snapshot');
    expect((aliceSnapshot.state as ConversationRealtimeState).presence
      .find((entry) => entry.subject.id === 'alice')?.status).toBe('hidden');

    aliceSocket.send({ type: 'heartbeat', status: 'sleeping' });
    const invalidHeartbeat = await aliceSocket.waitFor((frame) => frame.type === 'error');
    expect(invalidHeartbeat).toMatchObject({ code: 'invalid_params' });

    aliceSocket.send({ type: 'read', conversationId: 'missing', lastReadAt: 'yesterday' });
    const invalidRead = await aliceSocket.waitFor(
      (frame) => frame.type === 'error' && String(frame.message).includes('lastReadAt'),
    );
    expect(invalidRead).toMatchObject({ code: 'invalid_params' });

    aliceSocket.send({ type: 'thread.read', conversationId: 'missing' });
    const invalidThreadRead = await aliceSocket.waitFor(
      (frame) => frame.type === 'error' && String(frame.message).includes('threadId'),
    );
    expect(invalidThreadRead).toMatchObject({ code: 'invalid_params' });

    aliceSocket.send({ type: 'presence.set', status: 'busy' });
    await bobSocket.waitFor(
      (frame) => eventByType(frame, 'presence.changed') !== null
        && (frame.event as ConversationRealtimeEvent).payload.status === 'busy',
    );

    await aliceSocket.close();
    await bobSocket.close();
  });

  it('keeps presence online until the last device disconnects', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });

    const { port } = await startSocketServer(realtime, (url) => url.searchParams.get('user') ?? '');
    const aliceDesktop = await openRealtimeSocket(port, 'alice', 'alice-desktop');
    const aliceLaptop = await openRealtimeSocket(port, 'alice', 'alice-laptop');
    const bobSocket = await openRealtimeSocket(port, 'bob', 'bob-laptop');
    await aliceDesktop.waitFor((frame) => frame.type === 'ready');
    await aliceLaptop.waitFor((frame) => frame.type === 'ready');
    await bobSocket.waitFor((frame) => frame.type === 'ready');

    aliceDesktop.send({ type: 'heartbeat', status: 'online' });
    await bobSocket.waitFor(
      (frame) => eventByType(frame, 'presence.changed') !== null
        && (frame.event as ConversationRealtimeEvent).payload.status === 'online',
    );

    await aliceDesktop.close();
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(presenceEvents(bobSocket).some((payload) => payload.status === 'offline')).toBe(false);

    await aliceLaptop.close();
    await bobSocket.waitFor(
      (frame) => eventByType(frame, 'presence.changed') !== null
        && (frame.event as ConversationRealtimeEvent).payload.status === 'offline',
    );

    await bobSocket.close();
  });

  it('hydrates channel reads, thread reads, and presence from SQLite after a restart', () => {
    const dbPath = tempDbPath();
    const store1 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store1);
    let now = 1_000;
    const service1 = new GatewayConversationService({ store: store1, now: () => now });
    const realtime1 = new GatewayConversationRealtimeService(service1, {
      now: () => now,
      persistence: store1,
    });
    const alice = actor('alice', 'org-realtime', 'owner');
    const channel = service1.createChannel(alice, { name: 'durable', visibility: 'public' });

    realtime1.setPersonPresence(alice, 'online');
    realtime1.setAgentRunState(alice.orgId, 'agent-ops', 1);
    realtime1.markChannelRead(alice, {
      conversationId: channel.id,
      lastReadMessageId: 'message-1' as MessageId,
      lastReadAt: 1_500,
      muted: true,
    });
    realtime1.markThreadRead(alice, {
      conversationId: channel.id,
      threadId: 'message-root' as MessageId,
      lastReadMessageId: 'message-2' as MessageId,
      lastReadAt: 1_600,
    });
    store1.close();

    const store2 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store2);
    const service2 = new GatewayConversationService({ store: store2, now: () => now });
    const realtime2 = new GatewayConversationRealtimeService(service2, {
      now: () => now,
      persistence: store2,
    });
    const state = realtime2.getState(alice);

    expect(state.channelReads).toContainEqual(expect.objectContaining({
      channelId: channel.id,
      lastReadMessageId: 'message-1',
      lastReadAt: 1_500,
      muted: true,
    }));
    expect(state.threadReads).toContainEqual(expect.objectContaining({
      channelId: channel.id,
      threadId: 'message-root',
      lastReadMessageId: 'message-2',
      lastReadAt: 1_600,
    }));
    expect(state.presence).toContainEqual(expect.objectContaining({
      subject: { type: 'person', id: 'alice' },
      status: 'online',
    }));
    expect(state.presence).toContainEqual(expect.objectContaining({
      subject: { type: 'agent', id: 'agent-ops' },
      status: 'busy',
    }));
    expect(store2.listChannelReads(alice.orgId, alice.userId)).toHaveLength(1);
    expect(store2.listThreadReads(alice.orgId, alice.userId)).toHaveLength(1);
    expect(store2.listPresence(alice.orgId)).toHaveLength(2);
    now += 1;
  });

  it('keeps the org event sequence monotonic across host restarts', () => {
    const dbPath = tempDbPath();
    const store1 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store1);
    const realtime1 = new GatewayConversationRealtimeService(
      new GatewayConversationService({ store: store1 }),
      { persistence: store1 },
    );
    const orgId = 'org-realtime' as OrgId;

    expect(realtime1.publishEvent({
      orgId,
      type: 'conversation.created',
      payload: { conversationId: 'channel-1' },
    }).seq).toBe(1);
    expect(realtime1.publishEvent({
      orgId,
      type: 'conversation.created',
      payload: { conversationId: 'channel-2' },
    }).seq).toBe(2);
    store1.close();

    const store2 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store2);
    const realtime2 = new GatewayConversationRealtimeService(
      new GatewayConversationService({ store: store2 }),
      { persistence: store2 },
    );
    expect(realtime2.publishEvent({
      orgId,
      type: 'conversation.created',
      payload: { conversationId: 'channel-3' },
    }).seq).toBe(3);
  });

  it('replays persisted events after restart and resumes from the durable device cursor', () => {
    const dbPath = tempDbPath();
    const store1 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store1);
    const service1 = new GatewayConversationService({ store: store1 });
    const realtime1 = new GatewayConversationRealtimeService(service1, { persistence: store1 });
    const alice = actor('alice', 'org-realtime', 'owner');
    const bob = actor('bob', 'org-realtime');
    const channel = service1.createChannel(alice, { name: 'durable-events', visibility: 'public' });

    realtime1.publishEvent({
      orgId: alice.orgId,
      conversationId: channel.id,
      type: 'conversation.updated',
      payload: { name: 'durable-events' },
    });
    realtime1.publishEvent({
      orgId: alice.orgId,
      type: 'presence.changed',
      payload: { subjectType: 'person', subjectId: 'alice', status: 'online' },
      targetUserIds: [bob.userId],
    });
    realtime1.publishEvent({
      orgId: alice.orgId,
      type: 'presence.changed',
      payload: { subjectType: 'person', subjectId: 'alice', status: 'busy' },
      targetUserIds: [alice.userId],
    });
    expect(realtime1.acknowledgeDeviceCursor(bob, 'laptop', 2)).toBe(2);
    store1.close();

    const store2 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store2);
    const service2 = new GatewayConversationService({ store: store2 });
    const realtime2 = new GatewayConversationRealtimeService(service2, { persistence: store2 });

    const resumed = realtime2.resumeFromCursor(bob, 'laptop');
    expect(resumed.truncated).toBe(false);
    expect(resumed.events).toHaveLength(0);
    expect(resumed.cursor).toBe(3);

    const replay = realtime2.resumeFromCursor(bob, 'tablet', 0);
    expect(replay.events.map((event) => event.seq)).toEqual([1, 2]);
    expect(replay.events.map((event) => event.type)).toEqual([
      'conversation.updated',
      'presence.changed',
    ]);

    // Targeted events stay scoped: Alice sees 1 and 3, never Bob's event 2.
    const aliceReplay = realtime2.resumeFromCursor(alice, 'desktop', 0);
    expect(aliceReplay.events.map((event) => event.seq)).toEqual([1, 3]);

    expect(realtime2.resumeFromCursor(bob, 'laptop').events).toHaveLength(0);
  });

  it('hydrates the durable message index so unread counts survive a restart', () => {
    const dbPath = tempDbPath();
    const store1 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store1);
    const service1 = new GatewayConversationService({ store: store1 });
    const realtime1 = new GatewayConversationRealtimeService(service1, { persistence: store1 });
    const alice = actor('alice', 'org-realtime', 'owner');
    const bob = actor('bob', 'org-realtime');
    const channel = service1.createChannel(alice, { name: 'durable-unread', visibility: 'public' });

    realtime1.recordMessageCreated({
      id: 'message-root' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: null,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 1_000,
    });
    realtime1.recordMessageCreated({
      id: 'message-reply' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: 'message-root' as MessageId,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 1_100,
    });
    expect(realtime1.getUnreadCount(bob, channel.id)).toBe(1);
    expect(realtime1.getThreadUnreadCount(bob, channel.id, 'message-root' as MessageId)).toBe(1);
    store1.close();

    const store2 = new SqliteGatewayConversationStore(dbPath);
    stores.push(store2);
    const service2 = new GatewayConversationService({ store: store2 });
    const realtime2 = new GatewayConversationRealtimeService(service2, { persistence: store2 });

    expect(realtime2.getUnreadCount(bob, channel.id)).toBe(1);
    expect(realtime2.getThreadUnreadCount(bob, channel.id, 'message-root' as MessageId)).toBe(1);
    expect(realtime2.hasMessage(alice.orgId, channel.id, 'message-root' as MessageId)).toBe(true);
  });

  it('signals truncation when a cursor predates retained events instead of silently dropping them', () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, {
      persistence: store,
      maxEventsPerOrg: 3,
    });
    const alice = actor('alice', 'org-realtime', 'owner');
    for (let seq = 0; seq < 5; seq += 1) {
      realtime.publishEvent({
        orgId: alice.orgId,
        type: 'conversation.updated',
        payload: { seq },
      });
    }

    const behind = realtime.resumeFromCursor(alice, 'behind', 0);
    expect(behind.truncated).toBe(true);
    expect(behind.events.map((event) => event.seq)).toEqual([3, 4, 5]);
    expect(behind.cursor).toBe(5);

    const ahead = realtime.resumeFromCursor(alice, 'ahead', 99);
    expect(ahead.truncated).toBe(true);
    expect(ahead.events).toHaveLength(0);
    expect(ahead.cursor).toBe(5);

    const current = realtime.resumeFromCursor(alice, 'current', 4);
    expect(current.truncated).toBe(false);
    expect(current.events.map((event) => event.seq)).toEqual([5]);
  });

  it('tracks thread unread independently through the thread.read frame', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const alice = actor('alice', 'org-realtime', 'owner');
    const bob = actor('bob', 'org-realtime');
    const channel = service.createChannel(alice, { name: 'threads', visibility: 'public' });

    realtime.recordMessageCreated({
      id: 'message-root' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: null,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 1_000,
    });
    realtime.recordMessageCreated({
      id: 'message-thread-1' as MessageId,
      orgId: alice.orgId,
      conversationId: channel.id,
      threadId: 'message-root' as MessageId,
      authorType: 'person',
      authorId: 'alice',
      createdAt: 1_100,
    });

    const before = realtime.getState(bob);
    expect(before.threadUnread).toContainEqual({
      conversationId: channel.id,
      threadId: 'message-root',
      unreadCount: 1,
    });

    const { port } = await startSocketServer(realtime, (url) => url.searchParams.get('user') ?? '');
    const aliceSocket = await openRealtimeSocket(port, 'alice', 'alice-desktop');
    const bobSocket = await openRealtimeSocket(port, 'bob', 'bob-laptop');
    await aliceSocket.waitFor((frame) => frame.type === 'ready');
    await bobSocket.waitFor((frame) => frame.type === 'ready');
    aliceSocket.send({ type: 'subscribe', conversationId: channel.id });
    bobSocket.send({ type: 'subscribe', conversationId: channel.id });
    await aliceSocket.waitFor((frame) => frame.type === 'subscribed');
    await bobSocket.waitFor((frame) => frame.type === 'subscribed');

    bobSocket.send({
      type: 'thread.read',
      conversationId: channel.id,
      threadId: 'message-root',
      lastReadAt: 2_000,
    });
    const threadRead = await aliceSocket.waitFor(
      (frame) => eventByType(frame, 'thread.read') !== null,
    );
    expect((threadRead.event as ConversationRealtimeEvent).payload).toMatchObject({
      userId: 'bob',
      threadId: 'message-root',
      lastReadAt: 2_000,
    });

    const after = realtime.getState(bob);
    expect(after.threadUnread).toContainEqual({
      conversationId: channel.id,
      threadId: 'message-root',
      unreadCount: 0,
    });

    await aliceSocket.close();
    await bobSocket.close();
  });

  it('expires stale presence, releases agent runs, and persists the offline state', () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    let now = 1_000;
    const service = new GatewayConversationService({ store, now: () => now });
    const realtime = new GatewayConversationRealtimeService(service, {
      now: () => now,
      persistence: store,
    });
    const alice = actor('alice', 'org-realtime', 'owner');

    realtime.setPersonPresence(alice, 'online');
    realtime.setAgentRunState(alice.orgId, 'agent-ops', 1);
    realtime.setAgentRunState(alice.orgId, 'agent-ops', 1);
    expect(realtime.listObservedPresence(alice).find((p) => p.subject.id === 'agent-ops')?.status)
      .toBe('busy');
    realtime.setAgentRunState(alice.orgId, 'agent-ops', -1);
    expect(realtime.listObservedPresence(alice).find((p) => p.subject.id === 'agent-ops')?.status)
      .toBe('busy');
    realtime.setAgentRunState(alice.orgId, 'agent-ops', -1);
    expect(realtime.listObservedPresence(alice).find((p) => p.subject.id === 'agent-ops')?.status)
      .toBe('online');

    now = 100_000;
    const expired = realtime.expireAllStalePresence(30_000);
    expect(expired).toHaveLength(2);
    expect(expired.every((presence) => presence.status === 'offline')).toBe(true);
    expect(store.listPresence(alice.orgId).every((presence) => presence.status === 'offline'))
      .toBe(true);
  });

  it('rejects malformed realtime RPC inputs instead of coercing them', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const alice = actor('alice', 'org-realtime', 'owner');
    const deps = createDeps(service, realtime, alice);
    const channel = channelOf(await rpc(deps, 'conversation.create', {
      name: 'validation',
      visibility: 'public',
    }));

    expect((await rpc(deps, 'conversation.presence.set', { status: 'invisible' })).error?.code)
      .toBe('invalid_params');
    expect((await rpc(deps, 'conversation.read', {
      conversationId: channel.id,
      lastReadAt: -1,
    })).error?.code).toBe('invalid_params');
    expect((await rpc(deps, 'conversation.read', {
      conversationId: channel.id,
      lastReadMessageId: '',
    })).error?.code).toBe('invalid_params');
    expect((await rpc(deps, 'conversation.thread.read', {
      conversationId: channel.id,
    })).error?.code).toBe('invalid_params');
    expect((await rpc(deps, 'conversation.realtime.state')).error).toBeUndefined();
  });

  it('rejects a send whose claimed organization differs from the authenticated org', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const alice = actor('alice', 'org-realtime', 'owner');
    const deps = createDeps(service, realtime, alice, { ok: true, messageId: 'host-message-2' });
    const channel = channelOf(await rpc(deps, 'conversation.create', {
      name: 'org-guard',
      visibility: 'public',
    }));

    const result = await rpc(deps, 'conversation.send', {
      conversationId: channel.id,
      clientId: 'client-org-guard' as ClientId,
      body: 'must not cross orgs',
      orgId: 'org-other',
    });
    expect(result.error?.code).toBe('forbidden');
  });

  it('rejects frames above the configured payload limit', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const { port } = await startSocketServer(realtime, () => 'alice', { maxPayloadBytes: 64 });
    const { ws, closed } = await openRawRealtimeSocket(port, 'alice');

    ws.send(JSON.stringify({ type: 'heartbeat', padding: 'x'.repeat(256) }));

    await expect(closed).resolves.toBe(1009);
  });

  it('closes a connection that exceeds the inbound frame budget', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const { port } = await startSocketServer(realtime, () => 'alice', {
      messageRateLimitPerMinute: 2,
    });
    const { ws, closed } = await openRawRealtimeSocket(port, 'alice');

    ws.send(JSON.stringify({ type: 'heartbeat' }));
    ws.send(JSON.stringify({ type: 'heartbeat' }));
    ws.send(JSON.stringify({ type: 'heartbeat' }));

    await expect(closed).resolves.toBe(4008);
  });

  it('keeps a responsive client connected across ping intervals', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const { port } = await startSocketServer(realtime, () => 'alice', { pingIntervalMs: 50 });
    const harness = await openRealtimeSocket(port, 'alice', 'ping-device');
    await harness.waitFor((frame) => frame.type === 'ready');

    await new Promise((resolve) => setTimeout(resolve, 160));
    harness.send({ type: 'snapshot' });

    await expect(harness.waitFor((frame) => frame.type === 'snapshot')).resolves.toBeDefined();
    await harness.close();
  });

  it('closes the server even while clients remain connected', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const { port } = await startSocketServer(realtime, () => 'alice');
    const harness = await openRealtimeSocket(port, 'alice', 'close-device');
    await harness.waitFor((frame) => frame.type === 'ready');

    const socketServer = socketServers[socketServers.length - 1]!;
    await expect(withTimeout(socketServer.close(), 2_000, 'socket server close'))
      .resolves.toBeUndefined();
    await expect(harness.close()).resolves.toBeUndefined();
  });
});
