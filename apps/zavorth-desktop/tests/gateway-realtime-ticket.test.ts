import { describe, expect, it, vi } from 'vitest';
import { issueGatewayRealtimeTicket } from '../electron/bridge/gateway/GatewayRealtimeTicket';

describe('Gateway realtime ticket issuance', () => {
  it('uses only the active profile credential and HTTP origin', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(
      JSON.stringify({ ticket: 'single-use-ticket' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ));

    await expect(issueGatewayRealtimeTicket({
      url: 'ws://127.0.0.1:18789/api/domain/surface/web/gateway/ws',
      token: 'active-profile-token',
    }, fetchImpl)).resolves.toBe('single-use-ticket');

    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(
      'http://127.0.0.1:18789/api/auth/ticket',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer active-profile-token' },
      },
    );
  });

  it('does not contact the host when the active profile has no shared token', async () => {
    const fetchImpl = vi.fn<typeof fetch>();

    await expect(issueGatewayRealtimeTicket({
      url: 'ws://127.0.0.1:18789/api/domain/surface/web/gateway/ws',
    }, fetchImpl)).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects failed or malformed ticket responses instead of inventing credentials', async () => {
    await expect(issueGatewayRealtimeTicket({
      url: 'ws://127.0.0.1:18789/api/domain/surface/web/gateway/ws',
      token: 'active-profile-token',
    }, async () => new Response(null, { status: 401 }))).rejects.toThrow('401');

    await expect(issueGatewayRealtimeTicket({
      url: 'ws://127.0.0.1:18789/api/domain/surface/web/gateway/ws',
      token: 'active-profile-token',
    }, async () => new Response(JSON.stringify({}), { status: 200 }))).rejects.toThrow(
      'did not return a ticket',
    );
  });
});
