import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type {
  Channel,
  ClientId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../../src/domain/gateway/application/GatewayConversationService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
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

const alice: ConversationAuthContext = {
  userId: 'alice' as UserId,
  orgId: 'org-rpc' as OrgId,
  orgRole: 'owner',
  roles: [],
};

type ProcessChatSend = (
  body: Record<string, unknown>,
) => Promise<Record<string, unknown>>;

const defaultProcessChatSend: ProcessChatSend = async (body) => ({
  ok: true,
  messageId: `host-${String(body.message)}`,
});

function createDeps(
  service: GatewayConversationService,
  processChatSend: ProcessChatSend = defaultProcessChatSend,
): GatewayControlSocketDeps {
  return {
    conversationService: service,
    getAuthContext: () => alice,
    getUserId: () => alice.userId,
    processChatSend,
    opsControl: {
      resolveChatAttachments: (attachments: readonly unknown[]) => attachments,
    },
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

describe('Conversation RPC acceptance — phases 0 and 1', () => {
  it('creates and lists a channel through the control socket contract', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const deps = createDeps(new GatewayConversationService({ store }));

    const created = await rpc(deps, 'conversation.create', {
      name: 'general',
      visibility: 'public',
    });

    expect(created.error).toBeUndefined();
    const channel = (created.response as { conversation: Channel }).conversation;
    expect(channel).toMatchObject({
      name: 'general',
      orgId: alice.orgId,
      kind: 'channel',
      visibility: 'public',
    });

    const listed = await rpc(deps, 'conversation.list');
    expect(listed.error).toBeUndefined();
    const conversations = (listed.response as { conversations: readonly Channel[] }).conversations;
    expect(conversations.map((conversation) => conversation.id)).toContain(channel.id);
  });

  it('returns the same DM for repeated participants through the control socket', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const deps = createDeps(new GatewayConversationService({ store }));
    const params = {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'person', id: 'bob' },
      ],
      name: 'Alice and Bob',
    };

    const first = await rpc(deps, 'conversation.dm', params);
    const second = await rpc(deps, 'conversation.dm', params);

    expect(first.error).toBeUndefined();
    expect(second.error).toBeUndefined();
    const firstDm = (first.response as { conversation: Channel }).conversation;
    const secondDm = (second.response as { conversation: Channel }).conversation;
    expect(secondDm.id).toBe(firstDm.id);
    expect(firstDm.kind).toBe('dm');
  });

  it('replays a submitted clientId without duplicating the persisted message', async () => {
    const store = new SqliteGatewayConversationStore(tempDbPath());
    stores.push(store);
    const processChatSend = jest.fn(defaultProcessChatSend);
    const deps = createDeps(new GatewayConversationService({ store }), processChatSend);
    const created = await rpc(deps, 'conversation.create', {
      name: 'replay',
      visibility: 'public',
    });
    const channel = (created.response as { conversation: Channel }).conversation;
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

  it('survives a host restart and reconciles the clientId through RPC', async () => {
    const dbPath = tempDbPath();
    const store = new SqliteGatewayConversationStore(dbPath);
    stores.push(store);
    const deps = createDeps(new GatewayConversationService({ store }));
    const created = await rpc(deps, 'conversation.create', {
      name: 'restart',
      visibility: 'public',
    });
    const channel = (created.response as { conversation: Channel }).conversation;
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

    const listed = await rpc(restartedDeps, 'conversation.list');
    expect(listed.error).toBeUndefined();
    const conversations = (listed.response as { conversations: readonly Channel[] }).conversations;
    expect(conversations.map((conversation) => conversation.id)).toContain(channel.id);

    const reconciled = await rpc(restartedDeps, 'conversation.reconcile', { clientId });
    expect(reconciled.error).toBeUndefined();
    expect(reconciled.response).toMatchObject({
      status: 'found_completed',
      result: { ok: true, messageId: 'host-durable rpc message' },
    });
  });
});
