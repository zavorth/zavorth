import crypto from 'node:crypto';
import fs from 'node:fs';
import * as http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { WebSocket } from 'ws';
import type {
  ConversationId,
  MessageId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import type { SharedSurfaceRuntime } from '../../../../src/domain/execution/orchestrator/SurfaceRuntime.js';
import { ZavorthControlAuthService } from '../../../../src/domain/security/application/ZavorthControlAuthService.js';
import { WebAppService } from '../../../../src/domain/surface/application/WebAppService.js';
import { TenantRegistryService } from '../../../../src/application/services/TenantRegistryService.js';
import {
  ApprovalAmbiguousOutcomeError,
  ApprovalPreExecutionError,
  buildApprovalIdempotencyKey,
  type ConversationApprovalRecord,
} from '../../../../src/domain/gateway/application/GatewayConversationApprovalService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';
import { config as zavorthConfig } from '../../../../src/shared/config/index.js';
import { ProviderFactory } from '../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import * as sanitizedFetchMod from '../../../../src/domain/security/SanitizedProviderFetch.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import type {
  GatewayCodexControlHandlerLike,
  GatewayControlSocketDeps,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketTypes.js';

const CONTROL_TOKEN = 'test-control-token-32-chars-minimum-secret';
const JWT_SECRET = 'test-jwt-secret-32-chars-minimum-value';

jest.setTimeout(900_000);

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
  delete process.env.ZAVORTH_GATEWAY_ORG_ID;
  delete process.env.ZAVORTH_GATEWAY_LOCAL_OWNER_MODE;
  delete process.env.ZAVORTH_GATEWAY_OWNER_USER_IDS;
  delete process.env.ZAVORTH_TENANT_REGISTRY_STATE_FILE;
});

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-webapp-prod-'));
  tempDirs.push(dir);
  return dir;
}

function signHs256Jwt(claims: Record<string, unknown>, secret = JWT_SECRET): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iat: Math.floor(Date.now() / 1000) - 10,
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...claims,
    }),
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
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
  readonly server: http.Server;
  readonly dbPath: string;
  readonly stop: () => Promise<void>;
}

async function startWebAppHost(options: {
  dir: string;
  dbPath?: string;
  webUserId?: string | null;
  localOwnerMode?: boolean;
  orgId?: string;
  tenantFile?: string;
}): Promise<StartedWebAppHost> {
  process.env.ZAVORTH_CONTROL_JWT_SECRET = JWT_SECRET;
  const dbPath = options.dbPath ?? path.join(options.dir, 'conversations.sqlite');
  process.env.ZAVORTH_GATEWAY_CONVERSATIONS_DB = dbPath;
  process.env.ZAVORTH_GATEWAY_LOCAL_OWNER_MODE = options.localOwnerMode ? 'true' : 'false';
  if (options.orgId) {
    process.env.ZAVORTH_GATEWAY_ORG_ID = options.orgId;
  } else {
    delete process.env.ZAVORTH_GATEWAY_ORG_ID;
  }
  if (options.tenantFile) {
    process.env.ZAVORTH_TENANT_REGISTRY_STATE_FILE = options.tenantFile;
  } else {
    delete process.env.ZAVORTH_TENANT_REGISTRY_STATE_FILE;
  }

  const auth = new ZavorthControlAuthService();
  const controlToken = (auth as unknown as { token: string }).token;
  const webApp = new WebAppService(auth);
  webApp.attachRuntime(createRuntimeFixture(options.webUserId ?? null));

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
    throw new Error('Failed to bind ephemeral TCP port for WebAppService test.');
  }

  const stop = async (): Promise<void> => {
    webApp.stop();
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };
  cleanupCallbacks.push(stop);

  return {
    webApp,
    controlToken,
    port: addr.port,
    server,
    dbPath,
    stop,
  };
}

class RpcWsClient {
  readonly ws: WebSocket;
  readonly frames: Array<Record<string, unknown>> = [];
  private seq = 0;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (data) => {
      this.frames.push(JSON.parse(String(data)) as Record<string, unknown>);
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

  async rpc<T = Record<string, unknown>>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 120_000,
  ): Promise<T> {
    const id = `rpc-${++this.seq}`;
    this.ws.send(JSON.stringify({ id, method, params }));
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const match = this.frames.find((f) => f.type === 'response' && f.id === id);
      if (match) {
        if (match.ok === true) {
          return match.result as T;
        }
        const err = (match.error ?? {}) as { code?: string; message?: string };
        const e = new Error(err.message || 'RPC error') as Error & { code?: string };
        e.code = err.code;
        throw e;
      }
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error(
      `Timed out waiting for RPC response ${method}; received frames: ${JSON.stringify(this.frames)}`,
    );
  }

  close(): void {
    if (this.ws.readyState === this.ws.OPEN || this.ws.readyState === this.ws.CONNECTING) {
      this.ws.close();
    }
  }
}

async function connectRealtimeSocket(
  url: string,
  headers?: Record<string, string>,
): Promise<{
  ws: WebSocket;
  frames: Array<Record<string, unknown>>;
  waitFor: (predicate: (frame: Record<string, unknown>) => boolean, timeoutMs?: number) => Promise<Record<string, unknown>>;
}> {
  const ws = new WebSocket(url, { headers });
  const frames: Array<Record<string, unknown>> = [];
  cleanupCallbacks.push(() => {
    if (ws.readyState === ws.OPEN || ws.readyState === ws.CONNECTING) {
      ws.terminate();
    }
  });
  ws.on('message', (data) => {
    frames.push(JSON.parse(String(data)) as Record<string, unknown>);
  });
  await new Promise<void>((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
    ws.once('unexpected-response', (_req, res) => {
      reject(new Error(`HTTP ${res.statusCode ?? 0}`));
    });
  });
  return {
    ws,
    frames,
    waitFor: async (predicate, timeoutMs = 15_000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const hit = frames.find(predicate);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 15));
      }
      throw new Error(
        `Timed out waiting for realtime frame; received: ${JSON.stringify(frames.map((f) => f.type))}`,
      );
    },
  };
}

function getCompositionFromWebApp(webApp: WebAppService): {
  routeDepsFactory: {
    buildGatewayControlSocketDeps: (req?: http.IncomingMessage) => GatewayControlSocketDeps;
    shutdown: () => void;
  };
  runtimeRoutes: {
    executeCanonicalChatSend: (body: Record<string, unknown>, deps: unknown) => Promise<Record<string, unknown>>;
    setProductMode: (input: { mode: string; requestedBy?: string | null }, deps: unknown) => Promise<Record<string, unknown>>;
    getGatewayControl: () => {
      enableGatewayCapability: (input: Record<string, unknown>, deps: unknown) => Promise<Record<string, unknown>>;
      applyGatewaySelfmod: (input: Record<string, unknown>, deps: unknown) => Promise<Record<string, unknown>>;
    };
  };
} {
  return (webApp as unknown as {
    composition: {
      routeDepsFactory: {
        buildGatewayControlSocketDeps: (req?: http.IncomingMessage) => GatewayControlSocketDeps;
        shutdown: () => void;
      };
      runtimeRoutes: {
        executeCanonicalChatSend: (body: Record<string, unknown>, deps: unknown) => Promise<Record<string, unknown>>;
        setProductMode: (input: { mode: string; requestedBy?: string | null }, deps: unknown) => Promise<Record<string, unknown>>;
        getGatewayControl: () => {
          enableGatewayCapability: (input: Record<string, unknown>, deps: unknown) => Promise<Record<string, unknown>>;
          applyGatewaySelfmod: (input: Record<string, unknown>, deps: unknown) => Promise<Record<string, unknown>>;
        };
      };
    };
  }).composition;
}

describe('Production WebAppService conversation composition, auth boundary, and approval executor', () => {
  it('rejects unauthenticated upgrades and blocks local-owner fallback when disabled or proxied', async () => {
    const dir = createTempDir();
    const host = await startWebAppHost({
      dir,
      webUserId: null,
      localOwnerMode: false,
    });

    // Unauthenticated gateway upgrade must be rejected at HTTP 401.
    await expect(
      RpcWsClient.connect(`ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws`),
    ).rejects.toThrow('HTTP 401');

    // Authenticated control-token upgrade WITHOUT webUserId and WITHOUT localOwnerMode
    // must NOT fall back silently to user-local/org-personal owner.
    const client = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws`,
      { Authorization: `Bearer ${host.controlToken}` },
    );
    await expect(client.rpc('conversation.list')).rejects.toMatchObject({ code: 'forbidden' });
    client.close();

    // /api/web/conversations/ws must close unauthorized (4001) when localOwnerMode is false and webUserId is absent.
    const rtWs = new WebSocket(
      `ws://127.0.0.1:${host.port}/api/web/conversations/ws`,
      { headers: { Authorization: `Bearer ${host.controlToken}` } },
    );
    cleanupCallbacks.push(() => {
      if (rtWs.readyState === rtWs.OPEN || rtWs.readyState === rtWs.CONNECTING) {
        rtWs.terminate();
      }
    });
    const closeCode = await new Promise<number>((resolve, reject) => {
      rtWs.once('close', (code) => resolve(code));
      rtWs.once('error', reject);
      rtWs.once('unexpected-response', (_req, res) => {
        resolve(res.statusCode ?? 401);
      });
    });
    expect(closeCode).toBe(4001);
  });

  it('enforces direct-loopback boundary on localOwnerMode and resolves genuine tenant membership and roles for JWT users', async () => {
    const dir = createTempDir();
    const tenantFile = path.join(dir, 'tenants.json');
    const tenants = new TenantRegistryService({ filePath: tenantFile });
    tenants.upsert({
      tenantId: 'org-acme',
      tenantType: 'workspace',
      boundary: 'shared',
      isolationMode: 'shared',
      onboardingStatus: 'completed',
      platform: 'web',
      policyProfile: 'standard',
      publicServerMode: false,
      scopeId: 'org-acme',
      sessionId: null,
      guildId: null,
      channelId: null,
      threadId: null,
      sourceUserId: 'bob',
      runtimeUserId: 'bob',
      ownerUserIds: ['alice'],
      allowedGuildIds: [],
      allowedChannelIds: [],
    });

    const host = await startWebAppHost({
      dir,
      webUserId: null,
      localOwnerMode: true,
      tenantFile,
    });

    // Proxied request (x-forwarded-for present) MUST NOT receive local-owner fallback even when localOwnerMode=true.
    const proxiedClient = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      {
        Authorization: `Bearer ${host.controlToken}`,
        'x-forwarded-for': '203.0.113.50',
      },
    );
    await expect(proxiedClient.rpc('conversation.list')).rejects.toMatchObject({ code: 'forbidden' });
    proxiedClient.close();

    // Direct loopback with valid control token and localOwnerMode=true succeeds under narrowed local-owner boundary.
    const localClient = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${host.controlToken}` },
    );
    const localList = await localClient.rpc<{ conversations: unknown[] }>('conversation.list');
    expect(Array.isArray(localList.conversations)).toBe(true);
    localClient.close();

    // Authenticated JWTs resolve genuine org membership and roles from TenantRegistryService.
    const aliceToken = signHs256Jwt({ sub: 'alice', orgId: 'org-acme' });
    const bobToken = signHs256Jwt({ sub: 'bob', orgId: 'org-acme' });
    const malloryToken = signHs256Jwt({ sub: 'mallory', orgId: 'org-acme' });

    const aliceClient = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${aliceToken}` },
    );
    const bobClient = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${bobToken}` },
    );
    const malloryClient = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${malloryToken}` },
    );

    // Non-member Mallory is rejected from org-acme.
    await expect(malloryClient.rpc('conversation.list')).rejects.toMatchObject({ code: 'forbidden' });

    // Alice (owner) creates private and public channels.
    const { conversation: priv } = await aliceClient.rpc<{ conversation: { id: ConversationId } }>(
      'conversation.create',
      { name: 'exec-private', visibility: 'private' },
    );
    const { conversation: pub } = await aliceClient.rpc<{ conversation: { id: ConversationId } }>(
      'conversation.create',
      { name: 'engineering', visibility: 'public' },
    );

    // Bob is resolved as 'member' (NOT 'owner'), so Bob cannot read private channel or add members.
    await expect(
      bobClient.rpc('conversation.get', { conversationId: priv.id }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      bobClient.rpc('conversation.members.add', {
        conversationId: pub.id,
        memberType: 'person',
        memberId: 'charlie',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });

    // Bob can join and read the public channel in org-acme.
    await bobClient.rpc('conversation.join', { conversationId: pub.id });
    const bobConvs = await bobClient.rpc<{ conversations: Array<{ id: string }> }>('conversation.list');
    expect(bobConvs.conversations.map((c) => c.id)).toEqual([pub.id]);

    aliceClient.close();
    bobClient.close();
    malloryClient.close();
  });

  it('shares ONE lifecycle-owned conversation/realtime/SQLite graph across upgrades, reconnects, and cleanly closes all servers + store on stop()', async () => {
    const dir = createTempDir();
    const tenantFile = path.join(dir, 'tenants.json');
    new TenantRegistryService({ filePath: tenantFile }).upsert({
      tenantId: 'org-shared',
      tenantType: 'workspace',
      boundary: 'shared',
      isolationMode: 'shared',
      onboardingStatus: 'completed',
      platform: 'web',
      policyProfile: 'standard',
      publicServerMode: false,
      scopeId: 'org-shared',
      sessionId: null,
      guildId: null,
      channelId: null,
      threadId: null,
      sourceUserId: 'bob',
      runtimeUserId: 'bob',
      ownerUserIds: ['alice'],
      allowedGuildIds: [],
      allowedChannelIds: [],
    });

    const host = await startWebAppHost({
      dir,
      webUserId: null,
      tenantFile,
    });
    const comp = getCompositionFromWebApp(host.webApp);
    const depsSnapshot = comp.routeDepsFactory.buildGatewayControlSocketDeps();
    const storeCloseSpy = jest.spyOn(depsSnapshot.conversationService!.store, 'close');

    const aliceToken = signHs256Jwt({ sub: 'alice', orgId: 'org-shared' });
    const bobToken = signHs256Jwt({ sub: 'bob', orgId: 'org-shared' });

    // Upgrade 1: Alice RPC socket creates channel.
    const aliceRpc1 = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws`,
      { Authorization: `Bearer ${aliceToken}` },
    );
    const { conversation } = await aliceRpc1.rpc<{ conversation: { id: ConversationId } }>(
      'conversation.create',
      { name: 'shared-room', visibility: 'public' },
    );

    // Upgrade 2: Bob joins via RPC and connects to /api/web/conversations/ws realtime.
    const bobRpc = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${bobToken}` },
    );
    await bobRpc.rpc('conversation.join', { conversationId: conversation.id });

    const bobRealtime = await connectRealtimeSocket(
      `ws://127.0.0.1:${host.port}/api/web/conversations/ws?deviceId=dev-bob-1`,
      { Authorization: `Bearer ${bobToken}` },
    );
    await bobRealtime.waitFor((f) => f.type === 'ready');
    bobRealtime.ws.send(JSON.stringify({ type: 'subscribe', conversationId: conversation.id }));
    await bobRealtime.waitFor((f) => f.type === 'subscribed');

    // Upgrade 3 (reconnect): Alice posts root + thread reply + pin on a second RPC connection.
    const aliceRpc2 = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${aliceToken}` },
    );
    const rootMsgId = 'msg-root-1' as MessageId;
    await aliceRpc2.rpc('thread.reply', {
      conversationId: conversation.id,
      messageId: rootMsgId,
      body: 'Root message from upgraded RPC #2',
    });
    await aliceRpc2.rpc('pin.add', {
      conversationId: conversation.id,
      messageId: rootMsgId,
    });

    const msgFrame = await bobRealtime.waitFor(
      (f) => f.type === 'event' && (f.event as { type?: string }).type === 'message.created',
    );
    const pinFrame = await bobRealtime.waitFor(
      (f) => f.type === 'event' && (f.event as { type?: string }).type === 'pin.added',
    );
    expect((msgFrame.event as { seq: number }).seq).toBeGreaterThanOrEqual(1);
    expect((pinFrame.event as { type: string }).type).toBe('pin.added');

    // Simulate realtime disconnect + reconnect with resume cursor on same device.
    bobRealtime.ws.close();
    const bobRealtime2 = await connectRealtimeSocket(
      `ws://127.0.0.1:${host.port}/api/web/conversations/ws?deviceId=dev-bob-1`,
      { Authorization: `Bearer ${bobToken}` },
    );
    await bobRealtime2.waitFor((f) => f.type === 'ready');
    bobRealtime2.ws.send(JSON.stringify({ type: 'resume', sinceSeq: 0 }));
    const resumed = await bobRealtime2.waitFor((f) => f.type === 'resume');
    const resumedEvents = resumed.events as Array<{ type: string }>;
    expect(resumedEvents.some((e) => e.type === 'message.created')).toBe(true);
    expect(resumedEvents.some((e) => e.type === 'pin.added')).toBe(true);

    // Shutdown cleanly closes both wss, conversationWss, and shared SQLite store.
    await host.stop();
    expect(storeCloseSpy).toHaveBeenCalledTimes(1);

    // Reopening SQLite store after shutdown works cleanly without lock or corruption.
    const reopened = new SqliteGatewayConversationStore(host.dbPath);
    expect(reopened.getChannel('org-shared' as OrgId, conversation.id)?.name).toBe('shared-room');
    reopened.close();
  });

  it('executes approved actions through canonical backend owners (never synthetic prompts) across success, rejection, same-process retry, post-restart retry, and unknown outcome', async () => {
    const dir = createTempDir();
    const dbPath = path.join(dir, 'approval-lifecycle.sqlite');
    const tenantFile = path.join(dir, 'tenants.json');
    new TenantRegistryService({ filePath: tenantFile }).upsert({
      tenantId: 'org-prod',
      tenantType: 'workspace',
      boundary: 'shared',
      isolationMode: 'shared',
      onboardingStatus: 'completed',
      platform: 'web',
      policyProfile: 'standard',
      publicServerMode: false,
      scopeId: 'org-prod',
      sessionId: null,
      guildId: null,
      channelId: null,
      threadId: null,
      sourceUserId: 'alice',
      runtimeUserId: 'alice',
      ownerUserIds: ['alice'],
      allowedGuildIds: [],
      allowedChannelIds: [],
    });

    const host1 = await startWebAppHost({
      dir,
      dbPath,
      webUserId: null,
      tenantFile,
    });
    const comp1 = getCompositionFromWebApp(host1.webApp);
    const gatewayControl1 = comp1.runtimeRoutes.getGatewayControl();
    const chatSendSpy = jest.spyOn(comp1.runtimeRoutes, 'executeCanonicalChatSend');
    const enableCapSpy = jest.spyOn(gatewayControl1, 'enableGatewayCapability');
    const applySelfmodSpy = jest.spyOn(gatewayControl1, 'applyGatewaySelfmod');
    const setModeSpy = jest.spyOn(comp1.runtimeRoutes, 'setProductMode');

    const aliceToken = signHs256Jwt({ sub: 'alice', orgId: 'org-prod' });
    const aliceCtx = {
      userId: 'alice' as UserId,
      orgId: 'org-prod' as OrgId,
      orgRole: 'owner' as const,
      roles: [],
    };

    const rpc1 = await RpcWsClient.connect(
      `ws://127.0.0.1:${host1.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${aliceToken}` },
    );
    const rt1 = await connectRealtimeSocket(
      `ws://127.0.0.1:${host1.port}/api/web/conversations/ws?deviceId=dev-alice`,
      { Authorization: `Bearer ${aliceToken}` },
    );
    await rt1.waitFor((f) => f.type === 'ready');

    const { conversation } = await rpc1.rpc<{ conversation: { id: ConversationId } }>(
      'conversation.create',
      { name: 'approvals-prod', visibility: 'public' },
    );
    rt1.ws.send(JSON.stringify({ type: 'subscribe', conversationId: conversation.id }));
    await rt1.waitFor((f) => f.type === 'subscribed');

    const deps1 = comp1.routeDepsFactory.buildGatewayControlSocketDeps();
    const approvalSvc1 = deps1.conversationApprovalService!;

    // 1. Success path: capability.enable dispatches to canonical gatewayControl, NOT synthetic chat.send.
    enableCapSpy.mockResolvedValueOnce({ ok: true, status: 'applied', capability: { id: 'browser-control' } });
    const aprSuccess = approvalSvc1.requestApproval(aliceCtx, {
      conversationId: conversation.id,
      messageId: 'm-cap-1' as MessageId,
      action: 'capability.enable',
      actionPayload: { capabilityId: 'browser-control', scope: 'session' },
      requestedBy: 'agent-ops',
      requestedTo: aliceCtx.userId,
    });
    const { approval: decidedSuccess } = await rpc1.rpc<{ approval: ConversationApprovalRecord }>(
      'conversation.approval.decide',
      { approvalId: aprSuccess.id, decision: 'approve' },
    );
    expect(decidedSuccess.status).toBe('approved');
    expect(decidedSuccess.executionStatus).toBe('succeeded');
    expect(decidedSuccess.executedAt).not.toBeNull();
    expect(enableCapSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilityId: 'browser-control',
        requestedBy: 'alice',
        sourceSurface: 'gateway-approval',
      }),
      expect.anything(),
    );
    expect(chatSendSpy).not.toHaveBeenCalled();

    // 2. Executor rejection -> executionStatus='failed' + same-process retry succeeds.
    applySelfmodSpy
      .mockResolvedValueOnce({ ok: false, status: 'blocked', error: 'Preview checksum mismatch' })
      .mockResolvedValueOnce({ ok: true, status: 'applied' });

    const aprSelfmod = approvalSvc1.requestApproval(aliceCtx, {
      conversationId: conversation.id,
      messageId: 'm-selfmod-1' as MessageId,
      action: 'selfmod.apply',
      actionPayload: { previewId: 'prev-123' },
      requestedBy: 'agent-ops',
      requestedTo: aliceCtx.userId,
    });
    await expect(
      rpc1.rpc('conversation.approval.decide', { approvalId: aprSelfmod.id, decision: 'approve' }),
    ).rejects.toThrow('Preview checksum mismatch');

    const failedEvent = await rt1.waitFor(
      (f) =>
        f.type === 'event'
        && (f.event as { type?: string; payload?: { approvalId?: string; executionStatus?: string } }).type === 'approval.decided'
        && (f.event as { payload?: { approvalId?: string } }).payload?.approvalId === aprSelfmod.id
        && (f.event as { payload?: { executionStatus?: string } }).payload?.executionStatus === 'failed',
    );
    expect((failedEvent.event as { payload: { executedAt: unknown } }).payload.executedAt).toBeNull();

    const { approvals: listAfterFail } = await rpc1.rpc<{ approvals: ConversationApprovalRecord[] }>(
      'conversation.approval.list',
      { conversationId: conversation.id },
    );
    const failedRec = listAfterFail.find((a) => a.id === aprSelfmod.id)!;
    expect(failedRec.status).toBe('approved');
    expect(failedRec.executionStatus).toBe('failed');
    expect(failedRec.executedAt).toBeNull();

    // Same-process retry succeeds.
    const { approval: retriedSameProcess } = await rpc1.rpc<{ approval: ConversationApprovalRecord }>(
      'conversation.approval.decide',
      { approvalId: aprSelfmod.id, decision: 'approve' },
    );
    expect(retriedSameProcess.executionStatus).toBe('succeeded');
    expect(retriedSameProcess.executedAt).not.toBeNull();
    expect(applySelfmodSpy).toHaveBeenCalledTimes(2);

    // 3. Ambiguous unknown outcome -> blocks blind retry, succeeds with canonical idempotencyKey.
    setModeSpy
      .mockRejectedValueOnce(new ApprovalAmbiguousOutcomeError('Socket reset after mode commit'))
      .mockResolvedValueOnce({ ok: true, productMode: { id: 'operator' } });

    const aprUnknown = approvalSvc1.requestApproval(aliceCtx, {
      conversationId: conversation.id,
      messageId: 'm-mode-1' as MessageId,
      action: 'runtime.mode.set',
      actionPayload: { mode: 'operator' },
      requestedBy: 'agent-ops',
      requestedTo: aliceCtx.userId,
    });
    await expect(
      rpc1.rpc('conversation.approval.decide', { approvalId: aprUnknown.id, decision: 'approve' }),
    ).rejects.toThrow('Socket reset after mode commit');

    const { approvals: listAfterUnknown } = await rpc1.rpc<{ approvals: ConversationApprovalRecord[] }>(
      'conversation.approval.list',
      { conversationId: conversation.id },
    );
    const unknownRec = listAfterUnknown.find((a) => a.id === aprUnknown.id)!;
    expect(unknownRec.status).toBe('approved');
    expect(unknownRec.executionStatus).toBe('unknown');
    expect(unknownRec.executedAt).toBeNull();

    await expect(
      rpc1.rpc('conversation.approval.decide', { approvalId: aprUnknown.id, decision: 'approve' }),
    ).rejects.toMatchObject({ code: 'pending' });
    expect(setModeSpy).toHaveBeenCalledTimes(1);

    const { approval: retriedUnknown } = await rpc1.rpc<{ approval: ConversationApprovalRecord }>(
      'conversation.approval.decide',
      {
        approvalId: aprUnknown.id,
        decision: 'approve',
        idempotencyKey: buildApprovalIdempotencyKey(unknownRec),
      },
    );
    expect(retriedUnknown.executionStatus).toBe('succeeded');
    expect(setModeSpy).toHaveBeenCalledTimes(2);

    // 4. Unsupported action fails closed without ever synthesizing [approved:...] chat input.
    const aprUnsupported = approvalSvc1.requestApproval(aliceCtx, {
      conversationId: conversation.id,
      messageId: 'm-unsup-1' as MessageId,
      action: 'shell.exec',
      actionPayload: { command: 'rm -rf /tmp/demo' },
      requestedBy: 'agent-ops',
      requestedTo: aliceCtx.userId,
    });
    await expect(
      rpc1.rpc('conversation.approval.decide', { approvalId: aprUnsupported.id, decision: 'approve' }),
    ).rejects.toThrow('no registered canonical backend owner');
    expect(chatSendSpy).not.toHaveBeenCalled();

    // 5. Post-restart retry: fail pre-execution cleanly on host1, stop host1, boot host2 on same SQLite DB, retry succeeds.
    enableCapSpy.mockRejectedValueOnce(new ApprovalPreExecutionError('Capability sidecar offline'));
    const aprRestart = approvalSvc1.requestApproval(aliceCtx, {
      conversationId: conversation.id,
      messageId: 'm-restart-1' as MessageId,
      action: 'capability.enable',
      actionPayload: { capabilityId: 'watch-mode', scope: 'session' },
      requestedBy: 'agent-ops',
      requestedTo: aliceCtx.userId,
    });
    await expect(
      rpc1.rpc('conversation.approval.decide', { approvalId: aprRestart.id, decision: 'approve' }),
    ).rejects.toThrow('Capability sidecar offline');

    const { approvals: listAfterRestartFail } = await rpc1.rpc<{ approvals: ConversationApprovalRecord[] }>(
      'conversation.approval.list',
      { conversationId: conversation.id },
    );
    const restartFailedRec = listAfterRestartFail.find((a) => a.id === aprRestart.id)!;
    expect(restartFailedRec.status).toBe('approved');
    expect(restartFailedRec.executionStatus).toBe('failed');
    expect(restartFailedRec.executedAt).toBeNull();

    rpc1.close();
    rt1.ws.terminate();
    await host1.stop();

    const host2 = await startWebAppHost({
      dir,
      dbPath,
      webUserId: null,
      tenantFile,
    });
    const comp2 = getCompositionFromWebApp(host2.webApp);
    const enableCapSpy2 = jest
      .spyOn(comp2.runtimeRoutes.getGatewayControl(), 'enableGatewayCapability')
      .mockResolvedValueOnce({ ok: true, status: 'applied', capability: { id: 'watch-mode' } });

    const rpc2 = await RpcWsClient.connect(
      `ws://127.0.0.1:${host2.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${aliceToken}` },
    );
    const { approval: afterRestartRetry } = await rpc2.rpc<{ approval: ConversationApprovalRecord }>(
      'conversation.approval.decide',
      { approvalId: aprRestart.id, decision: 'approve' },
    );
    expect(afterRestartRetry.status).toBe('approved');
    expect(afterRestartRetry.executionStatus).toBe('succeeded');
    expect(afterRestartRetry.executedAt).not.toBeNull();
    expect(enableCapSpy2).toHaveBeenCalledTimes(1);
    rpc2.close();
  }, 900_000);

  it('delegates codex.* RPC methods via deps.codexControl and returns typed errors when declined', async () => {
    const responses: Array<{ id: string | null; result: unknown }> = [];
    const errors: Array<{ id: string | null; code: string; message: string }> = [];

    const codexControl: GatewayCodexControlHandlerLike = {
      handle: async (method, params) => {
        if (method === 'codex.list') {
          return { ok: true, result: { codices: [{ id: 'cx-1', title: 'Architecture' }] } };
        }
        return { ok: false, code: 'codex_not_found', message: `Unknown codex op ${method}:${String(params.id ?? '')}` };
      },
    };

    const deps = {
      getUserId: () => 'alice',
      codexControl,
      processChatSend: async () => ({ ok: true }),
    } as unknown as GatewayControlSocketDeps;

    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({ id: 'cx-req-1', method: 'codex.list', params: {} }),
      state: { sessionId: 's1', heartbeat: null, unsubscribe: null, controlPlane: null },
      deps,
      activateSession: async () => {},
      sendResponse: (id, result) => responses.push({ id, result }),
      sendError: (id, code, message) => errors.push({ id, code, message }),
      sendEvent: () => {},
    });

    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({ id: 'cx-req-2', method: 'codex.get', params: { id: 'missing' } }),
      state: { sessionId: 's1', heartbeat: null, unsubscribe: null, controlPlane: null },
      deps,
      activateSession: async () => {},
      sendResponse: (id, result) => responses.push({ id, result }),
      sendError: (id, code, message) => errors.push({ id, code, message }),
      sendEvent: () => {},
    });

    expect(responses).toEqual([
      { id: 'cx-req-1', result: { codices: [{ id: 'cx-1', title: 'Architecture' }] } },
    ]);
    expect(errors).toEqual([
      { id: 'cx-req-2', code: 'codex_not_found', message: 'Unknown codex op codex.get:missing' },
    ]);
  });

  it('consumes chunked uploaded attachments inside recipient conversation.send and rejects fabricated uploadReceipts', async () => {
    const dir = createTempDir();
    const isolatedHome = path.join(dir, '.zavorth-home');
    fs.mkdirSync(isolatedHome, { recursive: true });
    process.env.ZAVORTH_HOME = isolatedHome;
    zavorthConfig.zavorthHome = isolatedHome;

    // Spin up a loopback OpenAI-compatible HTTP LLM so attachment processing never hangs on external provider quota.
    const llmServer = http.createServer(async (req, res) => {
      if (req.url === '/v1/models') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: 'attach-loopback-model' }] }));
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        messages?: Array<{ role: string; content: string }>;
        model?: string;
        stream?: boolean;
      };
      const allContent = (body.messages ?? []).map((m) => String(m.content || '')).join('\n');
      const replyContent = allContent.includes('ZAVORTH_ATTACHMENT_SECRET_MARKER_42')
        ? 'Analyzed audit-notes.txt: found marker ZAVORTH_ATTACHMENT_SECRET_MARKER_42 and quarterly system audit findings.'
        : `Echoing message: ${allContent.slice(0, 120)}`;
      if (body.stream === true) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        const id = 'chatcmpl-attach-loopback';
        const model = body.model ?? 'attach-loopback-model';
        res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: { role: 'assistant', content: replyContent }, finish_reason: null }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
        res.end('data: [DONE]\n\n');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'chatcmpl-attach-loopback',
          object: 'chat.completion',
          model: body.model ?? 'attach-loopback-model',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: replyContent },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 24, completion_tokens: 18, total_tokens: 42 },
        }),
      );
    });
    await new Promise<void>((resolve) => llmServer.listen(0, '127.0.0.1', resolve));
    cleanupCallbacks.push(() => new Promise<void>((resolve) => llmServer.close(() => resolve())));
    const llmAddr = llmServer.address() as { port: number };
    const origProvider = zavorthConfig.llmProvider;
    const providerId = `attach-loopback-${Date.now()}`;
    process.env.ZAVORTH_ATTACH_LOOPBACK_KEY = 'loopback-test-key';
    process.env.ALLOW_PRIVATE_EGRESS_TARGETS = 'true';
    const fetchSpy = jest.spyOn(sanitizedFetchMod, 'sanitizedProviderFetch').mockImplementation((u, i) => fetch(u, i));
    ProviderFactory.registerEphemeralCustomProvider({
      id: providerId,
      name: 'Attach Loopback Provider',
      baseUrl: `http://127.0.0.1:${llmAddr.port}/v1`,
      apiKeyEnv: 'ZAVORTH_ATTACH_LOOPBACK_KEY',
      defaultModel: 'attach-loopback-model',
      models: ['attach-loopback-model'],
    });
    zavorthConfig.llmProvider = providerId;
    process.env.ZAVORTH_LLM_PROVIDER = providerId;
    cleanupCallbacks.push(() => {
      fetchSpy.mockRestore();
      zavorthConfig.llmProvider = origProvider;
      delete process.env.ZAVORTH_LLM_PROVIDER;
      delete process.env.ZAVORTH_ATTACH_LOOPBACK_KEY;
      delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
      delete process.env.ZAVORTH_HOME;
    });

    const dbPath = path.join(dir, 'conversations.sqlite');
    const host = await startWebAppHost({
      dir,
      dbPath,
      webUserId: 'alice',
    });
    const aliceToken = signHs256Jwt({ sub: 'alice', userId: 'alice', orgId: 'org-personal', orgRole: 'owner', roles: ['owner'] });
    const client = await RpcWsClient.connect(
      `ws://127.0.0.1:${host.port}/api/domain/surface/web/gateway/ws?replay=none`,
      { Authorization: `Bearer ${aliceToken}` },
    );

    try {
      const attachmentText = 'ZAVORTH_ATTACHMENT_SECRET_MARKER_42\nQuarterly system audit findings.';
      const started = await client.rpc<{ uploadId: string }>('upload.start', {
        name: 'audit-notes.txt',
        mimeType: 'text/plain',
        totalBytes: Buffer.byteLength(attachmentText, 'utf8'),
      });
      await client.rpc('upload.chunk', {
        uploadId: started.uploadId,
        chunkBase64: Buffer.from(attachmentText, 'utf8').toString('base64'),
      });
      const completed = await client.rpc<{
        ok: boolean;
        uploadId: string;
        filePath: string;
        byteSize: number;
        sha256: string;
        mimeType: string;
      }>('upload.complete', { uploadId: started.uploadId });
      expect(completed.ok).toBe(true);

      const { conversation } = await client.rpc<{ conversation: { id: string } }>('conversation.create', {
        name: 'attachments-consumption',
        visibility: 'public',
      });

      const sendReceipt = await client.rpc<{
        conversationId: string;
        clientId: string;
        result: {
          sessionId: string;
          snapshot?: { messages?: Array<{ role: string; content: string }> };
        };
      }>('conversation.send', {
        conversationId: conversation.id,
        clientId: 'cid-attach-consumed-1',
        body: 'Please analyze the uploaded audit notes',
        providerName: providerId,
        modelName: 'attach-loopback-model',
        allowProviderFallback: false,
        attachments: [
          {
            name: 'audit-notes.txt',
            type: 'text/plain',
            mimeType: 'text/plain',
            size: completed.byteSize,
            uploadReceipt: {
              uploadId: completed.uploadId,
              filePath: completed.filePath,
              byteSize: completed.byteSize,
              sha256: completed.sha256,
              mimeType: completed.mimeType,
            },
          },
        ],
      });

      let messages = sendReceipt.result.snapshot?.messages ?? [];
      if (messages.length === 0) {
        const history = await client.rpc<{
          messages?: Array<{ role: string; content: string }>;
          session?: { transcript?: Array<{ role: string; content: string }> };
        }>('chat.history', {
          sessionId: sendReceipt.result.sessionId || conversation.id,
        });
        messages = history.session?.transcript ?? history.messages ?? [];
      }
      const assistantReply = messages.filter((m) => m.role === 'assistant').map((m) => m.content).join('\n');
      expect(assistantReply).toContain('audit-notes.txt');
      expect(assistantReply).toContain('ZAVORTH_ATTACHMENT_SECRET_MARKER_42');

      await expect(
        client.rpc('conversation.send', {
          conversationId: conversation.id,
          clientId: 'cid-attach-tampered-1',
          body: 'Tampered receipt',
          attachments: [
            {
              name: 'audit-notes.txt',
              mimeType: 'text/plain',
              size: completed.byteSize,
              uploadReceipt: {
                uploadId: 'upl_nonexistent',
                filePath: completed.filePath,
                byteSize: completed.byteSize,
                sha256: completed.sha256,
                mimeType: 'text/plain',
              },
            },
          ],
        }),
      ).rejects.toThrow('does not reference a completed upload');
    } finally {
      client.close();
      await host.stop();
    }
  }, 300_000);
});
