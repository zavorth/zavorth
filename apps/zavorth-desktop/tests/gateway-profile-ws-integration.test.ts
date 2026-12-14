// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { WebSocketServer } from 'ws';
import {
  IPC_CHANNELS,
  type GatewayEndpointProbeResult,
  type GatewaySwitchResult,
  type ProfileDescriptor,
  type ProfileSwitchResult,
} from '../src/core/contracts/IpcContracts';

type IpcHandler = (event: IpcMainInvokeEvent, payload?: unknown) => unknown | Promise<unknown>;

const testState = vi.hoisted(() => {
  const handlers = new Map<string, IpcHandler>();
  const events: Array<{ channel: string; payload: unknown }> = [];
  let tempDir = '';
  let registryFile = '';
  let initialUrl = 'ws://127.0.0.1:18789';

  return {
    handlers,
    events,
    getTempDir: () => tempDir,
    setTempDir: (dir: string) => {
      tempDir = dir;
      registryFile = path.join(dir, 'desktop-profiles.json');
    },
    getRegistryFile: () => registryFile,
    getInitialUrl: () => initialUrl,
    setInitialUrl: (url: string) => {
      initialUrl = url;
    },
  };
});

vi.mock('electron', () => ({
  BrowserWindow: class {},
  app: { getPath: () => '.' },
  session: { defaultSession: { webRequest: { onBeforeSendHeaders: vi.fn() } } },
  powerMonitor: { on: vi.fn(), removeListener: vi.fn() },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: () => Buffer.from(''),
    decryptString: () => '',
  },
  shell: { openExternal: vi.fn(async () => undefined) },
  ipcMain: {
    handle: (channel: string, handler: IpcHandler) => testState.handlers.set(channel, handler),
    removeHandler: (channel: string) => {
      testState.handlers.delete(channel);
    },
    on: vi.fn(),
    removeListener: vi.fn(),
  },
}));

vi.mock('../electron/bridge/gateway/ConnectionProfile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../electron/bridge/gateway/ConnectionProfile')>();
  return {
    ...actual,
    ZAVORTH_CONFIG_DIR: os.tmpdir(),
    resolveGatewayConnectionProfile: () => ({ url: testState.getInitialUrl() }),
  };
});

vi.mock('../electron/bridge/gateway/DesktopProfileRegistry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../electron/bridge/gateway/DesktopProfileRegistry')>();
  return {
    ...actual,
    loadDesktopProfileRegistry: (connection: { readonly url: string }) =>
      actual.loadDesktopProfileRegistry(connection, testState.getRegistryFile()),
    saveDesktopProfileRegistry: (registry: Parameters<typeof actual.saveDesktopProfileRegistry>[0]) =>
      actual.saveDesktopProfileRegistry(registry, testState.getRegistryFile()),
  };
});

interface MockGatewayServer {
  readonly wss: WebSocketServer;
  readonly url: string;
  readonly port: number;
  readonly receivedRpc: string[];
  close(): Promise<void>;
}

async function startGatewayServer(name: string, protocolVersion: string): Promise<MockGatewayServer> {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((resolve) => wss.once('listening', () => resolve()));
  const address = wss.address() as AddressInfo;
  const port = address.port;
  const receivedRpc: string[] = [];

  wss.on('connection', (socket) => {
    socket.send(
      JSON.stringify({
        type: 'ready',
        connectionId: `${name}-conn`,
        protocolVersion,
        capabilities: { protocolVersion },
      }),
    );

    socket.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as { id?: string | number; method?: string };
      if (msg.method) {
        receivedRpc.push(msg.method);
      }
      if (msg.id !== undefined) {
        if (msg.method === 'session.list') {
          socket.send(
            JSON.stringify({
              jsonrpc: '2.0',
              id: msg.id,
              result: {
                sessions: [
                  {
                    id: `${name}-session-1`,
                    title: `${name} session`,
                    kind: 'chat',
                    status: 'active',
                    createdAt: 1,
                    updatedAt: 1,
                  },
                ],
                total: 1,
              },
            }),
          );
          return;
        }
        socket.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { ok: true } }));
      }
    });
  });

  return {
    wss,
    url: `ws://127.0.0.1:${port}`,
    port,
    receivedRpc,
    close: async () => {
      for (const client of wss.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}

async function reserveClosedPort(): Promise<number> {
  const tempServer = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((resolve) => tempServer.once('listening', () => resolve()));
  const port = (tempServer.address() as AddressInfo).port;
  await new Promise<void>((resolve) => tempServer.close(() => resolve()));
  return port;
}

describe('R6 real WebSocket profile & endpoint switch integration', () => {
  let serverA: MockGatewayServer | null = null;
  let serverB: MockGatewayServer | null = null;
  let cleanupBridge: (() => void) | null = null;

  beforeEach(() => {
    vi.resetModules();
    testState.handlers.clear();
    testState.events.length = 0;
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-r6-ws-'));
    testState.setTempDir(tempDir);
  });

  afterEach(async () => {
    cleanupBridge?.();
    cleanupBridge = null;
    await serverA?.close();
    await serverB?.close();
    serverA = null;
    serverB = null;
    if (testState.getTempDir()) {
      fs.rmSync(testState.getTempDir(), { recursive: true, force: true });
    }
  });

  function createFakeWindow(): BrowserWindow {
    return {
      isDestroyed: () => false,
      webContents: {
        send: (channel: string, payload: unknown) => {
          testState.events.push({ channel, payload });
        },
      },
    } as unknown as BrowserWindow;
  }

  it('hydrates custom persistent registry, probes, switches between two live WS servers, and rolls back on failure', async () => {
    serverA = await startGatewayServer('alpha', 'proto-alpha');
    serverB = await startGatewayServer('beta', 'proto-beta');
    const deadPort = await reserveClosedPort();

    testState.setInitialUrl(serverA.url);
    fs.writeFileSync(
      testState.getRegistryFile(),
      JSON.stringify(
        {
          activeProfileId: 'alpha-node',
          profiles: [
            { id: 'alpha-node', label: 'Alpha Node', url: serverA.url, isDefault: true },
            { id: 'dead-node', label: 'Dead Node', url: `ws://127.0.0.1:${deadPort}` },
          ],
        },
        null,
        2,
      ),
      'utf-8',
    );

    const { initializeGatewayIpcBridge, getGatewayClient, getActiveGatewayConnection } = await import(
      '../electron/bridge/gateway/GatewayIpcBridge'
    );
    cleanupBridge = initializeGatewayIpcBridge(createFakeWindow());

    const initialClient = getGatewayClient();
    expect(initialClient).not.toBeNull();
    const readyA = await initialClient!.waitUntilReady();
    expect(readyA.protocolVersion).toBe('proto-alpha');

    const profileListHandler = testState.handlers.get(IPC_CHANNELS.PROFILE_LIST)!;
    const profiles = profileListHandler({} as IpcMainInvokeEvent) as readonly ProfileDescriptor[];
    expect(profiles.map((p) => p.id)).toEqual(['default', 'alpha-node', 'dead-node']);

    // Upsert a custom profile pointing to real Server B and persist to desktop-profiles.json
    const upsertHandler = testState.handlers.get(IPC_CHANNELS.PROFILE_UPSERT)!;
    const upsertRes = (await upsertHandler({} as IpcMainInvokeEvent, {
      id: 'beta-node',
      label: 'Beta Node',
      url: serverB.url,
      kind: 'remote',
    })) as { ok: boolean; profiles?: readonly ProfileDescriptor[] };
    expect(upsertRes.ok).toBe(true);

    // Probe live Server B and dead endpoint
    const probeHandler = testState.handlers.get(IPC_CHANNELS.GATEWAY_PROBE_ENDPOINT)!;
    const liveProbe = (await probeHandler({} as IpcMainInvokeEvent, { url: serverB.url })) as GatewayEndpointProbeResult;
    expect(liveProbe.ok).toBe(true);
    expect(typeof liveProbe.latencyMs).toBe('number');

    const deadProbe = (await probeHandler({} as IpcMainInvokeEvent, {
      url: `ws://127.0.0.1:${deadPort}`,
    })) as GatewayEndpointProbeResult;
    expect(deadProbe.ok).toBe(false);
    expect(deadProbe.errorCode).toBe('gateway.probe_failed');

    // Switch over real WebSocket to Beta Node
    const switchProfileHandler = testState.handlers.get(IPC_CHANNELS.PROFILE_SWITCH)!;
    const switched = (await switchProfileHandler({} as IpcMainInvokeEvent, {
      profileId: 'beta-node',
    })) as ProfileSwitchResult;
    expect(switched.ok).toBe(true);
    expect(switched.profileId).toBe('beta-node');
    expect(switched.status?.connected).toBe(true);
    expect(switched.status?.serverVersion).toBe('proto-beta');
    expect(getActiveGatewayConnection()?.url).toBe(serverB.url);

    // Verify RPC goes to Server B now
    const betaSessions = await getGatewayClient()!.listSessions({});
    expect(betaSessions.sessions[0]?.id).toBe('beta-session-1');
    expect(serverB.receivedRpc).toContain('session.list');

    // Verify persistence on disk reflects activeProfileId === 'beta-node'
    const diskAfterSwitch = JSON.parse(fs.readFileSync(testState.getRegistryFile(), 'utf-8')) as {
      activeProfileId: string;
    };
    expect(diskAfterSwitch.activeProfileId).toBe('beta-node');

    // Attempt switching to dead profile -> must fail cleanly, set rolledBack: true, keep Beta connected
    const failedSwitch = (await switchProfileHandler({} as IpcMainInvokeEvent, {
      profileId: 'dead-node',
    })) as ProfileSwitchResult;
    expect(failedSwitch.ok).toBe(false);
    expect(failedSwitch.rolledBack).toBe(true);
    expect(failedSwitch.profileId).toBe('beta-node');
    expect(failedSwitch.status?.connected).toBe(true);
    expect(getActiveGatewayConnection()?.url).toBe(serverB.url);

    // Gateway endpoint switch rollback test over dead port
    const switchEndpointHandler = testState.handlers.get(IPC_CHANNELS.GATEWAY_SWITCH_ENDPOINT)!;
    const failedEndpointSwitch = (await switchEndpointHandler({} as IpcMainInvokeEvent, {
      url: `ws://127.0.0.1:${deadPort}`,
      port: deadPort,
    })) as GatewaySwitchResult;
    expect(failedEndpointSwitch.ok).toBe(false);
    expect(failedEndpointSwitch.rolledBack).toBe(true);
    expect(failedEndpointSwitch.status.connected).toBe(true);
  });

  it('reports rolledBack false when switching fails without any active live connection', async () => {
    const deadPortA = await reserveClosedPort();
    const deadPortB = await reserveClosedPort();
    testState.setInitialUrl(`ws://127.0.0.1:${deadPortA}`);
    fs.writeFileSync(
      testState.getRegistryFile(),
      JSON.stringify({
        activeProfileId: 'offline-a',
        profiles: [
          { id: 'offline-a', label: 'Offline A', url: `ws://127.0.0.1:${deadPortA}`, isDefault: true },
          { id: 'offline-b', label: 'Offline B', url: `ws://127.0.0.1:${deadPortB}` },
        ],
      }),
      'utf-8',
    );

    const { initializeGatewayIpcBridge } = await import('../electron/bridge/gateway/GatewayIpcBridge');
    cleanupBridge = initializeGatewayIpcBridge(createFakeWindow());

    const switchProfileHandler = testState.handlers.get(IPC_CHANNELS.PROFILE_SWITCH)!;
    const result = (await switchProfileHandler({} as IpcMainInvokeEvent, {
      profileId: 'offline-b',
    })) as ProfileSwitchResult;
    expect(result.ok).toBe(false);
    expect(result.rolledBack).toBe(false);
    expect(result.profileId).toBe('offline-a');
    expect(result.status?.connected).toBe(false);
  });
});
