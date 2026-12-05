import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type {
  Channel,
  ClientId,
  ConversationMember,
  MessageId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import type { ConversationApprovalRecord } from '../../../../src/domain/gateway/application/GatewayConversationApprovalService.js';
import {
  GatewayConversationError,
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../../src/domain/gateway/application/GatewayConversationService.js';
import { GatewayConversationRealtimeService } from '../../../../src/domain/gateway/application/GatewayConversationRealtimeService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import { resolveThreadService } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketConversationSupport.js';
import type { GatewayControlSocketDeps } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketTypes.js';

const tempDirs: string[] = [];
const stores: SqliteGatewayConversationStore[] = [];

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-conversation-rpc-'));
  tempDirs.push(dir);
  return path.join(dir, 'conversations.sqlite');
}

function actor(
  userId: string,
  orgId: string,
  orgRole: 'owner' | 'admin' | 'member' = 'member',
  roles: readonly string[] = [],
): ConversationAuthContext {
  return {
    userId: userId as UserId,
    orgId: orgId as OrgId,
    orgRole,
    roles,
  };
}

const alice = actor('alice', 'org-rpc', 'owner');
const bob = actor('bob', 'org-rpc');
const carol = actor('carol', 'org-rpc');
const orgAdmin = actor('admin-rpc', 'org-rpc', 'admin');
const outsideAdmin = actor('mallory', 'org-rpc-b', 'admin');
const engineer = actor('eng-rpc', 'org-rpc', 'member', ['eng']);

type ProcessChatSend = (
  body: Record<string, unknown>,
) => Promise<Record<string, unknown>>;

const defaultProcessChatSend: ProcessChatSend = async (body) => ({
  ok: true,
  messageId: `host-${String(body.message)}`,
});

function createDeps(
  service: GatewayConversationService,
  auth: ConversationAuthContext = alice,
  processChatSend: ProcessChatSend = defaultProcessChatSend,
  extra: Partial<GatewayControlSocketDeps> = {},
): GatewayControlSocketDeps {
  return {
    conversationService: service,
    getAuthContext: () => auth,
    getUserId: () => auth.userId,
    processChatSend,
    opsControl: {
      resolveChatAttachments: (attachments: readonly unknown[]) => attachments,
    },
    ...extra,
  } as unknown as GatewayControlSocketDeps;
}

interface RpcResult {
  readonly response?: unknown;
  readonly error?: { readonly code: string; readonly message: string };
}

async function rpc(
  deps: GatewayControlSocketDeps,
  method: string,
  params: Record<string, unknown> = {},
): Promise<RpcResult> {
  let response: unknown;
  let error: { code: string; message: string } | undefined;
  await handleGatewayControlSocketMessage({
    rawMessage: JSON.stringify({ id: 'request-1', method, params }),
    state: { sessionId: 'session-rpc', heartbeat: null, unsubscribe: null, controlPlane: null },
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

function createdChannel(result: RpcResult): Channel {
  expect(result.error).toBeUndefined();
  return (result.response as { conversation: Channel }).conversation;
}

function listedIds(result: RpcResult): readonly string[] {
  expect(result.error).toBeUndefined();
  return (result.response as { conversations: readonly Channel[] }).conversations.map(
    (conversation) => conversation.id,
  );
}

function membersOf(result: RpcResult): readonly ConversationMember[] {
  expect(result.error).toBeUndefined();
  return (result.response as { members: readonly ConversationMember[] }).members;
}

function thrownCode(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error: unknown) {
    return error instanceof GatewayConversationError ? error.code : 'unexpected';
  }
}

describe('Conversation RPC acceptance — phases 0, 1 and 2', () => {
  it('creates and lists a channel through the control socket contract', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const deps = createDeps(new GatewayConversationService({ store }));

    const channel = createdChannel(await rpc(deps, 'conversation.create', {
      name: 'general',
      visibility: 'public',
    }));

    expect(channel).toMatchObject({
      name: 'general',
      orgId: alice.orgId,
      kind: 'channel',
      visibility: 'public',
    });
    expect(listedIds(await rpc(deps, 'conversation.list'))).toContain(channel.id);
  });

  it('returns the same DM for repeated person-person and person-agent participants', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const deps = createDeps(new GatewayConversationService({ store }));
    const personParams = {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'person', id: 'bob' },
      ],
      name: 'Alice and Bob',
    };
    const agentParams = {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'agent', id: 'agent-ops' },
      ],
      name: 'Alice and Ops',
    };

    const firstDm = createdChannel(await rpc(deps, 'conversation.dm', personParams));
    const secondDm = createdChannel(await rpc(deps, 'conversation.dm', personParams));
    const firstAgentDm = createdChannel(await rpc(deps, 'conversation.dm', agentParams));
    const secondAgentDm = createdChannel(await rpc(deps, 'conversation.dm', agentParams));

    expect(secondDm.id).toBe(firstDm.id);
    expect(firstDm.kind).toBe('dm');
    expect(secondAgentDm.id).toBe(firstAgentDm.id);
    expect(firstAgentDm.dmKey).toBe('a:agent-ops|u:alice');
  });

  it('isolates organizations and protects DMs and user-only channels from admins', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const aliceDeps = createDeps(service, alice);

    const privateChannel = createdChannel(await rpc(aliceDeps, 'conversation.create', {
      name: 'private-proj',
      visibility: 'private',
    }));
    const dm = createdChannel(await rpc(aliceDeps, 'conversation.dm', {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'person', id: 'bob' },
      ],
    }));
    const userOnly = createdChannel(await rpc(aliceDeps, 'conversation.create', {
      name: 'alice-notes',
      visibility: 'user_only',
    }));

    expect(listedIds(await rpc(createDeps(service, outsideAdmin), 'conversation.list'))).toEqual([]);
    expect((await rpc(createDeps(service, outsideAdmin), 'conversation.get', {
      conversationId: privateChannel.id,
    })).error?.code).toBe('not_found');

    const adminIds = listedIds(await rpc(createDeps(service, orgAdmin), 'conversation.list'));
    expect(adminIds).toContain(privateChannel.id);
    expect(adminIds).not.toContain(dm.id);
    expect(adminIds).not.toContain(userOnly.id);
    expect((await rpc(createDeps(service, orgAdmin), 'conversation.get', {
      conversationId: dm.id,
    })).error?.code).toBe('forbidden');
    expect((await rpc(createDeps(service, orgAdmin), 'conversation.get', {
      conversationId: userOnly.id,
    })).error?.code).toBe('forbidden');

    expect(listedIds(await rpc(createDeps(service, bob), 'conversation.list'))).toContain(dm.id);
  });

  it('grants and revokes role-restricted access through the control socket', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });

    const channel = createdChannel(await rpc(createDeps(service, alice), 'conversation.create', {
      name: 'eng-only',
      visibility: 'role_restricted',
      audienceRoleIds: ['eng'],
    }));

    const engineerView = await rpc(createDeps(service, engineer), 'conversation.get', {
      conversationId: channel.id,
    });
    expect(engineerView.error).toBeUndefined();
    expect((engineerView.response as { conversation: Channel }).conversation.id).toBe(channel.id);
    expect((await rpc(createDeps(service, bob), 'conversation.get', {
      conversationId: channel.id,
    })).error?.code).toBe('forbidden');
    expect((await rpc(createDeps(service, bob), 'conversation.join', {
      conversationId: channel.id,
    })).error?.code).toBe('forbidden');
  });

  it('creates polymorphic members, toggles agent autoReply, and manages membership', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const aliceDeps = createDeps(service, alice);

    const channel = createdChannel(await rpc(aliceDeps, 'conversation.create', {
      name: 'ops',
      visibility: 'public',
      members: [{ memberType: 'agent', memberId: 'agent-ops', autoReply: true }],
    }));
    expect(channel.memberSessionIds).toEqual(['agent-ops']);

    const initialMembers = membersOf(await rpc(aliceDeps, 'conversation.get', {
      conversationId: channel.id,
    }));
    expect(initialMembers).toEqual(expect.arrayContaining([
      expect.objectContaining({ memberType: 'person', memberId: 'alice', role: 'owner' }),
      expect.objectContaining({ memberType: 'agent', memberId: 'agent-ops', autoReply: true }),
    ]));

    const toggled = await rpc(aliceDeps, 'conversation.members.update', {
      conversationId: channel.id,
      memberType: 'agent',
      memberId: 'agent-ops',
      autoReply: false,
    });
    expect(toggled.error).toBeUndefined();
    expect((toggled.response as { member: ConversationMember }).member.autoReply).toBe(false);

    const added = await rpc(aliceDeps, 'conversation.members.add', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'bob',
      role: 'admin',
    });
    expect(added.error).toBeUndefined();
    expect((added.response as { member: ConversationMember }).member).toMatchObject({
      memberType: 'person',
      memberId: 'bob',
      role: 'admin',
    });

    expect((await rpc(aliceDeps, 'conversation.members.remove', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'bob',
    })).error).toBeUndefined();

    const bobDeps = createDeps(service, bob);
    expect((await rpc(bobDeps, 'conversation.join', { conversationId: channel.id })).error)
      .toBeUndefined();
    expect((await rpc(bobDeps, 'conversation.leave', { conversationId: channel.id })).error)
      .toBeUndefined();

    const finalMembers = membersOf(await rpc(aliceDeps, 'conversation.get', {
      conversationId: channel.id,
    }));
    expect(finalMembers.some(
      (member) => member.memberType === 'person' && member.memberId === 'bob',
    )).toBe(false);
  });

  it('refuses agent autoReply changes in direct messages and user-only channels', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const aliceDeps = createDeps(service, alice);

    const dm = createdChannel(await rpc(aliceDeps, 'conversation.dm', {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'agent', id: 'agent-ops' },
      ],
    }));
    const userOnly = createdChannel(await rpc(aliceDeps, 'conversation.create', {
      name: 'alice-notes',
      visibility: 'user_only',
    }));

    const toggleAutoReply = (
      deps: GatewayControlSocketDeps,
      conversationId: string,
    ): Promise<RpcResult> => rpc(deps, 'conversation.members.update', {
      conversationId,
      memberType: 'agent',
      memberId: 'agent-ops',
      autoReply: false,
    });

    // A non-participant must not reach into someone else's DM.
    expect((await toggleAutoReply(createDeps(service, bob), dm.id)).error?.code)
      .toBe('forbidden');
    // Direct messages are immutable even for their participants.
    expect((await toggleAutoReply(aliceDeps, dm.id)).error?.code).toBe('forbidden');
    // User-only channels are immutable for everyone, including their creator.
    expect((await toggleAutoReply(createDeps(service, orgAdmin), userOnly.id)).error?.code)
      .toBe('forbidden');
    expect((await toggleAutoReply(aliceDeps, userOnly.id)).error?.code).toBe('forbidden');

    expect(store.getMember(alice.orgId, dm.id, 'agent', 'agent-ops')?.autoReply).toBe(true);
  });

  it('rejects malformed visibility and member inputs instead of coercing them', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const deps = createDeps(new GatewayConversationService({ store }));

    expect((await rpc(deps, 'conversation.create', {
      name: 'bad-visibility',
      visibility: 'secret',
    })).error?.code).toBe('invalid_params');
    expect((await rpc(deps, 'conversation.create', {
      name: 'no-audience',
      visibility: 'role_restricted',
    })).error?.code).toBe('invalid_params');
    expect((await rpc(deps, 'conversation.create', {
      name: 'bad-member',
      visibility: 'public',
      members: [{ memberType: 'robot', memberId: 'r2d2' }],
    })).error?.code).toBe('invalid_params');
    expect((await rpc(deps, 'conversation.dm', {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'robot', id: 'r2d2' },
      ],
    })).error?.code).toBe('invalid_params');

    const channel = createdChannel(await rpc(deps, 'conversation.create', {
      name: 'valid',
      visibility: 'public',
    }));
    expect((await rpc(deps, 'conversation.members.update', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'alice',
      autoReply: false,
    })).error?.code).toBe('invalid_params');
    expect((await rpc(deps, 'conversation.members.add', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'bob',
      autoReply: true,
    })).error?.code).toBe('invalid_params');
    expect((await rpc(deps, 'conversation.create', {
      name: 'bad-auto-reply',
      visibility: 'public',
      members: [{ memberType: 'person', memberId: 'bob', autoReply: true }],
    })).error?.code).toBe('invalid_params');
  });

  it('replays a submitted clientId without duplicating the persisted message', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const processChatSend = jest.fn(defaultProcessChatSend);
    const deps = createDeps(new GatewayConversationService({ store }), alice, processChatSend);
    const channel = createdChannel(await rpc(deps, 'conversation.create', {
      name: 'replay',
      visibility: 'public',
    }));
    const clientId = 'client-rpc-replay' as ClientId;
    const params = {
      conversationId: channel.id,
      clientId,
      body: 'hello once',
    };

    const first = await rpc(deps, 'conversation.send', params);
    const replay = await rpc(deps, 'conversation.send', params);

    expect(first.error).toBeUndefined();
    expect(replay.error).toBeUndefined();
    const firstReceipt = first.response as {
      readonly clientId: ClientId;
      readonly replayed: boolean;
      readonly result: unknown;
    };
    const replayReceipt = replay.response as typeof firstReceipt;
    expect(firstReceipt.clientId).toBe(clientId);
    expect(firstReceipt.replayed).toBe(false);
    expect(replayReceipt.replayed).toBe(true);
    expect(replayReceipt.result).toEqual(firstReceipt.result);

    expect(processChatSend).toHaveBeenCalledTimes(1);
    expect(store.getSubmission(alice.orgId, alice.userId, clientId)).toMatchObject({
      state: 'completed',
      result: { ok: true, messageId: 'host-hello once' },
    });
    const audit = store.listAudit(alice.orgId, channel.id);
    expect(audit.filter((event) => event.action === 'message.sent')).toHaveLength(1);
    expect(audit.filter((event) => event.action === 'message.replayed')).toHaveLength(1);
  });

  it('publishes message.created with the host message id and never synthesizes one', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const processChatSend = jest.fn(async (body: Record<string, unknown>) => (
      String(body.message) === 'without id'
        ? { ok: true }
        : String(body.message) === 'failed send'
          ? { ok: false, messageId: 'host-failed' }
          : { ok: true, messageId: `host-real-${String(body.message)}` }
    ));
    const deps = createDeps(service, alice, processChatSend, { realtimeService: realtime });
    const channel = createdChannel(await rpc(deps, 'conversation.create', {
      name: 'message-events',
      visibility: 'public',
    }));

    const sent = await rpc(deps, 'conversation.send', {
      conversationId: channel.id,
      clientId: 'client-real-id',
      body: 'hello',
    });
    expect(sent.error).toBeUndefined();
    expect((sent.response as { result: { messageId: string } }).result.messageId)
      .toBe('host-real-hello');

    const replay = await rpc(deps, 'conversation.send', {
      conversationId: channel.id,
      clientId: 'client-real-id',
      body: 'hello',
    });
    expect(replay.error).toBeUndefined();

    const missing = await rpc(deps, 'conversation.send', {
      conversationId: channel.id,
      clientId: 'client-missing-id',
      body: 'without id',
    });
    expect(missing.error).toBeUndefined();

    const failed = await rpc(deps, 'conversation.send', {
      conversationId: channel.id,
      clientId: 'client-failed',
      body: 'failed send',
    });
    expect(failed.error).toBeUndefined();

    const { events } = realtime.resumeFromCursor(alice, 'device-message-events', 0);
    const created = events.filter((event) => event.type === 'message.created');
    expect(created).toHaveLength(1);
    expect(created[0]!.conversationId).toBe(channel.id);
    expect(created[0]!.payload).toMatchObject({
      messageId: 'host-real-hello',
      authorId: 'alice',
    });
    expect(JSON.stringify(created)).not.toContain('msg-client-real-id');
    expect(JSON.stringify(created)).not.toContain('msg-client-missing-id');
    expect(JSON.stringify(created)).not.toContain('host-failed');
  });

  it('parses local member mentions on conversation.send and notifies only addressed people', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const deps = createDeps(service, alice, defaultProcessChatSend, { realtimeService: realtime });
    const channel = createdChannel(await rpc(deps, 'conversation.create', {
      name: 'mentions',
      visibility: 'public',
    }));
    await rpc(deps, 'conversation.members.add', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'bob',
    });
    await rpc(deps, 'conversation.members.add', {
      conversationId: channel.id,
      memberType: 'agent',
      memberId: 'agent-session-1',
    });

    const body = 'hello @bob, @agent-session-1 and @ghost, not mail@bob';
    const sent = await rpc(deps, 'conversation.send', {
      conversationId: channel.id,
      clientId: 'client-mentions',
      body,
    });
    expect(sent.error).toBeUndefined();

    const [message] = resolveThreadService(deps).listConversationMessages(alice, channel.id);
    expect(message?.mentions).toEqual([
      { type: 'person', id: 'bob' },
      { type: 'agent', id: 'agent-session-1' },
    ]);

    const notifications = store.listMentionNotifications(alice.orgId, 'bob' as UserId, true);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      conversationId: channel.id,
      messageId: `host-${body}`,
      authorId: 'alice',
    });

    const { events } = realtime.resumeFromCursor(bob, 'device-bob-mentions', 0);
    const created = events.filter((event) => event.type === 'message.created');
    expect(created).toHaveLength(1);
    expect(created[0]!.payload).toMatchObject({ mentionedUserIds: ['bob'] });
    const mentionEvents = events.filter((event) => event.type === 'mention.created');
    expect(mentionEvents).toHaveLength(1);
    expect(mentionEvents[0]!.payload).toMatchObject({ userId: 'bob' });
  });

  it('sanitizes unexpected storage errors instead of leaking SQL internals', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const deps = createDeps(service, alice);
    const spy = jest.spyOn(store, 'saveChannel').mockImplementation(() => {
      const error = new Error('UNIQUE constraint failed: host_channels.org_id, host_channels.id');
      Object.assign(error, { code: 'ERR_SQLITE_ERROR', errcode: 1555, errstr: 'constraint failed' });
      throw error;
    });

    const response = await rpc(deps, 'conversation.create', {
      name: 'leaky',
      visibility: 'public',
    });

    expect(response.error?.code).toBe('request_failed');
    expect(response.error?.message).not.toContain('host_channels');
    expect(response.error?.message).not.toContain('UNIQUE constraint');
    spy.mockRestore();
  });

  it('publishes message.created when an approved conversation.send executes', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const realtime = new GatewayConversationRealtimeService(service, { persistence: store });
    const channel = service.createChannel(alice, { name: 'approved-send', visibility: 'public' });
    const approval: ConversationApprovalRecord = {
      id: 'apr-conversation-send',
      orgId: alice.orgId,
      conversationId: channel.id,
      messageId: 'm-approval-request' as MessageId,
      action: 'conversation.send',
      actionPayload: { conversationId: channel.id, body: 'approved hello' },
      requestedBy: 'agent-ops',
      requestedTo: alice.userId,
      status: 'pending',
      humanWaiting: true,
      executionStatus: 'not_started',
      expiresAt: null,
      createdAt: 1_000,
      decidedAt: null,
      decidedBy: null,
      executedAt: null,
      revision: 1,
    };
    store.saveApproval(approval);
    const processChatSend = jest.fn(async () => ({
      ok: true,
      messageId: 'host-approved-1',
    }));
    const deps = createDeps(service, alice, processChatSend, { realtimeService: realtime });

    const decided = await rpc(deps, 'conversation.approval.decide', {
      approvalId: approval.id,
      decision: 'approve',
    });
    expect(decided.error).toBeUndefined();
    expect(processChatSend).toHaveBeenCalledTimes(1);

    const { events } = realtime.resumeFromCursor(alice, 'device-approval', 0);
    const created = events.filter((event) => event.type === 'message.created');
    expect(created).toHaveLength(1);
    expect(created[0]!.conversationId).toBe(channel.id);
    expect(created[0]!.payload).toMatchObject({ messageId: 'host-approved-1' });
  });

  it('survives a host restart and reconciles the clientId through RPC', async () => {
    const dbPath = tempDbPath();
    const store = new SqliteGatewayConversationStore(dbPath);
    stores.push(store);
    const deps = createDeps(new GatewayConversationService({ store }));
    const channel = createdChannel(await rpc(deps, 'conversation.create', {
      name: 'restart',
      visibility: 'public',
    }));
    const clientId = 'client-rpc-restart' as ClientId;

    const sent = await rpc(deps, 'conversation.send', {
      conversationId: channel.id,
      clientId,
      body: 'durable rpc message',
    });
    expect(sent.error).toBeUndefined();
    store.close();

    const reopened = new SqliteGatewayConversationStore(dbPath);
    stores.push(reopened);
    const restartedDeps = createDeps(new GatewayConversationService({ store: reopened }));

    expect(listedIds(await rpc(restartedDeps, 'conversation.list'))).toContain(channel.id);

    const reconciled = await rpc(restartedDeps, 'conversation.reconcile', { clientId });
    expect(reconciled.error).toBeUndefined();
    expect(reconciled.response).toMatchObject({
      status: 'found_completed',
      result: { ok: true, messageId: 'host-durable rpc message' },
    });
  });

  it('rejects non-string wire values instead of silently coercing them', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const deps = createDeps(new GatewayConversationService({ store }));
    const channel = createdChannel(await rpc(deps, 'conversation.create', {
      name: 'strict-strings',
      visibility: 'public',
    }));

    const invalid: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
      ['conversation.get', { conversationId: 123 }],
      ['conversation.update', { conversationId: { id: channel.id }, name: 'renamed' }],
      ['conversation.members.add', {
        conversationId: channel.id,
        memberType: 'person',
        memberId: 42,
      }],
      ['conversation.send', { conversationId: channel.id, clientId: 42, body: 'hi' }],
      ['conversation.send', {
        conversationId: channel.id,
        clientId: 'client-strict',
        body: { text: 'hi' },
      }],
      ['conversation.typing.set', { conversationId: channel.id, active: 'yes' }],
      ['thread.reply', { conversationId: channel.id, rootMessageId: 'root-1', body: 42 }],
      ['message.update', { conversationId: channel.id, messageId: {}, body: 'edited' }],
      ['invite.revoke', { code: 99 }],
      ['decision.get', { decisionId: 7 }],
      ['space.members.updateRole', { spaceId: 7, memberId: 'bob', role: 'member' }],
      ['conversation.create', {
        name: 'bad-audience',
        visibility: 'role_restricted',
        audienceRoleIds: [42],
      }],
    ];

    for (const [method, params] of invalid) {
      const result = await rpc(deps, method, params);
      expect({ method, code: result.error?.code }).toEqual({ method, code: 'invalid_params' });
    }

    expect((await rpc(deps, 'conversation.get', { conversationId: channel.id })).error)
      .toBeUndefined();
  });

  it('refuses DM updates and protects the last owner from removal', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const aliceDeps = createDeps(service, alice);

    const dm = createdChannel(await rpc(aliceDeps, 'conversation.dm', {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'person', id: 'bob' },
      ],
    }));
    expect((await rpc(aliceDeps, 'conversation.update', {
      conversationId: dm.id,
      name: 'renamed-dm',
    })).error?.code).toBe('invalid_params');
    expect((await rpc(aliceDeps, 'conversation.get', { conversationId: dm.id }))
      .response).toMatchObject({ conversation: { name: dm.name } });

    const channel = createdChannel(await rpc(aliceDeps, 'conversation.create', {
      name: 'owners',
      visibility: 'public',
    }));
    expect((await rpc(aliceDeps, 'conversation.members.remove', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'alice',
    })).error?.code).toBe('forbidden');
    expect(store.getMember(alice.orgId, channel.id, 'person', 'alice')?.leftAt).toBeNull();

    expect((await rpc(aliceDeps, 'conversation.members.add', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'bob',
      role: 'admin',
    })).error).toBeUndefined();

    const bobDeps = createDeps(service, bob);
    expect((await rpc(bobDeps, 'conversation.members.remove', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'alice',
    })).error?.code).toBe('forbidden');
    expect((await rpc(bobDeps, 'conversation.members.remove', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'bob',
    })).error?.code).toBe('forbidden');

    expect((await rpc(bobDeps, 'conversation.members.add', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'carol',
    })).error).toBeUndefined();

    // Revoking bob's admin role removes his management access.
    expect((await rpc(aliceDeps, 'conversation.members.remove', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'bob',
    })).error).toBeUndefined();
    expect((await rpc(bobDeps, 'conversation.members.remove', {
      conversationId: channel.id,
      memberType: 'person',
      memberId: 'carol',
    })).error?.code).toBe('forbidden');
  });

  it('enforces space membership authorization and role revocation', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const service = new GatewayConversationService({ store });
    const owner = actor('alice', 'org-rpc', 'owner');
    const space = service.createSpace(owner, { name: 'Strict Space' });

    const bobInvite = service.createSpaceInvite(owner, {
      spaceId: space.id,
      kind: 'person',
      role: 'member',
    });
    service.acceptSpaceInvite(bob, bobInvite.code);
    const carolInvite = service.createSpaceInvite(owner, {
      spaceId: space.id,
      kind: 'person',
      role: 'member',
    });
    service.acceptSpaceInvite(carol, carolInvite.code);

    service.updateSpaceMemberRole(owner, space.id, 'person', 'bob', 'admin');
    expect(thrownCode(() =>
      service.updateSpaceMemberRole(bob, space.id, 'person', 'carol', 'admin'),
    )).toBeNull();

    service.updateSpaceMemberRole(owner, space.id, 'person', 'bob', 'member');
    expect(thrownCode(() =>
      service.updateSpaceMemberRole(bob, space.id, 'person', 'carol', 'member'),
    )).toBe('forbidden');
    expect(thrownCode(() =>
      service.removeSpaceMember(bob, space.id, 'person', 'carol'),
    )).toBe('forbidden');

    expect(thrownCode(() =>
      service.updateSpaceMemberRole(owner, space.id, 'person', 'alice', 'member'),
    )).toBe('forbidden');
    expect(thrownCode(() =>
      service.removeSpaceMember(owner, space.id, 'person', 'alice'),
    )).toBe('forbidden');

    const outsideDeps = createDeps(service, outsideAdmin);
    expect((await rpc(outsideDeps, 'space.members.list', { spaceId: space.id }))
      .error?.code).toBe('forbidden');
    expect((await rpc(outsideDeps, 'space.members.remove', {
      spaceId: space.id,
      memberType: 'person',
      memberId: 'carol',
    })).error?.code).toBe('forbidden');
  });
});
