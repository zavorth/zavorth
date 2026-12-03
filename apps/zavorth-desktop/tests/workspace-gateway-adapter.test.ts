import { describe, expect, it, vi } from 'vitest';
import type { GatewayClient, SessionSummary } from '@zavorth/gateway-client-core';
import { createWorkspaceGatewayAdapter } from '../src/core/gateway/IWorkspaceGatewayPort';

function createClientDouble(listSessions: ReturnType<typeof vi.fn>): GatewayClient {
  return {
    state: 'connected',
    listSessions,
  } as unknown as GatewayClient;
}

describe('workspace gateway adapter session boundaries', () => {
  it('preserves a canonical session list payload', async () => {
    const sessions: readonly SessionSummary[] = [
      {
        id: 'session-1' as SessionSummary['id'],
        title: 'Decision review',
        kind: 'chat',
        status: 'active',
        createdAt: 1,
        updatedAt: 2,
        messageCount: 0,
      },
    ];
    const listSessions = vi.fn(async () => ({ sessions, total: sessions.length }));
    const adapter = createWorkspaceGatewayAdapter({
      getClient: () => createClientDouble(listSessions),
    });

    await expect(adapter.listSessions()).resolves.toEqual(sessions);
    expect(listSessions).toHaveBeenCalledWith({});
  });

  it('does not expose a legacy session snapshot as a session array', async () => {
    const listSessions = vi.fn(async () => ({
      sessions: {
        entries: [{ id: 'legacy-session' }],
        total: 1,
      },
      total: 1,
    }));
    const adapter = createWorkspaceGatewayAdapter({
      getClient: () => createClientDouble(listSessions),
    });

    await expect(adapter.listSessions()).resolves.toEqual([]);
  });
});
