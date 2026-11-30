import { describe, expect, it, vi } from 'vitest';
import {
  GatewayClientImpl,
  type SessionsUsageResult,
  type Transport,
} from '@zavorth/gateway-client-core';

describe('GatewayClientImpl sessions usage', () => {
  it('forwards context-weight reads through the typed client API', async () => {
    const result: SessionsUsageResult = {
      updatedAt: 1,
      startDate: '2026-01-01',
      endDate: '2026-11-29',
      sessions: [],
    };
    const call = vi.fn(async (): Promise<SessionsUsageResult> => result);
    const transport = {
      state: 'connected',
      connect: vi.fn(async () => {}),
      disconnect: vi.fn(async () => {}),
      call,
      notify: vi.fn(async () => {}),
      on: vi.fn(() => () => {}),
      onServerRequest: vi.fn(() => () => {}),
    } as unknown as Transport;
    const client = new GatewayClientImpl(transport);
    const params = {
      key: 'session-1',
      range: 'all',
      groupBy: 'instance',
      limit: 1,
      includeContextWeight: true,
    } as const;

    await expect(client.getSessionsUsage(params)).resolves.toBe(result);
    expect(call).toHaveBeenCalledExactlyOnceWith('sessions.usage', params);
  });
});
