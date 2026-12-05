import { describe, expect, it, vi, type Mock } from 'vitest';
import type { GatewayClient } from '@zavorth/gateway-client-core';
import { dispatchGatewayRpc } from '../electron/bridge/gateway/GatewayRpcRouter';

type RoutedMethod =
  | 'waitUntilReady'
  | 'getCapabilities'
  | 'createSession'
  | 'listSessions'
  | 'subscribeSession'
  | 'getSessionHistory'
  | 'sendMessage'
  | 'closeSession'
  | 'deleteSession'
  | 'rewindSession'
  | 'listAgents'
  | 'createAgent'
  | 'updateAgent'
  | 'createGroup'
  | 'listGroups'
  | 'updateGroup'
  | 'deleteGroup'
  | 'sendRoomMessage'
  | 'getMcpCatalog'
  | 'addMcpServer'
  | 'testMcpServer'
  | 'listApprovals'
  | 'listConversations'
  | 'createConversation'
  | 'createOrGetDm'
  | 'getConversation'
  | 'joinConversation'
  | 'leaveConversation'
  | 'addConversationMember'
  | 'removeConversationMember'
  | 'updateConversationMember'
  | 'getConversationRealtimeState'
  | 'markConversationRead'
  | 'markConversationThreadRead'
  | 'setConversationPresence'
  | 'sendConversationMessage'
  | 'removeSpaceMember'
  | 'listConversationApprovals'
  | 'resolveApproval'
  | 'requestSpendApproval'
  | 'getSpendApprovalStatus'
  | 'getCostCapLimits'
  | 'setCostCapLimits'
  | 'estimateToolCost'
  | 'setRuntimeConfig'
  | 'patchSession'
  | 'interruptSession'
  | 'readCanvasDocument'
  | 'writeCanvasDocument'
  | 'generateCanvasDocument';

const routedMethods: readonly RoutedMethod[] = [
  'waitUntilReady',
  'getCapabilities',
  'createSession',
  'listSessions',
  'subscribeSession',
  'getSessionHistory',
  'sendMessage',
  'closeSession',
  'deleteSession',
  'rewindSession',
  'listAgents',
  'createAgent',
  'updateAgent',
  'createGroup',
  'listGroups',
  'updateGroup',
  'deleteGroup',
  'sendRoomMessage',
  'getMcpCatalog',
  'addMcpServer',
  'testMcpServer',
  'listApprovals',
  'listConversations',
  'createConversation',
  'createOrGetDm',
  'getConversation',
  'joinConversation',
  'leaveConversation',
  'addConversationMember',
  'removeConversationMember',
  'updateConversationMember',
  'getConversationRealtimeState',
  'markConversationRead',
  'markConversationThreadRead',
  'setConversationPresence',
  'sendConversationMessage',
  'removeSpaceMember',
  'listConversationApprovals',
  'resolveApproval',
  'requestSpendApproval',
  'getSpendApprovalStatus',
  'getCostCapLimits',
  'setCostCapLimits',
  'estimateToolCost',
  'setRuntimeConfig',
  'patchSession',
  'interruptSession',
  'readCanvasDocument',
  'writeCanvasDocument',
  'generateCanvasDocument',
];

function clientDouble(): { client: GatewayClient; spies: Record<RoutedMethod, Mock> } {
  const spies = Object.fromEntries(
    routedMethods.map((method) => [method, vi.fn(async () => ({ routed: method }))]),
  ) as Record<RoutedMethod, Mock>;
  return { client: spies as unknown as GatewayClient, spies };
}

const directRoutes = [
  ['session.create', 'createSession'],
  ['session.list', 'listSessions'],
  ['subscribe', 'subscribeSession'],
  ['chat.history', 'getSessionHistory'],
  ['chat.send', 'sendMessage'],
  ['session.rewind', 'rewindSession'],
  ['agents.list', 'listAgents'],
  ['agents.create', 'createAgent'],
  ['agents.update', 'updateAgent'],
  ['sessions.groups.create', 'createGroup'],
  ['sessions.groups.list', 'listGroups'],
  ['sessions.groups.update', 'updateGroup'],
  ['sessions.groups.delete', 'deleteGroup'],
  ['room.send', 'sendRoomMessage'],
  ['mcp.catalog', 'getMcpCatalog'],
  ['mcp.servers.add', 'addMcpServer'],
  ['mcp.servers.test', 'testMcpServer'],
  ['approval.list', 'listApprovals'],
  ['conversation.create', 'createConversation'],
  ['conversation.dm', 'createOrGetDm'],
  ['conversation.get', 'getConversation'],
  ['conversation.join', 'joinConversation'],
  ['conversation.leave', 'leaveConversation'],
  ['conversation.members.add', 'addConversationMember'],
  ['conversation.members.remove', 'removeConversationMember'],
  ['conversation.members.update', 'updateConversationMember'],
  ['conversation.read', 'markConversationRead'],
  ['conversation.thread.read', 'markConversationThreadRead'],
  ['conversation.presence.set', 'setConversationPresence'],
  ['conversation.send', 'sendConversationMessage'],
  ['conversation.approval.list', 'listConversationApprovals'],
  ['approval.resolve', 'resolveApproval'],
  ['mcp.spend.approve', 'requestSpendApproval'],
  ['mcp.cost.cap.set', 'setCostCapLimits'],
  ['config.set', 'setRuntimeConfig'],
  ['session.patch', 'patchSession'],
  ['chat.abort', 'interruptSession'],
  ['canvas.document.read', 'readCanvasDocument'],
  ['canvas.document.write', 'writeCanvasDocument'],
  ['canvas.document.generate', 'generateCanvasDocument'],
] as const satisfies readonly (readonly [string, RoutedMethod])[];

describe('Gateway RPC router', () => {
  it('forwards every parameter-preserving wire method to the main-process client', async () => {
    const { client, spies } = clientDouble();

    for (const [wireMethod, clientMethod] of directRoutes) {
      const params = { wireMethod };
      await expect(dispatchGatewayRpc(client, { method: wireMethod, params }))
        .resolves.toEqual({ routed: clientMethod });
      expect(spies[clientMethod]).toHaveBeenCalledExactlyOnceWith(params);
    }

    expect(directRoutes).toHaveLength(40);
  });

  it('invokes parameterless reads without fabricating arguments', async () => {
    const { client, spies } = clientDouble();
    const routes = [
      ['gateway.ready', 'waitUntilReady'],
      ['gateway.capabilities', 'getCapabilities'],
      ['mcp.cost.cap.get', 'getCostCapLimits'],
      ['conversation.list', 'listConversations'],
      ['conversation.realtime.state', 'getConversationRealtimeState'],
    ] as const;

    for (const [method, clientMethod] of routes) {
      await dispatchGatewayRpc(client, { method, params: { ignored: true } });
      expect(spies[clientMethod]).toHaveBeenCalledExactlyOnceWith();
    }
  });

  it('adapts identifier and positional parameters to their client contracts', async () => {
    const { client, spies } = clientDouble();

    await dispatchGatewayRpc(client, { method: 'session.close', params: { sessionId: 'session-close' } });
    expect(spies.closeSession).toHaveBeenCalledExactlyOnceWith('session-close');

    await dispatchGatewayRpc(client, { method: 'session.delete', params: { sessionId: 'session-delete' } });
    expect(spies.deleteSession).toHaveBeenCalledExactlyOnceWith('session-delete');

    await dispatchGatewayRpc(client, { method: 'mcp.spend.status', params: { requestId: 'spend-1' } });
    expect(spies.getSpendApprovalStatus).toHaveBeenCalledExactlyOnceWith('spend-1');

    const args = { path: 'README.md' };
    await dispatchGatewayRpc(client, {
      method: 'mcp.cost.estimate',
      params: { serverId: 'server-1', toolName: 'read', args },
    });
    expect(spies.estimateToolCost).toHaveBeenCalledExactlyOnceWith('server-1', 'read', args);
  });

  it('rejects unsupported methods instead of reporting a synthetic success', async () => {
    const { client, spies } = clientDouble();

    await expect(dispatchGatewayRpc(client, { method: 'gateway.not-real', params: {} }))
      .rejects.toMatchObject({
        code: 'unsupported_method',
        message: 'Unsupported gateway method: gateway.not-real',
      });
    for (const spy of Object.values(spies)) expect(spy).not.toHaveBeenCalled();
  });

  it('rejects malformed params and tenant overrides at the IPC trust boundary', async () => {
    const { client, spies } = clientDouble();

    await expect(dispatchGatewayRpc(client, {
      method: 'conversation.list',
      params: [] as unknown as Record<string, unknown>,
    })).rejects.toMatchObject({ code: 'invalid_params' });

    await expect(dispatchGatewayRpc(client, {
      method: 'conversation.send',
      params: {
        conversationId: 'conv-1',
        clientId: 'client-1',
        body: 'hello',
        orgId: 'org-other',
      },
    })).rejects.toMatchObject({ code: 'forbidden' });

    await expect(dispatchGatewayRpc(client, {
      method: 'space.delete',
      params: { spaceId: 'space-1', tenantId: 'tenant-other' },
    })).rejects.toMatchObject({ code: 'forbidden' });

    await expect(dispatchGatewayRpc(client, {
      method: 'conversation.list',
      params: { spaceId: 42 },
    })).rejects.toMatchObject({ code: 'invalid_params' });

    await expect(dispatchGatewayRpc(client, {
      method: 'conversation.list',
      params: JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>,
    })).rejects.toMatchObject({ code: 'invalid_params' });

    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    expect(spies.listConversations).not.toHaveBeenCalled();
    expect(spies.sendConversationMessage).not.toHaveBeenCalled();
  });

  it('forwards a valid space scope and keeps legitimate member targets intact', async () => {
    const { client, spies } = clientDouble();

    await dispatchGatewayRpc(client, {
      method: 'conversation.list',
      params: { spaceId: 'space-1' },
    });
    expect(spies.listConversations).toHaveBeenCalledWith({ spaceId: 'space-1' });

    const memberParams = { spaceId: 'space-1', userId: 'person-2' };
    await dispatchGatewayRpc(client, {
      method: 'space.members.remove',
      params: memberParams,
    });
    expect(spies.removeSpaceMember).toHaveBeenCalledWith(memberParams);
  });

  it('preserves domain failures for the IPC boundary to structure', async () => {
    const { client, spies } = clientDouble();
    spies.sendMessage.mockRejectedValueOnce(new Error('Gateway rejected the prompt'));

    await expect(dispatchGatewayRpc(client, { method: 'chat.send', params: { message: 'hello' } }))
      .rejects.toThrow('Gateway rejected the prompt');
  });
});
