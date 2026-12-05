import { beforeEach, describe, expect, it } from 'vitest';
import type { GatewayClient, GatewayEventName } from '@zavorth/gateway-client-core';
import {
  closeChatSession,
  openChatSession,
  setupChatEventHandlers,
} from '../src/core/gateway/GatewayStores.js';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient.js';

function createSubscriptionBus(
  initialState: 'connected' | 'disconnected' = 'connected',
) {
  const listeners = new Map<GatewayEventName, Set<(payload: unknown) => void>>();
  const subscribedSessionIds: string[] = [];
  let state = initialState;

  const client = {
    get state() {
      return state;
    },
    on(name: GatewayEventName, handler: (payload: unknown) => void): () => void {
      if (!listeners.has(name)) {
        listeners.set(name, new Set());
      }
      listeners.get(name)!.add(handler);
      return () => {
        listeners.get(name)?.delete(handler);
      };
    },
    async subscribeSession(params: { readonly sessionId: string }) {
      subscribedSessionIds.push(params.sessionId);
      return { sessionId: params.sessionId, replayMode: 'full' };
    },
  } as unknown as GatewayClient;

  return {
    client,
    subscribedSessionIds,
    setState(next: 'connected' | 'disconnected'): void {
      state = next;
    },
    emit(event: GatewayEventName, payload: unknown): void {
      for (const handler of listeners.get(event) ?? []) {
        handler(payload);
      }
    },
  };
}

describe('Gateway subscription lifecycle', () => {
  beforeEach(() => {
    closeChatSession();
    setRendererGatewayClient(null);
  });

  it('treats the ready acknowledgement of a pending subscribe as terminal instead of re-subscribing', async () => {
    const bus = createSubscriptionBus();
    setRendererGatewayClient(bus.client);
    const cleanup = setupChatEventHandlers(bus.client);

    // The renderer subscribes the foreground session; the host activates it
    // and sends ready before answering the subscribe RPC. That frame is the
    // acknowledgement of the pending subscribe and must not loop.
    openChatSession('sess-ready-ack');
    expect(bus.subscribedSessionIds).toEqual(['sess-ready-ack']);

    bus.emit('gateway.ready', { sessionId: 'sess-ready-ack' });
    expect(bus.subscribedSessionIds).toEqual(['sess-ready-ack']);

    // Let the subscribe settle before the stale-session frame arrives.
    await new Promise((resolve) => setTimeout(resolve, 0));

    // A reconnect that settled on a stale URL session must re-subscribe the
    // foreground chat exactly once.
    bus.emit('gateway.ready', { sessionId: 'sess-stale' });
    expect(bus.subscribedSessionIds).toEqual([
      'sess-ready-ack',
      'sess-ready-ack',
    ]);

    cleanup();
    closeChatSession();
    setRendererGatewayClient(null);
  });

  it('subscribes a session selected while the gateway was still offline', () => {
    const bus = createSubscriptionBus('disconnected');
    setRendererGatewayClient(bus.client);
    const cleanup = setupChatEventHandlers(bus.client);

    openChatSession('sess-offline-open');
    expect(bus.subscribedSessionIds).toEqual([]);

    bus.setState('connected');
    bus.emit('gateway.ready', { sessionId: 'sess-offline-open' });
    expect(bus.subscribedSessionIds).toEqual(['sess-offline-open']);

    cleanup();
    closeChatSession();
    setRendererGatewayClient(null);
  });
});
