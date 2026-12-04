import { describe, expect, it, vi, type Mock } from 'vitest';
import {
  GatewayClientImpl,
  type ConversationCreateParams,
  type ConversationDmParams,
  type Transport,
} from '@zavorth/gateway-client-core';

function transportDouble(call: Mock): Transport {
  return {
    call,
    on: vi.fn(() => () => {}),
    state: 'connected',
  } as unknown as Transport;
}

async function expectWireMapping(
  wireMethod: string,
  invoke: (client: GatewayClientImpl) => Promise<unknown>,
  params: Record<string, unknown>,
): Promise<void> {
  const call = vi.fn(async () => ({ routed: wireMethod }));
  const client = new GatewayClientImpl(transportDouble(call));

  await invoke(client);

  expect(call).toHaveBeenCalledExactlyOnceWith(wireMethod, params);
}

describe('Gateway client conversation wire contract', () => {
  it('maps listConversations to conversation.list without fabricating parameters', async () => {
    const call = vi.fn(async () => ({ conversations: [] }));
    const client = new GatewayClientImpl(transportDouble(call));

    await expect(client.listConversations()).resolves.toEqual({ conversations: [] });
    expect(call).toHaveBeenCalledExactlyOnceWith('conversation.list', {});
  });

  it('maps createConversation to conversation.create preserving the payload', async () => {
    const params: ConversationCreateParams = {
      id: 'channel-general',
      name: 'general',
      visibility: 'public',
      topic: 'Team updates',
      audienceRoleIds: ['role-engineering'],
      members: [{ memberType: 'agent', memberId: 'agent-ops', autoReply: true }],
    };
    const call = vi.fn(async () => ({ conversation: { id: params.id } }));
    const client = new GatewayClientImpl(transportDouble(call));

    await expect(client.createConversation(params)).resolves.toEqual({
      conversation: { id: 'channel-general' },
    });
    expect(call).toHaveBeenCalledExactlyOnceWith('conversation.create', params);
  });

  it('maps createOrGetDm to conversation.dm preserving the payload', async () => {
    const params: ConversationDmParams = {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'agent', id: 'agent-ops' },
      ],
      name: 'Ops DM',
    };
    const call = vi.fn(async () => ({ conversation: { id: 'dm-ops' } }));
    const client = new GatewayClientImpl(transportDouble(call));

    await expect(client.createOrGetDm(params)).resolves.toEqual({
      conversation: { id: 'dm-ops' },
    });
    expect(call).toHaveBeenCalledExactlyOnceWith('conversation.dm', params);
  });

  it('maps conversation reads and membership operations to their wire names', async () => {
    const conversationId = 'channel-general';
    const agentMember = { conversationId, memberType: 'agent', memberId: 'agent-ops' } as const;
    const addParams = { ...agentMember, autoReply: true } as const;
    const updateParams = { ...agentMember, autoReply: false } as const;

    await expectWireMapping(
      'conversation.get',
      (client) => client.getConversation({ conversationId }),
      { conversationId },
    );
    await expectWireMapping(
      'conversation.join',
      (client) => client.joinConversation({ conversationId }),
      { conversationId },
    );
    await expectWireMapping(
      'conversation.leave',
      (client) => client.leaveConversation({ conversationId }),
      { conversationId },
    );
    await expectWireMapping(
      'conversation.members.add',
      (client) => client.addConversationMember(addParams),
      addParams,
    );
    await expectWireMapping(
      'conversation.members.remove',
      (client) => client.removeConversationMember(agentMember),
      agentMember,
    );
    await expectWireMapping(
      'conversation.members.update',
      (client) => client.updateConversationMember(updateParams),
      updateParams,
    );
  });

  it('maps realtime state, reads and presence to their wire names', async () => {
    const conversationId = 'channel-general';
    const threadId = 'message-root';
    const readParams = {
      conversationId,
      lastReadMessageId: 'message-1',
      lastReadAt: 1_800_000_000_000,
      muted: false,
    } as const;
    const threadReadParams = {
      conversationId,
      threadId,
      lastReadMessageId: 'message-2',
      lastReadAt: 1_800_000_000_100,
    } as const;
    const presenceParams = { status: 'away' } as const;

    await expectWireMapping(
      'conversation.realtime.state',
      (client) => client.getConversationRealtimeState(),
      {},
    );
    await expectWireMapping(
      'conversation.read',
      (client) => client.markConversationRead(readParams),
      readParams,
    );
    await expectWireMapping(
      'conversation.thread.read',
      (client) => client.markConversationThreadRead(threadReadParams),
      threadReadParams,
    );
    await expectWireMapping(
      'conversation.presence.set',
      (client) => client.setConversationPresence(presenceParams),
      presenceParams,
    );
  });

  it('maps sendConversationMessage to conversation.send preserving the wire payload', async () => {
    const params = {
      conversationId: 'channel-general',
      clientId: 'client-send-1',
      body: 'hello',
      threadId: 'message-root',
      sessionId: 'session-send-1',
      platform: 'desktop',
    } as const;

    await expectWireMapping(
      'conversation.send',
      (client) => client.sendConversationMessage(params),
      params,
    );
  });
});
