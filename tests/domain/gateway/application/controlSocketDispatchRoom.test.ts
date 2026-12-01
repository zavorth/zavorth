import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type {
  GatewayControlSocketDeps,
  GatewayConnectionState,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketTypes.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import { GatewayRoomRoutingService } from '../../../../src/domain/gateway/application/GatewayRoomRoutingService.js';

describe('room.send on the control socket', () => {
  let tempDir: string;
  let catalogFile: string;
  let delivered: string[];
  let events: { type: string; payload: Record<string, unknown> }[];
  let responses: { id: string | null; result: unknown }[];
  let errors: { id: string | null; code: string; message: string }[];

  const state: GatewayConnectionState = {
    sessionId: 'session-operator',
    heartbeat: null,
    unsubscribe: null,
    controlPlane: null,
  };

  const deps = {
    processChatSend: async (body: Record<string, unknown>) => {
      delivered.push(String(body.sessionId));
      const message = String(body.message ?? '');
      return {
        sessionId: body.sessionId,
        snapshot: {
          messages: [
            { id: 'user-row', role: 'user', content: message, createdAt: new Date().toISOString() },
            {
              id: 'assistant-row',
              role: 'assistant',
              content: `reply from ${String(body.sessionId)}`,
              createdAt: new Date().toISOString(),
            },
          ],
        },
      };
    },
  } as unknown as GatewayControlSocketDeps;

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-room-socket-'));
    catalogFile = path.join(tempDir, 'groups.json');
    // The catalog and the transcript are process-wide singletons: point them
    // at the temp folder before the first use so the test never touches the
    // real runtime files.
    process.env.ZAVORTH_GATEWAY_SESSION_GROUPS_FILE = catalogFile;
    process.env.ZAVORTH_GATEWAY_ROOM_TRANSCRIPTS_DIR = path.join(tempDir, 'rooms');
  });

  afterAll(() => {
    delete process.env.ZAVORTH_GATEWAY_SESSION_GROUPS_FILE;
    delete process.env.ZAVORTH_GATEWAY_ROOM_TRANSCRIPTS_DIR;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    delivered = [];
    events = [];
    responses = [];
    errors = [];
    deps.roomRouting = undefined;
  });

  const send = async (method: string, params: Record<string, unknown>) => {
    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({ jsonrpc: '2.0', id: 'req-1', method, params }),
      state,
      deps,
      activateSession: async () => {},
      sendResponse: (id, result) => {
        responses.push({ id, result });
      },
      sendError: (id, code, message) => {
        errors.push({ id, code, message });
      },
      sendEvent: (type, payload) => {
        events.push({ type, payload: payload as Record<string, unknown> });
      },
    });
  };

  const createRoom = async (
    routing: 'everyone' | 'lead' | 'auto',
    leaderSessionId: string | null,
  ) => {
    await send('sessions.groups.create', {
      name: 'Launch Team',
      sessionIds: ['session-a', 'session-b'],
      leaderSessionId,
      routing,
    });
    const created = responses[responses.length - 1].result as { id: string };
    responses = [];
    return created.id;
  };

  it('routes a room message to the members the policy picks', async () => {
    const groupId = await createRoom('lead', 'session-b');

    await send('room.send', { groupId, message: 'status?' });

    expect(errors).toEqual([]);
    expect(delivered).toEqual(['session-b']);
    const outcome = responses[responses.length - 1].result as {
      policy: string;
      recipients: string[];
      assignments: { sessionId: string; ok: boolean }[];
    };
    expect(outcome.policy).toBe('lead');
    expect(outcome.recipients).toEqual(['session-b']);
    expect(outcome.assignments).toEqual([{ sessionId: 'session-b', ok: true }]);
  });

  it('uses the semantic router supplied by host composition for auto rooms', async () => {
    let evaluatedRoles: readonly string[] = [];
    deps.roomRouting = new GatewayRoomRoutingService({
      evaluate: async ({ candidates }) => {
        evaluatedRoles = candidates.map((candidate) => candidate.role ?? '');
        return candidates.map((candidate, index) => ({
          candidate,
          score: index === 1 ? 0.95 : 0.05,
          matchedTerms: [],
          rationale: index === 1 ? 'The request needs a security review.' : 'Database work was not requested.',
        }));
      },
    });
    await send('sessions.groups.create', {
      name: 'Semantic Team',
      sessionIds: ['session-a', 'session-b'],
      routing: 'auto',
      members: [
        { sessionId: 'session-a', name: 'Database Expert', role: 'SQL and schema migrations' },
        { sessionId: 'session-b', name: 'Security Auditor', role: 'Permissions and threat analysis' },
      ],
    });
    const created = responses[responses.length - 1].result as { id: string };
    responses = [];

    await send('room.send', { groupId: created.id, message: 'Review our access control risks' });

    expect(errors).toEqual([]);
    expect(evaluatedRoles).toEqual(['SQL and schema migrations', 'Permissions and threat analysis']);
    expect(delivered).toEqual(['session-b']);
    expect(responses[0]?.result).toEqual(expect.objectContaining({
      strategy: 'content',
      recipients: ['session-b'],
      evaluations: expect.arrayContaining([
        expect.objectContaining({ sessionId: 'session-b', score: 0.95 }),
      ]),
    }));
  });

  it('announces the routing and every assignment as host events', async () => {
    const groupId = await createRoom('everyone', null);

    await send('room.send', { groupId, message: 'status?' });

    expect(events.map((event) => event.type)).toEqual([
      'room.routed',
      'room.message',
      'room.message',
      'room.assignment',
      'room.message',
      'room.assignment',
    ]);
    expect(events[0].payload).toEqual(
      expect.objectContaining({
        groupId,
        policy: 'everyone',
        recipients: ['session-a', 'session-b'],
      }),
    );
  });

  it('answers an unknown room with an error instead of a silent success', async () => {
    await send('room.send', { groupId: 'group-missing', message: 'status?' });

    expect(delivered).toEqual([]);
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('not_found');
  });

  it('answers a message-less request with an error', async () => {
    const groupId = await createRoom('everyone', null);

    await send('room.send', { groupId, message: '   ' });

    expect(delivered).toEqual([]);
    expect(errors[0].code).toBe('invalid_params');
  });

  it('rejects clearing the leader of a lead room', async () => {
    const groupId = await createRoom('lead', 'session-b');

    await send('sessions.groups.update', { groupId, leaderSessionId: null });

    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('invalid_params');
    expect(errors[0].message).toMatch(/needs a leader session/);
  });

  it('clears the leader of a room that does not need one', async () => {
    const groupId = await createRoom('everyone', 'session-b');

    await send('sessions.groups.update', { groupId, leaderSessionId: null });

    expect(errors).toEqual([]);
    const updated = responses[responses.length - 1].result as { leaderSessionId: string | null };
    expect(updated.leaderSessionId).toBeNull();
  });

  it('rejects an unknown routing policy', async () => {
    await send('sessions.groups.create', {
      name: 'Probe Invalid',
      sessionIds: ['session-a'],
      routing: 'policy-que-nao-existe',
    });

    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe('invalid_params');
    expect(errors[0].message).toMatch(/Unknown room routing policy/);
  });

  it('keeps what the room said and reads it back with room.history', async () => {
    const groupId = await createRoom('everyone', null);

    await send('room.send', { groupId, message: 'status?' });
    expect(errors).toEqual([]);

    await send('room.history', { groupId });
    expect(errors).toEqual([]);
    const page = responses[responses.length - 1].result as {
      groupId: string;
      entries: { role: string; sessionId: string | null; content: string; turnId: string }[];
      hasMore: boolean;
    };

    expect(page.groupId).toBe(groupId);
    expect(page.hasMore).toBe(false);
    expect(page.entries.map((entry) => entry.content)).toEqual([
      'status?',
      'reply from session-a',
      'reply from session-b',
    ]);
    expect(page.entries[0].role).toBe('user');
    expect(page.entries[0].sessionId).toBeNull();
    expect(page.entries[1].sessionId).toBe('session-a');
    const turnIds = new Set(page.entries.map((entry) => entry.turnId));
    expect(turnIds.size).toBe(1);
  });

  it('reads an empty history for a room that never spoke', async () => {
    await send('room.history', { groupId: 'group-silent' });

    expect(errors).toEqual([]);
    const page = responses[responses.length - 1].result as { entries: unknown[] };
    expect(page.entries).toEqual([]);
  });

  it('takes the room transcript down with the room', async () => {
    const groupId = await createRoom('everyone', null);
    await send('room.send', { groupId, message: 'status?' });
    await send('room.history', { groupId });
    const before = responses[responses.length - 1].result as { entries: unknown[] };
    expect(before.entries.length).toBeGreaterThan(0);

    await send('sessions.groups.delete', { groupId });
    expect(errors).toEqual([]);

    await send('room.history', { groupId });
    const after = responses[responses.length - 1].result as { entries: unknown[] };
    expect(after.entries).toEqual([]);
  });
});
