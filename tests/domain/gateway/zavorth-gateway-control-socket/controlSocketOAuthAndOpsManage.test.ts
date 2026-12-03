import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { GatewayOAuthControlHandler } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketOAuthManage.js';
import { GatewayOpsControlHandler } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketOpsManage.js';
import { ZavorthGatewayControlSocketService } from '../../../../src/domain/gateway/application/ZavorthGatewayControlSocketService.js';

describe('GatewayOAuthControlHandler & GatewayOpsControlHandler', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ops-oauth-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('runs PKCE and device_code OAuth flows, enforces state, persists credentials, and disconnects', async () => {
    const pkceProvider = {
      config: { clientId: 'cid-pkce' },
      flowType: 'authorization_code_pkce',
      buildAuthUrl: (cfg: Record<string, unknown>, redirectUri: string, state: string, challenge: string) =>
        `https://auth.example.com/authorize?client_id=${cfg.clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&code_challenge=${challenge}`,
      exchangeToken: async (_cfg: Record<string, unknown>, code: string) => ({
        access_token: `tok-${code}`,
        refresh_token: 'ref-1',
        expires_in: 3600,
        email: 'op@example.com',
      }),
      mapTokens: (tokens: Record<string, unknown>) => ({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresIn: tokens.expires_in,
        email: tokens.email,
      }),
    };

    const unconfiguredProvider = {
      config: { clientId: '' },
      flowType: 'authorization_code_pkce',
      mapTokens: (tokens: Record<string, unknown>) => tokens,
    };

    const deviceProvider = {
      config: { clientId: 'cid-device' },
      flowType: 'device_code',
      requestDeviceCode: async () => ({
        device_code: 'dev-code-1',
        user_code: 'ABCD-1234',
        verification_uri: 'https://auth.example.com/device',
        interval: 2,
        expires_in: 300,
      }),
      pollToken: async () => ({
        ok: true,
        data: { access_token: 'tok-dev-999', expires_in: 3600 },
      }),
      mapTokens: (tokens: Record<string, unknown>) => ({
        accessToken: tokens.access_token,
        expiresIn: tokens.expires_in,
        displayName: 'Device User',
      }),
    };

    const oauth = new GatewayOAuthControlHandler({
      tokensDir: path.join(tmpDir, 'oauth'),
      loadProviders: async () => ({
        providerA: pkceProvider,
        providerB: unconfiguredProvider,
        providerC: deviceProvider,
      }),
    });

    const listRes = await oauth.handle('oauth.providers', {});
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      const providers = (listRes.result as { providers: Array<{ id: string; clientConfigured: boolean }> }).providers;
      expect(providers.find((p) => p.id === 'providerA')?.clientConfigured).toBe(true);
      expect(providers.find((p) => p.id === 'providerB')?.clientConfigured).toBe(false);
    }

    const missingCreds = await oauth.handle('oauth.start', {
      providerId: 'providerB',
      client_redirect_uri: 'http://127.0.0.1:41111/callback',
    });
    expect(missingCreds.ok).toBe(false);
    if (!missingCreds.ok) expect(missingCreds.code).toBe('oauth_credentials_missing');

    const started = await oauth.handle('oauth.start', {
      providerId: 'providerA',
      client_redirect_uri: 'http://127.0.0.1:41112/callback',
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const tx = started.result as { sessionId: string; state: string; authorizeUrl: string };
    expect(tx.authorizeUrl).toContain('code_challenge=');

    const badCb = await oauth.handle('oauth.callback', {
      sessionId: tx.sessionId,
      code: 'ok',
      state: 'tampered',
    });
    expect(badCb.ok).toBe(false);

    const started2 = await oauth.handle('oauth.start', {
      providerId: 'providerA',
      client_redirect_uri: 'http://127.0.0.1:41113/callback',
    });
    expect(started2.ok).toBe(true);
    if (!started2.ok) return;
    const tx2 = started2.result as { sessionId: string; state: string };

    const okCb = await oauth.handle('oauth.callback', {
      sessionId: tx2.sessionId,
      code: 'secret-code',
      state: tx2.state,
    });
    expect(okCb.ok).toBe(true);

    const devStart = await oauth.handle('oauth.start', { providerId: 'providerC' });
    expect(devStart.ok).toBe(true);
    if (devStart.ok) {
      const dtx = devStart.result as { sessionId: string; userCode: string };
      expect(dtx.userCode).toBe('ABCD-1234');
      const devPoll = await oauth.handle('oauth.poll', { sessionId: dtx.sessionId });
      expect(devPoll.ok).toBe(true);
      if (devPoll.ok) {
        expect((devPoll.result as { status: string }).status).toBe('authorized');
      }
    }

    const providersAfter = await oauth.listProviders();
    expect(providersAfter.find((p) => p.id === 'providerA')?.connected).toBe(true);
    expect(providersAfter.find((p) => p.id === 'providerA')?.email).toBe('op@example.com');
    expect(providersAfter.find((p) => p.id === 'providerC')?.connected).toBe(true);

    await oauth.handle('oauth.disconnect', { providerId: 'providerA' });
    expect((await oauth.listProviders()).find((p) => p.id === 'providerA')?.connected).toBe(false);
  });

  it('handles chunked upload + cancel cleanup, durable mail state + unconfigured fail, and voice status/lease/transcribe over WS', async () => {
    const ops = new GatewayOpsControlHandler({
      uploadsDir: path.join(tmpDir, 'uploads'),
      mailStateFile: path.join(tmpDir, 'mail-state.json'),
      imapConfig: null,
      smtpConfig: null,
      sttAdapter: {
        adapterId: 'test-stt',
        providerId: 'test-stt',
        supportedModes: ['batch'],
        transcribe: async (input) => ({
          text: `decoded:${input.audio.toString('utf8')}`,
          segments: [],
          providerEvidence: { providerId: 'test-stt', modelId: 'm1', metadata: {} },
        }),
      },
      ttsAdapter: null,
    });

    const startRes = await ops.handle('upload.start', { name: 'notes.txt', mimeType: 'text/plain', totalBytes: 5 });
    expect(startRes.ok).toBe(true);
    if (!startRes.ok) return;
    const { uploadId } = startRes.result as { uploadId: string };
    await ops.handle('upload.chunk', { uploadId, chunkBase64: Buffer.from('hello').toString('base64') });
    const completeRes = await ops.handle('upload.complete', { uploadId });
    expect(completeRes.ok).toBe(true);
    if (completeRes.ok) {
      const filePath = (completeRes.result as { filePath: string }).filePath;
      expect(fs.readFileSync(filePath, 'utf8')).toBe('hello');
    }

    const cancelStart = await ops.handle('upload.start', { name: 'abort.bin', totalBytes: 4 });
    expect(cancelStart.ok).toBe(true);
    if (cancelStart.ok) {
      const cancelId = (cancelStart.result as { uploadId: string }).uploadId;
      await ops.handle('upload.chunk', { uploadId: cancelId, chunkBase64: Buffer.from('ab').toString('base64') });
      const cancelled = await ops.handle('upload.cancel', { uploadId: cancelId });
      expect(cancelled.ok).toBe(true);
      const afterCancel = await ops.handle('upload.chunk', { uploadId: cancelId, chunkBase64: Buffer.from('cd').toString('base64') });
      expect(afterCancel.ok).toBe(false);
    }

    const unconfMail = await ops.handle('mail.list', {});
    expect(unconfMail.ok).toBe(false);
    if (!unconfMail.ok) expect(unconfMail.code).toBe('mail_imap_not_configured');

    const markRes = await ops.handle('mail.markRead', { mailId: 'mail-42' });
    expect(markRes.ok).toBe(true);
    const readIdsRes = await ops.handle('mail.readIds', {});
    expect(readIdsRes.ok).toBe(true);
    if (readIdsRes.ok) {
      expect((readIdsRes.result as { readIds: string[] }).readIds).toContain('mail-42');
    }

    const sttRes = await ops.handle('voice.transcribe', {
      dataUrl: `data:text/plain;base64,${Buffer.from('wave').toString('base64')}`,
    });
    expect(sttRes.ok).toBe(true);
    if (sttRes.ok) {
      expect((sttRes.result as { text: string }).text).toBe('decoded:wave');
    }

    const ttsMissing = await ops.handle('voice.synthesize', { text: 'hello' });
    expect(ttsMissing.ok).toBe(false);
    if (!ttsMissing.ok) expect(ttsMissing.code).toBe('voice_tts_not_configured');

    // End-to-end WebSocket sanity via ZavorthGatewayControlSocketService
    const socketService = new ZavorthGatewayControlSocketService('/api/web/gateway/ws');
    const server = http.createServer();
    server.on('upgrade', (req, socket, head) => {
      socketService.handleUpgrade(req, socket, head, {
        resolveSessionId: () => 'sess-ops-1',
        createSession: () => 'sess-ops-1',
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
        opsControl: ops,
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/web/gateway/ws`);
    const messages: Array<Record<string, unknown>> = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
    await once(ws, 'open');

    ws.send(JSON.stringify({ id: 'req-voice', method: 'voice.ttsLease', params: { lease: 'desktop:read-aloud', active: true } }));
    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('timeout waiting for voice.ttsLease')), 3000);
      const timer = setInterval(() => {
        if (messages.some((m) => m.id === 'req-voice')) {
          clearInterval(timer);
          clearTimeout(deadline);
          resolve();
        }
      }, 15);
    });
    const voiceResp = messages.find((m) => m.id === 'req-voice');
    expect(voiceResp?.ok).toBe(true);

    ws.close();
    socketService.shutdown();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
});
