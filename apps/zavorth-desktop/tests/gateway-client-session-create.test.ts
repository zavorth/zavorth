import { describe, expect, it, vi } from 'vitest';
import {
  GatewayClientImpl,
  type SessionCreateResult,
  type Transport,
} from '@zavorth/gateway-client-core';

function createTransportDouble() {
  const call = vi.fn(async (): Promise<SessionCreateResult> => ({
    sessionId: 'session-new' as SessionCreateResult['sessionId'],
    title: 'New Session',
    kind: 'chat',
    createdAt: 1,
  }));
  const transport = {
    state: 'connected',
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    waitUntilReady: vi.fn(),
    getCapabilities: vi.fn(),
    on: vi.fn(() => () => {}),
    onServerRequest: vi.fn(() => () => {}),
    call,
    notify: vi.fn(async () => {}),
  } as unknown as Transport;
  return { transport, call };
}

describe('GatewayClientImpl session creation', () => {
  it('skips an eager empty-session history replay by default', async () => {
    const { transport, call } = createTransportDouble();
    const client = new GatewayClientImpl(transport);

    await client.createSession({ title: 'New Session', kind: 'chat' });

    expect(call).toHaveBeenCalledExactlyOnceWith('session.create', {
      title: 'New Session',
      kind: 'chat',
      replayMode: 'none',
    });
  });

  it('preserves an explicit replay request', async () => {
    const { transport, call } = createTransportDouble();
    const client = new GatewayClientImpl(transport);

    await client.createSession({ title: 'Replayed Session', replayMode: 'full' });

    expect(call).toHaveBeenCalledExactlyOnceWith('session.create', {
      title: 'Replayed Session',
      replayMode: 'full',
    });
  });
});
