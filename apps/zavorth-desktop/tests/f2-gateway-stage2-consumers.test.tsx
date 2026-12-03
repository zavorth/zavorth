// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import type { GatewayClient } from '@zavorth/gateway-client-core';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import {
  addGatewayMcpServer,
  fetchGatewayOAuthProviders,
  markGatewayMailRead,
  runGatewayFileUpload,
  setGatewayTtsLease,
  testGatewayMcpServer,
} from '../src/core/settings/DomainRuntimeConsumers';
import { ConnectorsPopover } from '../src/presentation/zones/composer/ConnectorsPopover';
import { ProviderOAuthAccountsSection } from '../src/presentation/zones/settings/panels/ProviderOAuthAccountsSection';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function waitForCondition(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 15));
    });
  }
  throw new Error('Timed out waiting for condition');
}

function createMockClient(overrides: Partial<GatewayClient> = {}): GatewayClient {
  return {
    state: 'connected',
    connect: async () => {},
    disconnect: async () => {},
    waitUntilReady: async () => ({} as never),
    getCapabilities: async () => ({} as never),
    on: () => () => {},
    onServerRequest: () => () => {},
    createSession: async () => ({} as never),
    listSessions: async () => ({} as never),
    subscribeSession: async () => ({ sessionId: 's1', replayMode: 'state' }),
    getSessionHistory: async () => ({} as never),
    sendMessage: async () => ({} as never),
    closeSession: async () => {},
    deleteSession: async () => {},
    rewindSession: async () => ({} as never),
    listAgents: async () => ({} as never),
    createAgent: async () => ({} as never),
    updateAgent: async () => ({} as never),
    createGroup: async () => ({} as never),
    listGroups: async () => ({} as never),
    updateGroup: async () => ({} as never),
    setGroupLeader: async () => ({} as never),
    deleteGroup: async () => {},
    sendRoomMessage: async () => ({} as never),
    getMcpCatalog: async () => ({ servers: [] }),
    listMcpServers: async () => ({ servers: [] }),
    addMcpServer: async (p) => ({
      id: p.id || p.name,
      name: p.name,
      status: 'disconnected',
      tools: [],
      transport: 'stdio',
      enabled: true,
    }),
    updateMcpServer: async () => ({} as never),
    removeMcpServer: async () => ({ success: true, serverId: 'docs', action: 'removed', message: 'ok' }),
    toggleMcpServer: async ({ serverId, enabled }) => ({ ok: true, serverId, enabled, message: 'ok' }),
    testMcpServer: async ({ serverId }) => ({
      ok: true,
      serverId,
      status: 'online',
      latencyMs: 5,
      toolCount: 1,
      serverVersion: '1.0',
      error: null,
      tools: [],
    }),
    startMcpOAuth: async () => ({} as never),
    pollMcpOAuth: async () => ({} as never),
    callbackMcpOAuth: async () => ({} as never),
    cancelMcpOAuth: async () => ({ ok: true, sessionId: 's', serverId: 'm', status: 'cancelled' }),
    listApprovals: async () => ({} as never),
    resolveApproval: async () => ({ ok: true }),
    requestSpendApproval: async () => ({} as never),
    getSpendApprovalStatus: async () => null,
    getCostCapLimits: async () => ({}),
    setCostCapLimits: async () => ({}),
    estimateToolCost: async () => ({} as never),
    setRuntimeConfig: async () => ({} as never),
    patchSession: async () => ({} as never),
    submitPrompt: async () => ({} as never),
    interruptSession: async () => {},
    listDesignFormats: async () => ({} as never),
    exportDesign: async () => ({} as never),
    listOAuthProviders: async () => ({ providers: [] }),
    startOAuth: async () => ({} as never),
    pollOAuth: async () => ({} as never),
    callbackOAuth: async () => ({} as never),
    cancelOAuth: async () => ({ ok: true, sessionId: 's', providerId: 'p', status: 'cancelled' }),
    disconnectOAuthProvider: async (providerId) => ({ ok: true, providerId }),
    startUpload: async () => ({ uploadId: 'upl-1', maxChunkBytes: 4, uploadedBytes: 0, status: 'uploading' }),
    sendUploadChunk: async () => ({ uploadId: 'upl-1', uploadedBytes: 4, status: 'uploading' }),
    completeUpload: async () => ({
      ok: true,
      uploadId: 'upl-1',
      filePath: '/tmp/file.txt',
      byteSize: 4,
      sha256: 'abc',
      mimeType: 'text/plain',
    }),
    cancelUpload: async ({ uploadId }) => ({ ok: true, uploadId, status: 'cancelled' }),
    getUploadStatus: async () => ({}),
    getMailStatus: async () => ({ imapConfigured: false, smtpConfigured: false, readIdsCount: 0 }),
    getMailReadIds: async () => ({ readIds: [] }),
    markMailRead: async (mailId) => ({ ok: true, mailId, readIds: [mailId] }),
    listMailMessages: async () => ({ items: [], readIds: [] }),
    sendMailMessage: async () => ({ ok: true, messageId: 'm1' }),
    getVoiceStatus: async () => ({
      sttConfigured: false,
      ttsConfigured: false,
      wakeStatus: 'idle',
      transcript: '',
      activeLeases: [],
    }),
    setVoiceTtsLease: async (lease, active) => ({ ok: true, lease, active, activeLeases: active ? [lease] : [] }),
    setVoiceWake: async ({ status, transcript }) => ({
      ok: true,
      wakeStatus: status || 'idle',
      transcript: transcript || '',
    }),
    transcribeVoice: async () => ({ ok: true, text: '', segments: [], provider: 'test' }),
    synthesizeVoice: async () => ({ ok: true, contentType: 'audio/mp3', audioBase64: '', sourceUrl: null, provider: 'test' }),
    ...overrides,
  };
}

describe('F2 Stage-2 Desktop Gateway Consumers & UI', () => {
  const roots: Root[] = [];
  const containers: HTMLElement[] = [];

  afterEach(async () => {
    setRendererGatewayClient(null);
    for (const root of roots.splice(0)) {
      await act(async () => {
        root.unmount();
      });
    }
    for (const el of containers.splice(0)) {
      el.remove();
    }
  });

  it('wires MCP catalog/test/toggle in ConnectorsPopover without mock data', async () => {
    let toggledTo: boolean | null = null;
    setRendererGatewayClient(
      createMockClient({
        getMcpCatalog: async () => ({
          servers: [
            {
              id: 'real-server',
              name: 'real-server',
              status: 'connected',
              tools: [{ name: 'ping', description: '', inputSchema: {} }],
              transport: 'stdio',
              enabled: true,
            },
          ],
        }),
        toggleMcpServer: async ({ serverId, enabled }) => {
          toggledTo = enabled;
          return { ok: true, serverId, enabled, message: 'updated' };
        },
        testMcpServer: async () => ({
          ok: false,
          serverId: 'real-server',
          status: 'offline',
          latencyMs: 10,
          toolCount: 0,
          serverVersion: null,
          error: 'unreachable',
          tools: [],
        }),
      }),
    );

    const added = await addGatewayMcpServer({ name: 'real-server', command: 'node', args: [] });
    expect(added).toBe(true);
    expect(await testGatewayMcpServer('real-server')).toBe(false);

    const host = document.createElement('div');
    document.body.appendChild(host);
    containers.push(host);
    const root = createRoot(host);
    roots.push(root);

    await act(async () => {
      root.render(
        <I18nProvider locale="en" messages={EN_MESSAGES}>
          <ConnectorsPopover onClose={() => {}} />
        </I18nProvider>,
      );
    });

    await waitForCondition(() => Boolean(host.querySelector('[data-testid="connector-row-real-server"]')));
    expect(host.textContent).not.toContain('GitHub MCP');

    const connectorRow = host.querySelector('[data-testid="connector-row-real-server"]');
    const toggleSwitch = connectorRow?.querySelector('[role="switch"]') as HTMLButtonElement | null;
    expect(toggleSwitch).not.toBeNull();
    await act(async () => {
      toggleSwitch!.click();
    });
    await waitForCondition(() => toggledTo === false);
  });

  it('renders live OAuth providers and wires upload cancellation, mail read persistence, and voice leases', async () => {
    let uploadCancelled = false;
    let mailMarked = '';
    let voiceLeased = false;
    setRendererGatewayClient(
      createMockClient({
        listOAuthProviders: async () => ({
          providers: [
            {
              id: 'gateway-oidc',
              flowType: 'authorization_code_pkce',
              supportsBrowserRedirect: true,
              supportsDeviceCode: false,
              clientConfigured: true,
              connected: true,
              email: 'user@example.org',
            },
          ],
        }),
        cancelUpload: async ({ uploadId }) => {
          uploadCancelled = true;
          return { ok: true, uploadId, status: 'cancelled' };
        },
        markMailRead: async (mailId) => {
          mailMarked = mailId;
          return { ok: true, mailId, readIds: [mailId] };
        },
        setVoiceTtsLease: async (lease, active) => {
          voiceLeased = active && lease === 'desktop:read-aloud';
          return { ok: true, lease, active, activeLeases: active ? [lease] : [] };
        },
      }),
    );

    const oauthList = await fetchGatewayOAuthProviders();
    expect(oauthList).toHaveLength(1);
    expect(oauthList[0]?.connected).toBe(true);

    const ac = new AbortController();
    ac.abort();
    const uploadResult = await runGatewayFileUpload(
      { name: 'big.bin', bytes: new Uint8Array([1, 2, 3, 4]) },
      ac.signal,
      () => {},
    );
    expect(uploadResult).toBeNull();
    expect(uploadCancelled).toBe(true);

    expect(await markGatewayMailRead('msg-1')).toBe(true);
    expect(mailMarked).toBe('msg-1');

    expect(await setGatewayTtsLease('desktop:read-aloud', true)).toBe(true);
    expect(voiceLeased).toBe(true);

    const host = document.createElement('div');
    document.body.appendChild(host);
    containers.push(host);
    const root = createRoot(host);
    roots.push(root);

    await act(async () => {
      root.render(
        <I18nProvider locale="en" messages={EN_MESSAGES}>
          <ProviderOAuthAccountsSection />
        </I18nProvider>,
      );
    });

    await waitForCondition(() => Boolean(host.querySelector('[data-testid="oauth-provider-gateway-oidc"]')));
    expect(host.textContent).toContain('user@example.org');
  });
});
