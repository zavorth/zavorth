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
});
