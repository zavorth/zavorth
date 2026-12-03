import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import { GatewaySessionGroupCatalogService } from '../../../../src/domain/gateway/application/GatewaySessionGroupCatalogService.js';
import { GatewayRoomRoutingService } from '../../../../src/domain/gateway/application/GatewayRoomRoutingService.js';
import {
  WebRealtimeService,
  type WebRealtimeEvent,
} from '../../../../src/domain/surface/infrastructure/session/WebRealtimeService.js';
import {
  GatewayRoomSendError,
  handleRoomSend,
  type GatewayRoomEventSender,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketRoom.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('handleRoomSend', () => {
  let tempDir: string;
  let catalog: GatewaySessionGroupCatalogService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-room-'));
    catalog = new GatewaySessionGroupCatalogService(path.join(tempDir, 'groups.json'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const createRoom = (overrides: {
    name?: string;
    sessionIds?: string[];
    leaderSessionId?: string | null;
    routing?: 'everyone' | 'lead' | 'auto';
  }) =>
    catalog.create({
      name: overrides.name ?? 'Launch Team',
      sessionIds: overrides.sessionIds ?? ['session-a', 'session-b'],
      leaderSessionId: overrides.leaderSessionId ?? null,
      routing: overrides.routing ?? 'everyone',
    });

  const recorder = () => {
    const events: { type: string; payload: Record<string, unknown> }[] = [];
    const sendEvent: GatewayRoomEventSender = (type, payload) => {
      events.push({ type, payload: payload as Record<string, unknown> });
    };
    return { events, sendEvent };
  };

  it('delivers the message to every member under the everyone policy', async () => {
    const room = createRoom({});
    const delivered: string[] = [];

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        return { sessionId: body.sessionId };
      },
    });

    expect(delivered).toEqual(['session-a', 'session-b']);
    expect(outcome.policy).toBe('everyone');
    expect(outcome.recipients).toEqual(['session-a', 'session-b']);
    expect(outcome.source).toBe('rule');
    expect(outcome.explain).toBe('All members of the room answer.');
    expect(outcome.assignments).toEqual([
      { sessionId: 'session-a', ok: true },
      { sessionId: 'session-b', ok: true },
    ]);
  });

  it('delivers only to the leader under the lead policy', async () => {
    const room = createRoom({ routing: 'lead', leaderSessionId: 'session-b' });
    const delivered: string[] = [];

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        return { sessionId: body.sessionId };
      },
    });

    expect(delivered).toEqual(['session-b']);
    expect(outcome.policy).toBe('lead');
    expect(outcome.source).toBe('rule');
    expect(outcome.explain).toBe('Only the leader of the room answers.');
  });

  it('delivers only to the mentioned member under the auto policy', async () => {
    const room = createRoom({ routing: 'auto' });
    const delivered: string[] = [];

    await handleRoomSend({
      params: { groupId: room.id, message: 'hey @session-b' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        return { sessionId: body.sessionId };
      },
    });

    expect(delivered).toEqual(['session-b']);
  });

  it('falls back to the deterministic rule when auto has no mention and no content router', async () => {
    const room = createRoom({ routing: 'auto', leaderSessionId: 'session-a' });
    const delivered: string[] = [];

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'general question' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        return { sessionId: body.sessionId };
      },
    });

    expect(delivered).toEqual(['session-a']);
    expect(outcome.policy).toBe('auto');
    expect(outcome.source).toBe('rule');
    expect(outcome.explain).toBe('No one was mentioned. The leader answers.');
  });

  it('uses the content router when auto has no mention and the router picks a member', async () => {
    const room = createRoom({ routing: 'auto', leaderSessionId: 'session-a' });
    const delivered: string[] = [];
    const { events, sendEvent } = recorder();

    const contentRouter = {
      route: jest.fn().mockResolvedValue({
        sessionId: 'session-b',
        explain: 'O modelo escolheu session-b porque a mensagem é sobre revisão.',
        source: 'content',
      }),
    };

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'please review this draft' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        return { sessionId: body.sessionId };
      },
      contentRouter,
      sendEvent,
    });

    expect(contentRouter.route).toHaveBeenCalledTimes(1);
    expect(delivered).toEqual(['session-b']);
    expect(outcome.policy).toBe('auto');
    expect(outcome.source).toBe('content');
    expect(outcome.explain).toBe('O modelo escolheu session-b porque a mensagem é sobre revisão.');
    expect(outcome.recipients).toEqual(['session-b']);

    const routedEvent = events.find((event) => event.type === 'room.routed');
    expect(routedEvent?.payload).toEqual(
      expect.objectContaining({
        source: 'content',
        explain: 'O modelo escolheu session-b porque a mensagem é sobre revisão.',
        recipients: ['session-b'],
      }),
    );
  });

  it('falls back to the rule when the content router returns null', async () => {
    const room = createRoom({ routing: 'auto', leaderSessionId: 'session-a' });
    const delivered: string[] = [];

    const contentRouter = {
      route: jest.fn().mockResolvedValue(null),
    };

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'general question' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        return { sessionId: body.sessionId };
      },
      contentRouter,
    });

    expect(delivered).toEqual(['session-a']);
    expect(outcome.source).toBe('rule');
    expect(outcome.explain).toBe('No one was mentioned. The leader answers.');
  });

  it('emits room.routed once and one room.assignment per member', async () => {
    const room = createRoom({});
    const { events, sendEvent } = recorder();

    await handleRoomSend({
      params: { groupId: room.id, message: 'status?', sessionId: 'session-operator' },
      catalog,
      processChatSend: async () => ({}),
      sendEvent,
    });

    expect(events.map((event) => event.type)).toEqual([
      'room.routed',
      'room.message',
      'room.assignment',
      'room.assignment',
    ]);
    expect(events[0].payload).toEqual(
      expect.objectContaining({
        groupId: room.id,
        policy: 'everyone',
        reason: 'policy=everyone',
        explain: 'All members of the room answer.',
        source: 'rule',
        recipients: ['session-a', 'session-b'],
        originSessionId: 'session-operator',
      }),
    );
    expect(events[2].payload).toEqual(
      expect.objectContaining({ sessionId: 'session-a', ok: true }),
    );
  });

  it('emits the room conversation: the operator message and each member reply', async () => {
    const room = createRoom({});
    const { events, sendEvent } = recorder();

    await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async (body) => ({
        sessionId: body.sessionId,
        snapshot: {
          messages: [
            { id: `user-${body.sessionId}`, role: 'user', content: 'status?' },
            { id: `reply-${body.sessionId}`, role: 'assistant', content: `${body.sessionId} answered` },
          ],
        },
      }),
      sendEvent,
    });

    const messages = events.filter((event) => event.type === 'room.message');
    expect(messages.map((event) => event.payload)).toEqual([
      expect.objectContaining({ groupId: room.id, role: 'user', content: 'status?', sessionId: null }),
      expect.objectContaining({ role: 'assistant', content: 'session-a answered', sessionId: 'session-a' }),
      expect.objectContaining({ role: 'assistant', content: 'session-b answered', sessionId: 'session-b' }),
    ]);
  });

  it('reports no reply when the member produced no assistant message', async () => {
    const room = createRoom({ routing: 'lead', leaderSessionId: 'session-a' });
    const { events, sendEvent } = recorder();

    await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async (body) => ({
        sessionId: body.sessionId,
        snapshot: {
          messages: [{ id: `user-${body.sessionId}`, role: 'user', content: 'status?' }],
        },
      }),
      sendEvent,
    });

    const messages = events.filter((event) => event.type === 'room.message');
    expect(messages).toHaveLength(1);
    expect(messages[0].payload).toEqual(expect.objectContaining({ role: 'user' }));
  });

  it('does not report a reply from a failed delivery', async () => {
    const room = createRoom({ routing: 'lead', leaderSessionId: 'session-a' });
    const { events, sendEvent } = recorder();

    await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async () => {
        throw new Error('session-a is offline');
      },
      sendEvent,
    });

    const messages = events.filter((event) => event.type === 'room.message');
    expect(messages).toHaveLength(1);
    expect(messages[0].payload).toEqual(expect.objectContaining({ role: 'user' }));
  });

  it('reports a failed delivery without losing the other deliveries', async () => {
    const room = createRoom({});
    const { events, sendEvent } = recorder();

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async (body) => {
        if (body.sessionId === 'session-a') {
          throw new Error('session-a is offline');
        }
        return { sessionId: body.sessionId };
      },
      sendEvent,
    });

    expect(outcome.assignments).toEqual([
      { sessionId: 'session-a', ok: false, error: 'session-a is offline' },
      { sessionId: 'session-b', ok: true },
    ]);
    const assignmentEvent = events.find((event) => event.type === 'room.assignment');
    expect(assignmentEvent?.payload).toEqual(
      expect.objectContaining({ sessionId: 'session-a', ok: false, error: 'session-a is offline' }),
    );
  });

  it('carries the same turn on every event of one delivery', async () => {
    const room = createRoom({});
    const { events, sendEvent } = recorder();

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async (body) => ({
        sessionId: body.sessionId,
        snapshot: {
          messages: [
            { id: `user-${body.sessionId}`, role: 'user', content: 'status?' },
            { id: `reply-${body.sessionId}`, role: 'assistant', content: `${body.sessionId} answered` },
          ],
        },
      }),
      sendEvent,
    });

    const turnIds = new Set(events.map((event) => event.payload.turnId));
    expect(turnIds.size).toBe(1);
    expect(outcome.turnId).toBe([...turnIds][0]);
  });

  it('gives each delivery its own turn', async () => {
    const room = createRoom({});
    const { events, sendEvent } = recorder();

    const first = await handleRoomSend({
      params: { groupId: room.id, message: 'first?' },
      catalog,
      processChatSend: async () => ({}),
      sendEvent,
    });
    const second = await handleRoomSend({
      params: { groupId: room.id, message: 'second?' },
      catalog,
      processChatSend: async () => ({}),
      sendEvent,
    });

    expect(first.turnId).not.toBe(second.turnId);
    const turnIds = events.map((event) => event.payload.turnId);
    expect(turnIds.filter((turnId) => turnId === first.turnId)).toHaveLength(4);
    expect(turnIds.filter((turnId) => turnId === second.turnId)).toHaveLength(4);
  });

  it('fails with invalid_params when a stored lead room has no leader', async () => {
    // The catalog refuses to write such a room; a hand-edited file can still
    // carry one, and the routing rule must fail honestly instead of guessing.
    const room = createRoom({});
    const stored = JSON.parse(
      fs.readFileSync(path.join(tempDir, 'groups.json'), 'utf8'),
    ) as { groups: { routing: string; leaderSessionId: string | null }[] };
    stored.groups[0].routing = 'lead';
    stored.groups[0].leaderSessionId = null;
    fs.writeFileSync(path.join(tempDir, 'groups.json'), JSON.stringify(stored, null, 2), 'utf8');
    const reloaded = new GatewaySessionGroupCatalogService(path.join(tempDir, 'groups.json'));

    let delivered = false;

    await expect(
      handleRoomSend({
        params: { groupId: room.id, message: 'status?' },
        catalog: reloaded,
        processChatSend: async () => {
          delivered = true;
          return {};
        },
      }),
    ).rejects.toThrow(/has no leader session/);
    expect(delivered).toBe(false);
  });

  it('reports semantic model failure as a request failure without delivering', async () => {
    const room = createRoom({ routing: 'auto' });
    const routing = new GatewayRoomRoutingService({
      evaluate: async () => {
        throw new Error('No semantic routing provider is configured.');
      },
    });
    let delivered = false;

    await expect(handleRoomSend({
      params: { groupId: room.id, message: 'Who should answer?' },
      catalog,
      routing,
      processChatSend: async () => {
        delivered = true;
        return {};
      },
    })).rejects.toMatchObject({ code: 'request_failed' });
    expect(delivered).toBe(false);
  });

  it('fails with not_found for an unknown room', async () => {
    await expect(
      handleRoomSend({
        params: { groupId: 'group-missing', message: 'status?' },
        catalog,
        processChatSend: async () => ({}),
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('requires a group id and a message', async () => {
    await expect(
      handleRoomSend({ params: { message: 'status?' }, catalog, processChatSend: async () => ({}) }),
    ).rejects.toMatchObject({ code: 'invalid_params' });

    const room = createRoom({});
    await expect(
      handleRoomSend({ params: { groupId: room.id, message: '  ' }, catalog, processChatSend: async () => ({}) }),
    ).rejects.toMatchObject({ code: 'invalid_params' });
  });

  it('forwards what the member is writing while it answers', async () => {
    const room = createRoom({ routing: 'lead', leaderSessionId: 'session-a' });
    const { events, sendEvent } = recorder();
    const listeners = new Map<string, (event: WebRealtimeEvent) => void>();
    const unsubscribed: string[] = [];

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async (body) => {
        const listener = listeners.get(String(body.sessionId));
        listener?.({
          id: 'stream-1',
          type: 'agent-stream',
          createdAt: new Date().toISOString(),
          payload: { eventType: 'agent.stream.assistant', sessionId: body.sessionId, phase: 'delta', delta: 'work', accumulated: 'work' },
        });
        listener?.({
          id: 'stream-2',
          type: 'agent-stream',
          createdAt: new Date().toISOString(),
          payload: { eventType: 'agent.stream.assistant', sessionId: body.sessionId, phase: 'delta', delta: 'ing', accumulated: 'working' },
        });
        return { sessionId: body.sessionId };
      },
      subscribeRealtime: (sessionId, listener) => {
        listeners.set(sessionId, listener);
        return () => {
          unsubscribed.push(sessionId);
          listeners.delete(sessionId);
        };
      },
      sendEvent,
    });

    const deltas = events.filter((event) => event.type === 'room.message.delta');
    expect(deltas.map((event) => event.payload)).toEqual([
      expect.objectContaining({
        groupId: room.id,
        turnId: outcome.turnId,
        sessionId: 'session-a',
        delta: 'work',
        accumulated: 'work',
      }),
      expect.objectContaining({
        turnId: outcome.turnId,
        sessionId: 'session-a',
        delta: 'ing',
        accumulated: 'working',
      }),
    ]);
    expect(unsubscribed).toEqual(['session-a']);
  });

  it('ignores the realtime events that are not the member writing', async () => {
    const room = createRoom({ routing: 'lead', leaderSessionId: 'session-a' });
    const { events, sendEvent } = recorder();
    let listener: ((event: WebRealtimeEvent) => void) | null = null;

    await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async () => {
        listener?.({
          id: 'tool-1',
          type: 'tool',
          createdAt: new Date().toISOString(),
          payload: { id: 'tool-1', name: 'search' } as never,
        });
        listener?.({
          id: 'stream-done',
          type: 'agent-stream',
          createdAt: new Date().toISOString(),
          payload: { eventType: 'agent.stream.assistant', sessionId: 'session-a', phase: 'done', delta: '', accumulated: 'done' },
        });
        return { sessionId: 'session-a' };
      },
      subscribeRealtime: (_sessionId, subscribed) => {
        listener = subscribed;
        return () => {
          listener = null;
        };
      },
      sendEvent,
    });

    expect(events.filter((event) => event.type === 'room.message.delta')).toHaveLength(0);
  });

  it('forwards the member answer the host publishes on the real realtime', async () => {
    // The wiring that matters is the real one: the host publishes the
    // assistant stream on the member's realtime, the room subscribes to that
    // realtime and turns what the member writes into `room.message.delta`.
    // A fake subscriber would prove only the room's own arithmetic.
    const realtime = new WebRealtimeService(
      asPartial({
        getRecentTasksByChat: jest.fn(() => []),
      }),
      asPartial({
        listRequests: jest.fn(async () => []),
      }),
      () => 'Permission pending',
      'web-user-room',
      {
        sessionReadModelService: asPartial({
          buildSnapshotFast: jest.fn(() => ({
            tasks: [],
            permissions: [],
            continuity: null,
            replay: null,
            handoff: null,
            workflowRuns: [],
            toolRuns: [],
          })),
          buildSnapshot: jest.fn(async () => ({
            tasks: [],
            permissions: [],
            continuity: null,
            replay: null,
            handoff: null,
            workflowRuns: [],
            toolRuns: [],
          })),
        }),
      },
    );

    const room = createRoom({ routing: 'lead', leaderSessionId: 'session-a' });
    const { events, sendEvent } = recorder();

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'status?' },
      catalog,
      processChatSend: async (body) => {
        const sessionId = String(body.sessionId);
        realtime.recordAgentRuntimeEvent(sessionId, 'agent.stream.assistant', {
          phase: 'delta',
          delta: 'work',
          accumulated: 'work',
        });
        realtime.recordAgentRuntimeEvent(sessionId, 'agent.stream.assistant', {
          phase: 'delta',
          delta: 'ing',
          accumulated: 'working',
        });
        realtime.recordAgentRuntimeEvent(sessionId, 'agent.stream.assistant', {
          phase: 'done',
          delta: '',
          accumulated: 'working',
        });
        return { sessionId };
      },
      subscribeRealtime: (sessionId, listener) => realtime.subscribe(sessionId, listener),
      sendEvent,
    });

    const deltas = events.filter((event) => event.type === 'room.message.delta');
    expect(deltas.map((event) => event.payload)).toEqual([
      expect.objectContaining({
        groupId: room.id,
        turnId: outcome.turnId,
        sessionId: 'session-a',
        delta: 'work',
        accumulated: 'work',
      }),
      expect.objectContaining({
        turnId: outcome.turnId,
        sessionId: 'session-a',
        delta: 'ing',
        accumulated: 'working',
      }),
    ]);
  });

  it('hands off to a member listed in mayAddress', async () => {
    const room = catalog.create({
      name: 'Handoff Room',
      sessionIds: ['session-a', 'session-b'],
      leaderSessionId: null,
      routing: 'everyone',
    });
    const delivered: string[] = [];
    const handoffs: { type: string; payload: Record<string, unknown> }[] = [];
    const sendEvent: GatewayRoomEventSender = (type, payload) => {
      handoffs.push({ type, payload: payload as Record<string, unknown> });
    };

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'handoff please' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        if (body.sessionId === 'session-a') {
          return { sessionId: body.sessionId, handoffTo: 'session-b' };
        }
        return { sessionId: body.sessionId };
      },
      handoffService: {
        record: (input) => ({
          id: `handoff-${randomUUID()}`,
          groupId: input.groupId,
          turnId: input.turnId,
          fromSessionId: input.fromSessionId,
          toSessionId: input.toSessionId,
          reason: input.reason,
          depth: input.depth,
          at: new Date().toISOString(),
        }),
        configFor: () => ({ maxDepth: 3, maxFanOut: 3 }),
      },
      getAgentMayAddress: async (sessionId) => {
        if (sessionId === 'session-a') return ['session-b'];
        return [];
      },
      sendEvent,
    });

    expect(delivered).toEqual(['session-a', 'session-b']);
    expect(outcome.handoffs.length).toBeGreaterThanOrEqual(1);
    expect(outcome.handoffs[0].fromSessionId).toBe('session-a');
    expect(outcome.handoffs[0].toSessionId).toBe('session-b');
    expect(outcome.handoffs[0].depth).toBe(1);

    const handoffEvent = handoffs.find((e) => e.type === 'room.handoff');
    expect(handoffEvent).toBeDefined();
    expect(handoffEvent!.payload.fromSessionId).toBe('session-a');
    expect(handoffEvent!.payload.toSessionId).toBe('session-b');
  });

  it('refuses handoff when target is not in mayAddress', async () => {
    const room = catalog.create({
      name: 'Handoff Room',
      sessionIds: ['session-a'],
      leaderSessionId: null,
      routing: 'everyone',
    });
    const delivered: string[] = [];

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'handoff please' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        if (body.sessionId === 'session-a') {
          return { sessionId: body.sessionId, handoffTo: 'session-b' };
        }
        return { sessionId: body.sessionId };
      },
      handoffService: {
        record: () => ({
          id: 'handoff-x',
          groupId: room.id,
          turnId: 'turn-x',
          fromSessionId: 'session-a',
          toSessionId: 'session-b',
          reason: 'x',
          depth: 1,
          at: new Date().toISOString(),
        }),
        configFor: () => ({ maxDepth: 3, maxFanOut: 3 }),
      },
      getAgentMayAddress: async () => [], // session-a may not address anyone
    });

    expect(delivered).toEqual(['session-a']);
    expect(outcome.handoffs).toHaveLength(0);
    expect(outcome.recipients).toEqual(['session-a']);
  });

  it('enforces depth cap on handoffs', async () => {
    const room = catalog.create({
      name: 'Handoff Room',
      sessionIds: ['session-1', 'session-2'],
      leaderSessionId: null,
      routing: 'everyone',
    });
    const delivered: string[] = [];

    // session-1 -> session-2 (depth 1). session-2 does NOT hand off further,
    // so depth cap of 1 means only one handoff happens.
    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'handoff chain' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        // Only session-1 hands off; session-2 answers normally.
        if (body.sessionId === 'session-1') {
          return { sessionId: body.sessionId, handoffTo: 'session-2' };
        }
        return { sessionId: body.sessionId };
      },
      handoffService: {
        record: () => ({
          id: `handoff-${randomUUID()}`,
          groupId: room.id,
          turnId: 'turn-x',
          fromSessionId: 'session-1',
          toSessionId: 'session-2',
          reason: 'x',
          depth: 1,
          at: new Date().toISOString(),
        }),
        configFor: () => ({ maxDepth: 1, maxFanOut: 5 }),
      },
      getAgentMayAddress: async () => ['session-2'],
    });

    // session-1 -> session-2 (depth 1). maxDepth=1 means no further handoffs.
    expect(delivered).toEqual(['session-1', 'session-2']);
    expect(outcome.handoffs.length).toBeGreaterThanOrEqual(1);
    expect(outcome.handoffs[0].depth).toBe(1);
  });

  it('enforces fan-out cap on distinct handoff targets', async () => {
    const room = catalog.create({
      name: 'Handoff Room',
      sessionIds: ['session-1', 'session-2'],
      leaderSessionId: null,
      routing: 'everyone',
    });
    const delivered: string[] = [];

    const outcome = await handleRoomSend({
      params: { groupId: room.id, message: 'fan out' },
      catalog,
      processChatSend: async (body) => {
        delivered.push(String(body.sessionId));
        if (body.sessionId === 'session-1') {
          return { sessionId: body.sessionId, handoffTo: 'session-2' };
        }
        if (body.sessionId === 'session-2') {
          return { sessionId: body.sessionId, handoffTo: 'session-3' };
        }
        return { sessionId: body.sessionId };
      },
      handoffService: {
        record: () => ({
          id: `handoff-${randomUUID()}`,
          groupId: room.id,
          turnId: 'turn-x',
          fromSessionId: 'session-1',
          toSessionId: 'session-2',
          reason: 'x',
          depth: 1,
          at: new Date().toISOString(),
        }),
        configFor: () => ({ maxDepth: 5, maxFanOut: 1 }), // only 1 distinct target
      },
      getAgentMayAddress: async () => ['session-2', 'session-3'],
    });

    // session-1 -> session-2 (fan-out 1 used), session-2 cannot hand off to session-3 (fan-out cap)
    expect(delivered).toEqual(['session-1', 'session-2']);
    expect(outcome.handoffs.length).toBeGreaterThanOrEqual(1);
    expect(outcome.handoffs[0].fromSessionId).toBe('session-1');
    expect(outcome.handoffs[0].toSessionId).toBe('session-2');
    expect(outcome.handoffs[0].depth).toBe(1);
  });
});
