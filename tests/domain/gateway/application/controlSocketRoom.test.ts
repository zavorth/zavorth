import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GatewaySessionGroupCatalogService } from '../../../../src/domain/gateway/application/GatewaySessionGroupCatalogService.js';
import { GatewayRoomRoutingService } from '../../../../src/domain/gateway/application/GatewayRoomRoutingService.js';
import {
  handleRoomSend,
  type GatewayRoomEventSender,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketRoom.js';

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
      'room.assignment',
      'room.assignment',
    ]);
    expect(events[0].payload).toEqual(
      expect.objectContaining({
        groupId: room.id,
        policy: 'everyone',
        recipients: ['session-a', 'session-b'],
        originSessionId: 'session-operator',
      }),
    );
    expect(events[1].payload).toEqual(
      expect.objectContaining({ sessionId: 'session-a', ok: true }),
    );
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
});
