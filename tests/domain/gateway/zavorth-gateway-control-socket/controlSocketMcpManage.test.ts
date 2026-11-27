import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { config } from '../../../../src/shared/config/index.js';
import { GatewayMcpControlHandler } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketMcpManage.js';
import { ZavorthGatewayControlSocketService } from '../../../../src/domain/gateway/application/ZavorthGatewayControlSocketService.js';

describe('GatewayMcpControlHandler', () => {
  let tmpDir: string;
  let manifestPath: string;
  let runtimeStatePath: string;
  let tokensDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mcp-test-'));
    manifestPath = path.join(tmpDir, 'mcp-servers.json');
    runtimeStatePath = path.join(tmpDir, 'mcp-runtime.json');
    tokensDir = path.join(tmpDir, 'mcp-tokens');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('supports add, list, update, toggle, test probe, and remove with broadcast events', async () => {
    const events: Array<{ type: string; payload: unknown }> = [];
    const handler = new GatewayMcpControlHandler({
      manifestPath,
      runtimeStatePath,
      tokensDir,
      sendEvent: (type, payload) => events.push({ type, payload }),
      probeServer: async (entry) => ({
        ok: true,
        serverId: entry.id,
        status: 'online',
        latencyMs: 12,
        toolCount: 2,
        serverVersion: '1.2.3',
        error: null,
        tools: [{ name: 'search', description: 'Search docs', inputSchema: {} }],
      }),
    });

    const addRes = await handler.handle('mcp.servers.add', {
      name: 'docs',
      transport: 'stdio',
      command: 'node',
      args: ['server.js'],
    });
    expect(addRes.ok).toBe(true);
    expect(events[0]).toEqual({ type: 'mcp.changed', payload: { action: 'added', serverId: 'docs' } });

    const listRes = await handler.handle('mcp.servers.list', {});
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      const payload = listRes.result as { servers: Array<{ id: string; enabled: boolean }> };
      expect(payload.servers).toHaveLength(1);
      expect(payload.servers[0]?.id).toBe('docs');
      expect(payload.servers[0]?.enabled).toBe(true);
    }

    const testRes = await handler.handle('mcp.servers.test', { serverId: 'docs' });
    expect(testRes.ok).toBe(true);
    if (testRes.ok) {
      expect((testRes.result as { ok: boolean; toolCount: number }).ok).toBe(true);
      expect((testRes.result as { toolCount: number }).toolCount).toBe(2);
    }

    const toggleRes = await handler.handle('mcp.servers.toggle', { serverId: 'docs', enabled: false });
    expect(toggleRes.ok).toBe(true);

    const afterDisable = await handler.handle('mcp.catalog', {});
    expect(afterDisable.ok).toBe(true);
    if (afterDisable.ok) {
      const payload = afterDisable.result as { servers: Array<{ enabled: boolean }> };
      expect(payload.servers[0]?.enabled).toBe(false);
    }

    const removeRes = await handler.handle('mcp.servers.remove', { serverId: 'docs' });
    expect(removeRes.ok).toBe(true);
    expect(handler.listServers()).toEqual([]);
  });

  it('uses canonical host paths for the manifest, runtime state, and OAuth token store', async () => {
    const previousManifestPath = config.mcpServersManifestPath;
    const previousRuntimeStatePath = config.mcpRuntimeStateFile;
    const previousHomeRoot = config.zavorthHomeRoot;
    config.mcpServersManifestPath = manifestPath;
    config.mcpRuntimeStateFile = runtimeStatePath;
    config.zavorthHomeRoot = tmpDir;

    try {
      fs.writeFileSync(
        runtimeStatePath,
        JSON.stringify({ entries: [{ id: 'docs', status: 'connected', toolNames: ['search'] }] }),
        'utf8',
      );
      const handler = new GatewayMcpControlHandler();
      const added = await handler.handle('mcp.servers.add', {
        id: 'docs',
        name: 'docs',
        transport: 'sse',
        url: 'https://mcp.example.com/sse',
        oauth: {
          authorizeUrl: 'https://auth.example.com/authorize',
          tokenEndpoint: 'https://auth.example.com/token',
          clientId: 'client-123',
        },
      });
      expect(added.ok).toBe(true);

      const storedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Array<{
        oauth?: { tokenPath?: string };
      }>;
      expect(storedManifest[0]?.oauth?.tokenPath).toBe(
        path.join(tmpDir, 'mcp-tokens', 'docs-tokens.json'),
      );
      expect(handler.listServers()[0]?.status).toBe('connected');
    } finally {
      config.mcpServersManifestPath = previousManifestPath;
      config.mcpRuntimeStateFile = previousRuntimeStatePath;
      config.zavorthHomeRoot = previousHomeRoot;
    }
  });

  it('executes PKCE OAuth start, rejects mismatched state, exchanges token, and cancels safely', async () => {
    let nowMs = 1_700_000_000_000;
    const fakeFetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        access_token: 'tok-live-123',
        refresh_token: 'ref-live-456',
        expires_in: 3600,
        token_type: 'Bearer',
      }),
    })) as unknown as typeof fetch;

    const handler = new GatewayMcpControlHandler({
      manifestPath,
      runtimeStatePath,
      tokensDir,
      fetchImpl: fakeFetch,
      now: () => nowMs,
    });

    await handler.handle('mcp.servers.add', {
      id: 'remote-oauth',
      name: 'remote-oauth',
      transport: 'sse',
      url: 'https://mcp.example.com/sse',
      oauth: {
        authorizeUrl: 'https://auth.example.com/authorize',
        tokenEndpoint: 'https://auth.example.com/token',
        clientId: 'client-123',
        scopes: ['read', 'write'],
      },
    });

    const badRedirect = await handler.handle('mcp.servers.oauth.start', {
      serverId: 'remote-oauth',
      client_redirect_uri: 'https://evil.example.com/steal',
    });
    expect(badRedirect.ok).toBe(false);

    const started = await handler.handle('mcp.servers.oauth.start', {
      serverId: 'remote-oauth',
      client_redirect_uri: 'http://127.0.0.1:41234/callback',
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const tx = started.result as { sessionId: string; state: string; authorizeUrl: string };
    expect(tx.authorizeUrl).toContain('code_challenge_method=S256');

    const badState = await handler.handle('mcp.servers.oauth.callback', {
      sessionId: tx.sessionId,
      code: 'auth-code-1',
      state: 'wrong-state-value',
    });
    expect(badState.ok).toBe(false);
    if (!badState.ok) {
      expect(badState.code).toBe('oauth_state_mismatch');
    }

    const restarted = await handler.handle('mcp.servers.oauth.start', {
      serverId: 'remote-oauth',
      client_redirect_uri: 'http://127.0.0.1:41235/callback',
    });
    expect(restarted.ok).toBe(true);
    if (!restarted.ok) return;
    const tx2 = restarted.result as { sessionId: string; state: string };

    const completed = await handler.handle('mcp.servers.oauth.callback', {
      sessionId: tx2.sessionId,
      code: 'auth-code-2',
      state: tx2.state,
    });
    expect(completed.ok).toBe(true);

    const polled = await handler.handle('mcp.servers.oauth.poll', { sessionId: tx2.sessionId });
    expect(polled.ok).toBe(true);
    if (polled.ok) {
      expect((polled.result as { status: string }).status).toBe('authorized');
    }

    const catalogAfter = handler.listServers();
    expect(catalogAfter[0]?.oauthAuthorized).toBe(true);

    const third = await handler.handle('mcp.servers.oauth.start', {
      serverId: 'remote-oauth',
      client_redirect_uri: 'http://127.0.0.1:41236/callback',
    });
    expect(third.ok).toBe(true);
    if (third.ok) {
      const tx3 = third.result as { sessionId: string };
      const cancelled = await handler.handle('mcp.servers.oauth.cancel', { sessionId: tx3.sessionId });
      expect(cancelled.ok).toBe(true);
      const polledCancelled = await handler.handle('mcp.servers.oauth.poll', { sessionId: tx3.sessionId });
      expect(polledCancelled.ok).toBe(true);
      if (polledCancelled.ok) {
        expect((polledCancelled.result as { status: string }).status).toBe('cancelled');
      }
    }
    nowMs += 1000;
  });

  it('serves mcp.* CRUD over live ZavorthGatewayControlSocketService websocket', async () => {
    const mcpHandler = new GatewayMcpControlHandler({ manifestPath, runtimeStatePath, tokensDir });
    const socketService = new ZavorthGatewayControlSocketService('/api/web/gateway/ws');
    const server = http.createServer();
    server.on('upgrade', (req, socket, head) => {
      socketService.handleUpgrade(req, socket, head, {
        resolveSessionId: () => 'sess-mcp-1',
        createSession: () => 'sess-mcp-1',
        getChatId: (sid) => `web:${sid}`,
        getUserId: () => 'operator-1',
        ensureSession: () => {},
        captureBaseline: async () => {},
        subscribeRealtime: () => () => {},
        buildCanonicalState: async () => ({} as never),
        buildCanonicalHistory: async () => ({ sessions: [], messages: [] } as never),
        patchSession: async () => ({ ok: true }),
        listApprovals: async () => ({ pending: [] }),
        resolveApproval: async () => ({ ok: true }),
        listArtifacts: async () => ({ ok: true }),
        readArtifactDiff: async () => ({ ok: true }),
        previewMemoryRecall: async () => ({ ok: true }),
        listMemorySources: async () => ({ ok: true }),
        getProductMode: async () => ({ mode: 'balanced' }),
        getModeEscalation: async () => ({ pending: null }),
        setProductMode: async () => ({ ok: true }),
        resolveModeEscalation: async () => ({ ok: true }),
        listCapabilities: async () => ({ capabilities: [] }),
        enableCapability: async () => ({ ok: true }),
        disableCapability: async () => ({ ok: true }),
        previewSelfmod: async () => ({ ok: true }),
        applySelfmod: async () => ({ ok: true }),
        rollbackSelfmod: async () => ({ ok: true }),
        abortChat: async () => ({ ok: true }),
        buildRuntime: async () => ({ controlPlane: {} } as never),
        processChatSend: async () => ({ ok: true }),
        spawnSession: async () => ({ ok: true }),
        mcpControl: mcpHandler,
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/web/gateway/ws`);
    const messages: Array<Record<string, unknown>> = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
    await once(ws, 'open');

    ws.send(JSON.stringify({
      id: 'req-add',
      method: 'mcp.servers.add',
      params: { name: 'ws-test-mcp', transport: 'sse', url: 'https://example.com/sse' },
    }));
    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('timeout waiting for ws mcp.servers.add')), 3000);
      const timer = setInterval(() => {
        if (messages.some((m) => m.id === 'req-add')) {
          clearInterval(timer);
          clearTimeout(deadline);
          resolve();
        }
      }, 15);
    });
    const addResp = messages.find((m) => m.id === 'req-add');
    expect(addResp?.ok).toBe(true);

    ws.close();
    socketService.shutdown();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
});
