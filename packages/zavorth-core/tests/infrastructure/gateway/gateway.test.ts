import { describe, expect, it } from 'vitest';

import {
  GatewayRequestError,
  createGatewayFailure,
  createGatewayRequest,
  createGatewaySuccess,
  isGatewayRequestError,
  type GatewayClient,
  type GatewayError,
  type GatewayResponseEnvelope,
  type GatewayTransport,
} from '../../../src/infrastructure/gateway';

interface FakeTransportState {
  connected: boolean;
  closed: boolean;
  readonly listeners: Map<string, Set<(payload: unknown) => void>>;
}

function createFakeTransport(): { transport: GatewayTransport; state: FakeTransportState } {
  const state: FakeTransportState = {
    connected: false,
    closed: false,
    listeners: new Map<string, Set<(payload: unknown) => void>>(),
  };

  const transport: GatewayTransport = {
    async connect(): Promise<void> {
      state.connected = true;
    },
    async request<P, R>(method: string, params: P): Promise<GatewayResponseEnvelope<R>> {
      const request = createGatewayRequest('request-1', method, params);
      return createGatewayFailure<R>(request.id, {
        code: 'method_not_found',
        message: `The fake transport does not implement ${request.method}.`,
        details: { method: request.method },
      });
    },
    subscribe(event: string, handler: (payload: unknown) => void): () => void {
      const handlers = state.listeners.get(event) ?? new Set<(payload: unknown) => void>();
      handlers.add(handler);
      state.listeners.set(event, handlers);
      return () => {
        handlers.delete(handler);
      };
    },
    async close(): Promise<void> {
      state.closed = true;
      state.connected = false;
    },
  };

  return { transport, state };
}

describe('gateway envelopes', () => {
  it('builds a request envelope', () => {
    const request = createGatewayRequest('request-1', 'agent.start', { agentId: 'agent-1' });

    expect(request).toEqual({
      id: 'request-1',
      method: 'agent.start',
      params: { agentId: 'agent-1' },
    });
  });

  it('builds a successful answer', () => {
    const response = createGatewaySuccess('request-1', { started: true });

    expect(response.id).toBe('request-1');
    expect(response.outcome.ok).toBe(true);
    if (response.outcome.ok) {
      expect(response.outcome.value).toEqual({ started: true });
    }
  });

  it('builds a failed answer that keeps its code', () => {
    const error: GatewayError = {
      code: 'method_not_found',
      message: 'No such method.',
      details: { method: 'agent.unknown' },
    };
    const response = createGatewayFailure('request-2', error);

    expect(response.outcome.ok).toBe(false);
    if (!response.outcome.ok) {
      expect(response.outcome.error.code).toBe('method_not_found');
      expect(response.outcome.error.message).toBe('No such method.');
      expect(response.outcome.error.details?.method).toBe('agent.unknown');
    }
  });
});

describe('gateway errors', () => {
  it('keeps the machine-readable code on the rejection', () => {
    const error = new GatewayRequestError({ code: 'timeout', message: 'The gateway timed out.' });

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('GatewayRequestError');
    expect(error.code).toBe('timeout');
    expect(error.message).toBe('The gateway timed out.');
    expect(isGatewayRequestError(error)).toBe(true);
  });

  it('does not mistake another error for a gateway rejection', () => {
    expect(isGatewayRequestError(new Error('boom'))).toBe(false);
    expect(isGatewayRequestError('boom')).toBe(false);
  });
});

describe('gateway port', () => {
  it('lets a transport own the wire behind the interface', async () => {
    const { transport, state } = createFakeTransport();

    await transport.connect();
    expect(state.connected).toBe(true);

    const response = await transport.request('agent.start', { agentId: 'agent-1' });
    expect(response.id).toBe('request-1');
    expect(response.outcome.ok).toBe(false);
    if (!response.outcome.ok) {
      expect(response.outcome.error.code).toBe('method_not_found');
      expect(response.outcome.error.details?.method).toBe('agent.start');
    }

    await transport.close();
    expect(state.closed).toBe(true);
  });

  it('returns an unsubscribe function that removes the listener', () => {
    const { transport, state } = createFakeTransport();
    let received = 0;
    const handler = (): void => {
      received += 1;
    };

    const unsubscribe = transport.subscribe('agent.progress', handler);
    expect(state.listeners.get('agent.progress')?.size).toBe(1);

    unsubscribe();
    expect(state.listeners.get('agent.progress')?.size).toBe(0);
    expect(received).toBe(0);
  });

  it('describes the client a host talks to', async () => {
    const calls: string[] = [];
    const client: GatewayClient = {
      async call(method: string): Promise<never> {
        calls.push(method);
        throw new GatewayRequestError({
          code: 'method_not_found',
          message: 'The fake client implements nothing.',
        });
      },
      on(): () => void {
        return () => undefined;
      },
      dispose(): void {
        calls.length = 0;
      },
    };

    expect(client.on('agent.progress', () => undefined)).toBeTypeOf('function');

    await expect(client.call('agent.start', {})).rejects.toBeInstanceOf(GatewayRequestError);
    expect(calls).toEqual(['agent.start']);

    client.dispose();
    expect(calls).toEqual([]);
  });
});
