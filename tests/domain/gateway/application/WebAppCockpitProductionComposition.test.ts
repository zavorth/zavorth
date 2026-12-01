import crypto from 'node:crypto';
import fs from 'node:fs';
import * as http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { WebSocket } from 'ws';
import type { SharedSurfaceRuntime } from '../../../../src/domain/execution/orchestrator/SurfaceRuntime.js';
import type { MeetingAdapterBinding, MeetingPluginOsHost } from '../../../../src/domain/meeting/MeetingRuntimeContract.js';
import { createPluginOsWireAdapterStores } from '../../../../src/domain/ecosystem/application/PluginOsWireAdapterStores.js';
import { ZavorthControlAuthService } from '../../../../src/domain/security/application/ZavorthControlAuthService.js';
import { WebAppService } from '../../../../src/domain/surface/application/WebAppService.js';

const CONTROL_TOKEN = 'test-cockpit-control-token-32-chars-min';
const JWT_SECRET = 'test-cockpit-jwt-secret-32-chars-minimum';

jest.setTimeout(600_000);

const tempDirs: string[] = [];
const cleanupCallbacks: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  for (const fn of cleanupCallbacks.splice(0).reverse()) {
    await fn();
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  delete process.env.ZAVORTH_WEB_AUTH_TOKEN;
  delete process.env.ZAVORTH_CONTROL_JWT_SECRET;
  delete process.env.ZAVORTH_GATEWAY_CONVERSATIONS_DB;
  delete process.env.ZAVORTH_GATEWAY_LOCAL_OWNER_MODE;
  delete process.env.ZAVORTH_HOME;
  delete process.env.ZAVORTH_NO_RESPAWN;
  delete process.env.ZAVORTH_UPDATE_ADMISSION;
  delete process.env.ZAVORTH_UPDATE_FEED_FILE;
  delete process.env.ZAVORTH_UPDATE_ARTIFACT_FILE;
  delete process.env.ZAVORTH_UPDATE_ARTIFACT_SHA256;
});

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cockpit-prod-'));
  tempDirs.push(dir);
  return dir;
}

function extractHistoryMessages(
  result: Record<string, unknown> | undefined,
): Array<{ id: string; content: string; role?: string }> {
  const session = result?.session as { messages?: unknown[]; transcript?: unknown[] } | undefined;
  const gst = result?.gatewaySessionTools as { history?: { messages?: unknown[]; transcript?: unknown[] } } | undefined;
  const snap = result?.snapshot as { messages?: unknown[] } | undefined;
  const raw =
    (Array.isArray(session?.messages) ? session.messages : undefined)
    ?? (Array.isArray(session?.transcript) ? session.transcript : undefined)
    ?? (Array.isArray(gst?.history?.messages) ? gst.history.messages : undefined)
    ?? (Array.isArray(snap?.messages) ? snap.messages : undefined)
    ?? (Array.isArray(result?.messages) ? result.messages : undefined)
    ?? [];
  return raw as Array<{ id: string; content: string; role?: string }>;
}

function createRuntimeFixture(webUserId: string | null): SharedSurfaceRuntime {
  return {
    webUserId,
    taskManager: {
      getRecentTasks: () => [],
      getRecentTasksByChat: () => [],
      getTask: (taskId: string) => {
        throw new Error(`Unknown task ${taskId}`);
      },
    },
    permissionService: {
      listRequests: async () => [],
    },
    permissionController: {
      resolvePermissionReference: async (ref: string) => {
        throw new Error(`Unknown permission ${ref}`);
      },
      shortPermissionId: () => 'perm-short',
      handlePermissionCallback: async () => {},
      handleApproval: async () => {},
      handleRejection: async () => {},
      formatPermissionCreatedMessage: () => 'Permission required',
    },
    workflowRunService: {
      listRuns: () => [],
    },
    parser: {
      parse: (rawMessage: string) => ({
        command_type: 'chat',
        command_args: rawMessage,
        normalized_message: rawMessage,
        explicit_executor: null,
      }) as ReturnType<SharedSurfaceRuntime['parser']['parse']>,
    },
    taskOrchestrationController: {
      handleTaskMessage: async () => ({ id: 'task-1', status: 'completed' }),
    },
    workflowController: {
      handleWorkflow: async () => {},
    },
  };
}

interface StartedWebAppHost {
  readonly webApp: WebAppService;
  readonly controlToken: string;
  readonly port: number;
  readonly dbPath: string;
  readonly stop: () => Promise<void>;
}

async function startWebAppHost(options: {
  readonly dir: string;
  readonly dbPath?: string;
  readonly webUserId?: string | null;
  readonly pluginOs?: MeetingPluginOsHost | null;
}): Promise<StartedWebAppHost> {
  process.env.ZAVORTH_WEB_AUTH_TOKEN = CONTROL_TOKEN;
  process.env.ZAVORTH_CONTROL_JWT_SECRET = JWT_SECRET;
  const dbPath = options.dbPath ?? path.join(options.dir, 'conversations.sqlite');
  process.env.ZAVORTH_GATEWAY_CONVERSATIONS_DB = dbPath;
  process.env.ZAVORTH_HOME = path.join(options.dir, 'zavorth-home');
  fs.mkdirSync(process.env.ZAVORTH_HOME, { recursive: true });

  const auth = new ZavorthControlAuthService();
  const controlToken = (auth as unknown as { token: string }).token;
  const webApp = new WebAppService(auth, { pluginOs: options.pluginOs || null });
  webApp.attachRuntime(createRuntimeFixture(options.webUserId ?? 'owner-user-1'));

  const server = http.createServer((req, res) => {
    const origin = req.headers.host || '127.0.0.1';
    const url = new URL(req.url || '/', `http://${origin}`);
    void webApp.handleRequest(req, res, url, url.pathname);
  });
  server.on('upgrade', (req, socket, head) => {
    const handled = webApp.handleUpgrade(req, socket, head);
    if (!handled) {
      socket.destroy();
    }
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral port.');
  }

  let stopped = false;
  const stop = async (): Promise<void> => {
    if (stopped) return;
    stopped = true;
    webApp.stop();
    if (typeof server.closeIdleConnections === 'function') {
      server.closeIdleConnections();
    }
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    await Promise.race([
      new Promise<void>((resolve) => server.close(() => resolve())),
      new Promise<void>((resolve) => setTimeout(resolve, 2_000)),
    ]);
  };
  cleanupCallbacks.push(stop);

  return {
    webApp,
    controlToken,
    port: addr.port,
    dbPath,
    stop,
  };
}

class RpcWsClient {
  readonly ws: WebSocket;
  readonly frames: Array<Record<string, unknown>> = [];
  closeEvent: { code: number; reason: string } | null = null;
  private seq = 0;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (data) => {
      this.frames.push(JSON.parse(String(data)) as Record<string, unknown>);
    });
    ws.on('close', (code, reason) => {
      this.closeEvent = { code, reason: reason.toString() };
    });
  }

  static async connect(url: string, headers?: Record<string, string>): Promise<RpcWsClient> {
    const ws = new WebSocket(url, { headers });
    const client = new RpcWsClient(ws);
    cleanupCallbacks.push(() => client.close());
    await new Promise<void>((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
      ws.once('unexpected-response', (_req, res) => {
        reject(new Error(`HTTP ${res.statusCode ?? 0}`));
      });
    });
    return client;
  }

  async rpc(method: string, params: Record<string, unknown> = {}, timeoutMs = 180_000): Promise<{
    readonly ok: boolean;
    readonly result?: Record<string, unknown>;
    readonly error?: { readonly code: string; readonly message: string };
  }> {
    const id = `rpc-${++this.seq}`;
    this.ws.send(JSON.stringify({ id, method, params }));
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const match = this.frames.find((frame) => frame.type === 'response' && frame.id === id);
      if (match) {
        return {
          ok: match.ok === true,
          result: match.result as Record<string, unknown> | undefined,
          error: match.error as { code: string; message: string } | undefined,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    throw new Error(`Timed out waiting for RPC response to ${method}`);
  }

  async waitForClose(timeoutMs = 5_000): Promise<{ code: number; reason: string }> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.closeEvent) {
        return this.closeEvent;
      }
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    throw new Error('Timed out waiting for WebSocket close');
  }

  close(): void {
    try {
      if (this.ws.readyState === this.ws.OPEN || this.ws.readyState === this.ws.CONNECTING) {
        this.ws.close();
      }
    } catch {
      // Ignore already closed socket during test cleanup.
    }
  }
}

describe('WebAppService canonical Cockpit production composition', () => {
  it('2.1 rewinds and switches branches over canonical chat.send / chat.history with restart persistence', async () => {
    const dir = createTempDir();
    const dbPath = path.join(dir, 'cockpit-rewind.sqlite');
    const sessionId = `cockpit-rewind-${Date.now()}`;
    const host1 = await startWebAppHost({ dir, dbPath });

    const client1 = await RpcWsClient.connect(
      `ws://127.0.0.1:${host1.port}/api/domain/surface/web/gateway/ws?sessionId=${encodeURIComponent(sessionId)}&replay=none`,
      { Authorization: `Bearer ${host1.controlToken}` },
    );

    // Real canonical chat sends via SharedSurface command boundary (no adapter seed)
    const send1 = await client1.rpc('chat.send', { sessionId, message: '/status alpha turn one' });
    expect(send1.ok).toBe(true);
    const send2 = await client1.rpc('chat.send', { sessionId, message: '/status alpha turn two' });
    expect(send2.ok).toBe(true);

    const historyBefore = await client1.rpc('chat.history', { sessionId });
    expect(historyBefore.ok).toBe(true);
    const initialMessages = extractHistoryMessages(historyBefore.result);
    const firstTurnMsg = initialMessages.find((msg) => msg.content.includes('alpha turn one'));
    const secondTurnMsg = initialMessages.find((msg) => msg.content.includes('alpha turn two'));
    expect(firstTurnMsg).toBeDefined();
    expect(secondTurnMsg).toBeDefined();

    // Rewind to before the second turn through production Cockpit handler
    const rewindRes = await client1.rpc('session.rewind', {
      sessionId,
      entryId: secondTurnMsg!.id,
      label: 'before-turn-two',
    });
    expect(rewindRes.ok).toBe(true);

    const historyAfterRewind = await client1.rpc('chat.history', { sessionId });
    const rewoundMessages = extractHistoryMessages(historyAfterRewind.result);
    expect(rewoundMessages.some((msg) => msg.content.includes('alpha turn one'))).toBe(true);
    expect(rewoundMessages.some((msg) => msg.content.includes('alpha turn two'))).toBe(false);

    // Send on the rewound branch -> forks canonically
    const send3 = await client1.rpc('chat.send', { sessionId, message: '/status beta branch turn' });
    expect(send3.ok).toBe(true);

    const branchesRes = await client1.rpc('session.branches.list', { sessionId });
    expect(branchesRes.ok).toBe(true);
    const branches = (branchesRes.result?.branches ?? []) as Array<{ id: string; preview?: string }>;
    const originalTip = branches.find((branch) => branch.id === initialMessages[initialMessages.length - 1]!.id);
    expect(originalTip).toBeDefined();

    // Switch back to the original branch tip and confirm chat.history restores it
    const switchRes = await client1.rpc('session.branches.switch', {
      sessionId,
      branchId: originalTip!.id,
    });
    expect(switchRes.ok).toBe(true);

    const historySwitched = await client1.rpc('chat.history', { sessionId });
    const switchedMessages = extractHistoryMessages(historySwitched.result);
    expect(switchedMessages.some((msg) => msg.content.includes('alpha turn two'))).toBe(true);

    client1.close();
    await host1.stop();

    // Restart WebAppService on same dbPath + ledger and confirm persisted history + branches remain intact
    const host2 = await startWebAppHost({ dir, dbPath });
    const client2 = await RpcWsClient.connect(
      `ws://127.0.0.1:${host2.port}/api/domain/surface/web/gateway/ws?sessionId=${encodeURIComponent(sessionId)}&replay=none`,
      { Authorization: `Bearer ${host2.controlToken}` },
    );
    const persistedHistory = await client2.rpc('chat.history', { sessionId });
    expect(persistedHistory.ok).toBe(true);
    const persistedMessages = extractHistoryMessages(persistedHistory.result);
    expect(persistedMessages.some((msg) => msg.content.includes('alpha turn two'))).toBe(true);

    const persistedBranches = await client2.rpc('session.branches.list', { sessionId });
    expect(persistedBranches.ok).toBe(true);
    expect(((persistedBranches.result?.branches ?? []) as unknown[]).length).toBeGreaterThanOrEqual(2);
  });

  it('2.2 authenticates Gateway WebSocket clients with device tokens, enforces scopes, and disconnects on revoke', async () => {
    const dir = createTempDir();
    const host = await startWebAppHost({ dir });
    const sessionId = `cockpit-dev-${Date.now()}`;

    // Admin socket approves device pairing without exposing raw token
    const adminWs = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?sessionId=${encodeURIComponent(sessionId)}`,
      { Authorization: `Bearer ${host.controlToken}` },
    );
    const reqRes = await adminWs.rpc('device.pair.request', {
      deviceId: 'dev-prod-1',
      publicKey: 'pk-prod-1',
      platform: 'win32',
      role: 'operator',
      scopes: ['operator.read', 'operator.write'],
    });
    expect(reqRes.ok).toBe(true);
    const requestId = String(reqRes.result?.requestId ?? '');

    const approveRes = await adminWs.rpc('device.pair.approve', { requestId });
    expect(approveRes.ok).toBe(true);
    expect(JSON.stringify(approveRes.result)).not.toContain('tokenHash');

    // Device receives its in-band token over its matching device channel
    const bootstrapDeviceWs = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?sessionId=${encodeURIComponent(sessionId)}&callerDeviceId=dev-prod-1`,
      { Authorization: `Bearer ${host.controlToken}` },
    );
    const rotateRes = await bootstrapDeviceWs.rpc('device.token.rotate', {
      deviceId: 'dev-prod-1',
      role: 'operator',
      scopes: ['operator.read'],
    });
    expect(rotateRes.ok).toBe(true);
    expect(rotateRes.result?.tokenDelivery).toBe('in-band');
    const deviceToken = String(rotateRes.result?.token ?? '');
    expect(deviceToken.length).toBeGreaterThan(10);
    bootstrapDeviceWs.close();

    // Bad device token is rejected at HTTP 401 upgrade without falling back to control token
    await expect(
      RpcWsClient.connect(
        `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?sessionId=${encodeURIComponent(sessionId)}`,
        {
          'x-zavorth-device-id': 'dev-prod-1',
          'x-zavorth-device-token': 'invalid-token',
          'x-zavorth-device-role': 'operator',
          'x-zavorth-device-scopes': 'operator.read',
        },
      ),
    ).rejects.toThrow('HTTP 401');

    // Valid read-only device token socket connects WITHOUT shared control token
    const deviceWs = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?sessionId=${encodeURIComponent(sessionId)}`,
      {
        'x-zavorth-device-id': 'dev-prod-1',
        'x-zavorth-device-token': deviceToken,
        'x-zavorth-device-role': 'operator',
        'x-zavorth-device-scopes': 'operator.read',
      },
    );

    const readOk = await deviceWs.rpc('device.pair.list', {});
    expect(readOk.ok).toBe(true);

    // Read-only device socket is denied write/admin methods with caller_missing_scope
    const deniedWrite = await deviceWs.rpc('board.update', {
      sessionId,
      title: 'Unauthorized Write',
    });
    expect(deniedWrite.ok).toBe(false);
    expect(deniedWrite.error?.code).toBe('caller_missing_scope');

    // Admin revokes token -> connected device socket closes with 4001 and reconnect fails HTTP 401
    const revokeRes = await adminWs.rpc('device.token.revoke', {
      deviceId: 'dev-prod-1',
      role: 'operator',
    });
    expect(revokeRes.ok).toBe(true);

    const closed = await deviceWs.waitForClose(5_000);
    expect(closed.code).toBe(4001);

    await expect(
      RpcWsClient.connect(
        `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?sessionId=${encodeURIComponent(sessionId)}`,
        {
          'x-zavorth-device-id': 'dev-prod-1',
          'x-zavorth-device-token': deviceToken,
          'x-zavorth-device-role': 'operator',
          'x-zavorth-device-scopes': 'operator.read',
        },
      ),
    ).rejects.toThrow('HTTP 401');
  });

  it('2.3 composes canonical meeting runtimes, fails closed without adapter artifacts, and preserves SSRF protections', async () => {
    const dir = createTempDir();
    const host = await startWebAppHost({ dir });
    const adminWs = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${host.controlToken}` },
    );

    const ssrfJoin = await adminWs.rpc('meeting.join', {
      meetingUrl: 'http://127.0.0.1:9999/private-meeting',
      mode: 'assist',
    });
    expect(ssrfJoin.ok).toBe(false);
    expect(ssrfJoin.error?.code).toBe('ssrf_blocked');

    const statusRes = await adminWs.rpc('meeting.status', {});
    expect(statusRes.ok).toBe(true);
    expect(statusRes.result?.runtimeReady).toBe(false);
    expect(statusRes.result?.transportKind).toBe('chrome');
    expect(statusRes.result?.activeCount).toBe(0);
    expect(statusRes.result?.activeSession).toBeNull();

    const unavailableJoin = await adminWs.rpc('meeting.join', {
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      title: 'Canonical runtime availability probe',
      mode: 'agent',
    });
    expect(unavailableJoin.ok).toBe(false);
    expect(unavailableJoin.error?.code).toBe('meeting_runtime_unavailable');

    const sessions = await adminWs.rpc('meeting.sessions.list', {});
    expect(sessions.ok).toBe(true);
    expect(sessions.result?.sessions).toEqual([]);
  });

  it('2.3b routes Meeting RPCs through an explicit Plugin OS adapter and persists final transcripts', async () => {
    const dir = createTempDir();
    const actions: Array<Record<string, unknown>> = [];
    let canonicalState: 'active' | 'ended' = 'active';
    const canonicalSession = () => ({
      id: 'canonical-production-fixture',
      state: canonicalState,
      notes: ['Explicit Plugin OS production-composition fixture.'],
      browserLeft: canonicalState === 'ended',
      chrome: {
        browserTab: { targetId: 'plugin-os-production-target' },
        health: {
          inCall: canonicalState === 'active',
          meetingEnded: false,
          recentTranscript: [
            { at: '2026-11-28T12:00:00.000Z', speaker: 'Host', text: 'Initial canonical caption' },
          ],
        },
      },
    });
    const binding: MeetingAdapterBinding = {
      kind: 'meeting',
      id: 'google-meet',
      pluginId: 'google-meet',
      capabilityId: 'meeting.google-meet.runtime',
      metadata: { hosts: ['meet.google.com'] },
      handler: async (input) => {
        actions.push({ ...input });
        switch (input.action) {
          case 'join':
            canonicalState = 'active';
            return { session: canonicalSession() };
          case 'status':
            return { found: true, session: canonicalSession() };
          case 'transcript':
            return {
              found: true,
              droppedLines: 0,
              epoch: 'production-fixture-epoch',
              lines: [
                { at: '2026-11-28T12:00:00.000Z', speaker: 'Host', text: 'Initial canonical caption' },
                ...(canonicalState === 'ended'
                  ? [{ at: '2026-11-28T12:00:01.000Z', speaker: 'Host', text: 'Final canonical caption' }]
                  : []),
              ],
            };
          case 'leave':
            canonicalState = 'ended';
            return { found: true, session: canonicalSession(), browserLeft: true };
          case 'setup':
            return {
              providerId: 'google-meet',
              providerLabel: 'Google Meet',
              installed: true,
              installationReady: true,
              userReady: false,
              checks: [{ id: 'login', state: 'configuration_required', message: 'Sign in required.' }],
              modes: [],
              ...(input.setupAction === 'test' ? { tested: true } : {}),
            };
          default:
            throw new Error('Unsupported production fixture action.');
        }
      },
    };
    const wireAdapters = createPluginOsWireAdapterStores();
    wireAdapters.meetingAdapters.register(binding);
    const host = await startWebAppHost({
      dir,
      pluginOs: { ready: Promise.resolve(null), wireAdapters },
    });
    const adminWs = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${host.controlToken}` },
    );

    const joined = await adminWs.rpc('meeting.join', {
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      title: 'Plugin OS production composition',
      mode: 'transcribe',
    });
    expect(joined.ok).toBe(true);
    const desktopSession = joined.result?.session as { sessionId: string; transcriptCount: number };
    expect(desktopSession.sessionId).toMatch(/^meet-/);
    expect(actions[0]).toMatchObject({
      action: 'join',
      url: 'https://meet.google.com/abc-defg-hij',
      mode: 'transcribe',
      agentId: 'main',
    });

    const activeTranscript = await adminWs.rpc('meeting.transcript', {
      sessionId: desktopSession.sessionId,
      sinceIndex: 0,
    });
    expect(activeTranscript.ok).toBe(true);
    expect(activeTranscript.result?.lines).toEqual([
      expect.objectContaining({ text: 'Initial canonical caption' }),
    ]);

    const left = await adminWs.rpc('meeting.leave', { sessionId: desktopSession.sessionId });
    expect(left.ok).toBe(true);
    expect((left.result?.session as { status: string; transcriptCount: number }).status).toBe('ended');
    expect((left.result?.session as { transcriptCount: number }).transcriptCount).toBe(2);
    expect(actions.map((action) => action.action)).toEqual(['join', 'transcript', 'transcript', 'leave', 'transcript']);

    const finalTranscript = await adminWs.rpc('meeting.transcript', {
      sessionId: desktopSession.sessionId,
      sinceIndex: 0,
    });
    expect(finalTranscript.ok).toBe(true);
    expect(finalTranscript.result?.lines).toEqual([
      expect.objectContaining({ text: 'Initial canonical caption' }),
      expect.objectContaining({ text: 'Final canonical caption' }),
    ]);

    const setup = await adminWs.rpc('meeting.setup', {
      providerId: 'google-meet',
      action: 'test',
      mode: 'assist',
    });
    expect(setup.ok).toBe(true);
    expect(setup.result).toMatchObject({ providerId: 'google-meet', tested: true, userReady: false });
    expect(actions.at(-1)).toMatchObject({ action: 'setup', setupAction: 'test', mode: 'agent' });
  });

  it('2.4 enforces ZAVORTH_NO_RESPAWN policy and executes verified isolated update staging under ZAVORTH_HOME', async () => {
    const dir = createTempDir();
    const host = await startWebAppHost({ dir });
    const adminWs = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${host.controlToken}` },
    );

    const payloadBytes = Buffer.from('zavorth-release-9.9.9-archive', 'utf8');
    const artifactSha = crypto.createHash('sha256').update(payloadBytes).digest('hex');
    const artifactPath = path.join(dir, 'release-9.9.9.bin');
    fs.writeFileSync(artifactPath, payloadBytes);

    const feedPath = path.join(dir, 'update-feed.json');
    fs.writeFileSync(
      feedPath,
      JSON.stringify({
        stable: {
          version: '9.9.9',
          notes: 'Controlled production verification release',
        },
        'extended-stable': {
          version: '2026.11.33',
          notes: 'Extended-stable release stream',
        },
      }),
    );

    process.env.ZAVORTH_UPDATE_FEED_FILE = feedPath;

    // 1. Missing artifact must fail closed without creating sentinel or advancing version.
    process.env.ZAVORTH_UPDATE_ARTIFACT_FILE = path.join(dir, 'missing-release.bin');
    process.env.ZAVORTH_UPDATE_ARTIFACT_SHA256 = '0'.repeat(64);
    const missingArtifactRes = await adminWs.rpc('update.run', {
      channel: 'stable',
      targetVersion: '9.9.9',
    });
    expect(missingArtifactRes.ok).toBe(false);
    expect(missingArtifactRes.error?.code).toBe('update_artifact_not_found');
    const sentinelPath = path.join(process.env.ZAVORTH_HOME!, 'last-applied-update.json');
    expect(fs.existsSync(sentinelPath)).toBe(false);

    // 2. Corrupt / mismatched SHA-256 must fail closed without creating sentinel or advancing version.
    process.env.ZAVORTH_UPDATE_ARTIFACT_FILE = artifactPath;
    process.env.ZAVORTH_UPDATE_ARTIFACT_SHA256 = 'f'.repeat(64);
    const mismatchRes = await adminWs.rpc('update.run', {
      channel: 'stable',
      targetVersion: '9.9.9',
    });
    expect(mismatchRes.ok).toBe(false);
    expect(mismatchRes.error?.code).toBe('update_checksum_mismatch');
    expect(fs.existsSync(sentinelPath)).toBe(false);

    // 3. Configure valid artifact + matching SHA-256 and exercise admission denial under ZAVORTH_NO_RESPAWN.
    process.env.ZAVORTH_UPDATE_ARTIFACT_SHA256 = artifactSha;

    process.env.ZAVORTH_NO_RESPAWN = '1';
    const blockedRes = await adminWs.rpc('update.run', { channel: 'stable' });
    expect(blockedRes.ok).toBe(false);
    expect(blockedRes.error?.code).toBe('update_admission_denied');

    delete process.env.ZAVORTH_NO_RESPAWN;
    const extCheckRes = await adminWs.rpc('update.check', { channel: 'extended-stable' });
    expect(extCheckRes.ok).toBe(true);
    expect(extCheckRes.result?.channel).toBe('extended-stable');
    expect(extCheckRes.result?.latestVersion).toBe('2026.11.33');

    const checkRes = await adminWs.rpc('update.check', { channel: 'stable' });
    expect(checkRes.ok).toBe(true);
    expect(checkRes.result?.latestVersion).toBe('9.9.9');
    expect(checkRes.result?.updateAvailable).toBe(true);

    const runRes = await adminWs.rpc('update.run', {
      channel: 'stable',
      targetVersion: '9.9.9',
    });
    expect(runRes.ok).toBe(true);
    expect(runRes.result?.currentVersion).toBe('9.9.9');
    const lastRun = runRes.result?.lastRun as { ok: boolean; status: string; targetVersion: string };
    expect(lastRun.ok).toBe(true);
    expect(lastRun.status).toBe('succeeded');
    expect(lastRun.targetVersion).toBe('9.9.9');

    expect(fs.existsSync(sentinelPath)).toBe(true);
    const sentinel = JSON.parse(fs.readFileSync(sentinelPath, 'utf8')) as {
      sha256: string;
      version: string;
      artifactBytes: number;
      stagedArtifactPath: string;
      installedArtifactPath: string;
      restartSentinelPath: string;
    };
    expect(sentinel.version).toBe('9.9.9');
    expect(sentinel.sha256).toBe(artifactSha);
    expect(sentinel.artifactBytes).toBe(payloadBytes.byteLength);
    expect(fs.readFileSync(sentinel.stagedArtifactPath)).toEqual(payloadBytes);
    expect(fs.readFileSync(sentinel.installedArtifactPath)).toEqual(payloadBytes);
    expect(fs.existsSync(sentinel.restartSentinelPath)).toBe(true);
    const restartSentinel = JSON.parse(fs.readFileSync(sentinel.restartSentinelPath, 'utf8')) as {
      phase: string;
      targetVersion: string;
      artifactSha256: string;
      restartRequired: boolean;
    };
    expect(restartSentinel.phase).toBe('ready-for-restart');
    expect(restartSentinel.targetVersion).toBe('9.9.9');
    expect(restartSentinel.artifactSha256).toBe(artifactSha);
    expect(restartSentinel.restartRequired).toBe(true);
  });

  it('2.5 binds workboards to canonical sessions and executes real declared session.patch and session.compact actions', async () => {
    const dir = createTempDir();
    const host = await startWebAppHost({ dir });
    const adminWs = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${host.controlToken}` },
    );

    // Nonexistent session rejected cleanly
    const missingGet = await adminWs.rpc('board.get', { sessionId: 'does-not-exist-999' });
    expect(missingGet.ok).toBe(false);
    expect(missingGet.error?.code).toBe('session_not_found');

    // Create canonical session and send a message
    const created = await adminWs.rpc('session.create', {
      replayMode: 'none',
      message: '/status canonical workboard session',
    });
    expect(created.ok).toBe(true);
    const realSessionId = String(
      (created.result as { sessionId?: string; spawn?: { sessionId?: string } }).sessionId ??
      (created.result as { spawn?: { sessionId?: string } }).spawn?.sessionId ??
      '',
    );
    expect(realSessionId.length).toBeGreaterThan(0);

    const sendMsg = await adminWs.rpc('chat.send', {
      sessionId: realSessionId,
      message: '/status canonical workboard task turn',
    });
    expect(sendMsg.ok).toBe(true);

    const boardUpdate = await adminWs.rpc('board.update', {
      sessionId: realSessionId,
      title: 'Live Execution Board',
      ops: [
        { type: 'upsert', item: { id: 'item-1', title: 'Patch label & compact', status: 'in_progress', priority: 'high' } },
        { type: 'declare_actions', actions: ['session.patch', 'session.compact'] },
      ],
    });
    expect(boardUpdate.ok).toBe(true);
    const updatedRevision = Number((boardUpdate.result as { revision?: number })?.revision ?? 2);

    // Must grant capability before executing declared actions
    const ungrantedAction = await adminWs.rpc('board.action', {
      sessionId: realSessionId,
      action: 'session.patch',
      params: { label: 'Board Patched Label' },
    });
    expect(ungrantedAction.ok).toBe(false);
    expect(ungrantedAction.error?.code).toBe('capability_not_granted');

    // Stale expectedRevision is rejected cleanly
    const conflictAction = await adminWs.rpc('board.action', {
      sessionId: realSessionId,
      action: 'grant',
      expectedRevision: 999,
    });
    expect(conflictAction.ok).toBe(false);
    expect(conflictAction.error?.code).toBe('revision_conflict');

    const grantRes = await adminWs.rpc('board.action', {
      sessionId: realSessionId,
      action: 'grant',
      expectedRevision: updatedRevision,
    });
    expect(grantRes.ok).toBe(true);

    // Execute real canonical session.patch via workboard
    const patchAction = await adminWs.rpc('board.action', {
      sessionId: realSessionId,
      action: 'session.patch',
      expectedRevision: updatedRevision + 1,
      params: { label: 'Board Patched Label' },
    });
    expect(patchAction.ok).toBe(true);

    const stateAfterPatch = await adminWs.rpc('session.state', { sessionId: realSessionId });
    expect(stateAfterPatch.ok).toBe(true);
    expect(JSON.stringify(stateAfterPatch.result)).toContain('Board Patched Label');

    // Execute real canonical session.compact via workboard
    const compactAction = await adminWs.rpc('board.action', {
      sessionId: realSessionId,
      action: 'session.compact',
      params: { summary: 'Compacted via canonical workboard action', keepLastMessages: 1 },
    });
    expect(compactAction.ok).toBe(true);

    const historyAfterCompact = await adminWs.rpc('chat.history', { sessionId: realSessionId });
    expect(historyAfterCompact.ok).toBe(true);
    expect(JSON.stringify(historyAfterCompact.result)).toContain('Compacted via canonical workboard action');
  });
});
