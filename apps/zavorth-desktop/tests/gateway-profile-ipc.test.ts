import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import type {
  ConnectionState,
  GatewayClient,
  GatewayReadyPayload,
} from '@zavorth/gateway-client-core';
import { IPC_CHANNELS, type ProfileSwitchResult } from '../src/core/contracts/IpcContracts';
import type { DesktopProfileRegistry } from '../electron/bridge/gateway/DesktopProfileRegistry';

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

type IpcHandler = (event: IpcMainInvokeEvent, payload?: unknown) => unknown | Promise<unknown>;

interface TransportDouble {
  readonly config: { readonly url: string };
  state: ConnectionState;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
}

const bridge = vi.hoisted(() => {
  const handlers = new Map<string, IpcHandler>();
  const listeners = new Map<string, (event: unknown, payload?: unknown) => void>();
  const readiness = new Map<string, Promise<GatewayReadyPayload>>();
  const connectErrors = new Map<string, Error>();
  const savedRegistries: DesktopProfileRegistry[] = [];
  let saveError: Error | null = null;

  class FakeTransport implements TransportDouble {
    readonly config: { readonly url: string };
    state: ConnectionState = 'disconnected';
    connectCalls = 0;
    disconnectCalls = 0;

    constructor(config: { readonly url: string }) {
      this.config = config;
    }

    async connect(): Promise<void> {
      this.connectCalls += 1;
      const error = connectErrors.get(this.config.url);
      if (error) throw error;
      this.state = 'connected';
    }

    async disconnect(): Promise<void> {
      this.disconnectCalls += 1;
      this.state = 'disconnected';
    }
  }

  const transports: FakeTransport[] = [];
  const clients = new Map<TransportDouble, GatewayClient>();

  return {
    handlers,
    listeners,
    readiness,
    connectErrors,
    savedRegistries,
    transports,
    clients,
    FakeTransport,
    getSaveError: () => saveError,
    setSaveError: (error: Error | null) => { saveError = error; },
  };
});

vi.mock('electron', () => ({
  BrowserWindow: class {},
  app: { getPath: () => '.' },
  session: { defaultSession: { webRequest: { onBeforeSendHeaders: () => undefined } } },
  powerMonitor: { on: () => undefined, removeListener: () => undefined },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: () => Buffer.from(''),
    decryptString: () => '',
  },
  shell: { openExternal: async () => undefined },
  ipcMain: {
    handle: (channel: string, handler: IpcHandler) => bridge.handlers.set(channel, handler),
    removeHandler: (channel: string) => { bridge.handlers.delete(channel); },
    on: (channel: string, listener: (event: unknown, payload?: unknown) => void) => {
      bridge.listeners.set(channel, listener);
    },
    removeListener: (channel: string) => { bridge.listeners.delete(channel); },
  },
}));

vi.mock('../electron/bridge/gateway/ConnectionProfile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../electron/bridge/gateway/ConnectionProfile')>();
  return {
    ...actual,
    resolveGatewayConnectionProfile: () => ({ url: 'ws://127.0.0.1:18789' }),
  };
});

vi.mock('../electron/bridge/gateway/DesktopProfileRegistry', () => ({
  loadDesktopProfileRegistry: () => structuredClone(currentRegistry),
  saveDesktopProfileRegistry: (registry: DesktopProfileRegistry) => {
    const error = bridge.getSaveError();
    if (error) throw error;
    bridge.savedRegistries.push(structuredClone(registry));
  },
}));

vi.mock('@zavorth/gateway-client-core', () => {
  class MockWsTransport extends bridge.FakeTransport {
    constructor(config: { readonly url: string }) {
      super(config);
      bridge.transports.push(this);
    }
  }
  function createClient(transport: TransportDouble): GatewayClient {
    const client = {
      get state() { return transport.state; },
      connect: () => transport.connect(),
      disconnect: () => transport.disconnect(),
      waitUntilReady: () => bridge.readiness.get(transport.config.url)
        ?? Promise.resolve(readyPayload(transport.config.url)),
      listSessions: () => Promise.resolve({ sessions: [] }),
    } as unknown as GatewayClient;
    bridge.clients.set(transport, client);
    return client;
  }
  return { WsTransport: MockWsTransport, createGatewayClient: createClient };
});

let currentRegistry: DesktopProfileRegistry;
let cleanup: (() => void) | null = null;

function readyPayload(url: string): GatewayReadyPayload {
  return {
    sessionId: `ready-${url}` as GatewayReadyPayload['sessionId'],
    profile: url,
    capabilities: {
      version: '1',
      protocolVersion: '3',
      features: [],
      maxMessageSize: 1024,
      supportedTransports: ['websocket'],
    },
    skin: {},
    changeEventCapability: true,
    replayEpoch: 1,
  };
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

async function invokeSwitch(profileId: string): Promise<ProfileSwitchResult> {
  const handler = bridge.handlers.get(IPC_CHANNELS.PROFILE_SWITCH);
  if (!handler) throw new Error('Profile switch handler was not registered');
  return await handler({} as IpcMainInvokeEvent, { profileId }) as ProfileSwitchResult;
}

beforeEach(async () => {
  currentRegistry = {
    activeProfileId: 'default',
    profiles: [
      { id: 'default', label: 'Default', isDefault: true, url: 'ws://127.0.0.1:18789' },
      { id: 'work', label: 'Work', url: 'ws://127.0.0.1:18790' },
      { id: 'personal', label: 'Personal', url: 'ws://127.0.0.1:18791' },
    ],
  };
  bridge.listeners.clear();
  bridge.readiness.clear();
  bridge.connectErrors.clear();
  bridge.savedRegistries.length = 0;
  bridge.transports.length = 0;
  bridge.clients.clear();
  bridge.setSaveError(null);
  const { initializeGatewayIpcBridge } = await import('../electron/bridge/gateway/GatewayIpcBridge');
  const mainWindow = {
    isDestroyed: () => false,
    webContents: { isDestroyed: () => false, send: () => {} },
  } as unknown as BrowserWindow;
  cleanup = initializeGatewayIpcBridge(mainWindow);
});

afterEach(() => {
  cleanup?.();
  cleanup = null;
  bridge.handlers.clear();
});

describe('Gateway IPC transactional profile switching', () => {
  it('activates and persists only after candidate readiness, then closes the previous transport', async () => {
    const { getActiveGatewayConnection, getGatewayClient } = await import(
      '../electron/bridge/gateway/GatewayIpcBridge'
    );
    const previous = bridge.transports[0];
    const result = await invokeSwitch('work');

    expect(result.ok).toBe(true);
    expect(result.profileId).toBe('work');
    expect(result.status?.connected).toBe(true);
    expect(getActiveGatewayConnection()?.id).toBe('work');
    expect(getGatewayClient()).toBe(bridge.clients.get(bridge.transports[1]!));
    expect(bridge.savedRegistries.at(-1)?.activeProfileId).toBe('work');
    expect(previous?.state).toBe('disconnected');
    expect(previous?.disconnectCalls).toBeGreaterThan(0);
  });

  it('keeps the previous connected profile when the candidate cannot connect', async () => {
    bridge.connectErrors.set('ws://127.0.0.1:18790', new Error('Connection refused'));
    const { getActiveGatewayConnection } = await import('../electron/bridge/gateway/GatewayIpcBridge');
    const previous = bridge.transports[0];
    const result = await invokeSwitch('work');

    expect(result.ok).toBe(false);
    expect(result.status?.connected).toBe(true);
    expect(result.status?.profileName).toBe('default');
    expect(getActiveGatewayConnection()?.id).toBe('default');
    expect(previous?.state).toBe('connected');
    expect(bridge.savedRegistries).toHaveLength(0);
  });

  it('does not replace the active transport when registry persistence fails', async () => {
    bridge.setSaveError(new Error('Disk unavailable'));
    const { getActiveGatewayConnection } = await import('../electron/bridge/gateway/GatewayIpcBridge');
    const previous = bridge.transports[0];
    const result = await invokeSwitch('work');

    expect(result.ok).toBe(false);
    expect(getActiveGatewayConnection()?.id).toBe('default');
    expect(previous?.state).toBe('connected');
    expect(bridge.transports[1]?.state).toBe('disconnected');
    expect(bridge.savedRegistries).toHaveLength(0);
  });

  it('prevents a stale readiness response from overwriting the newest profile intent', async () => {
    const workReady = deferred<GatewayReadyPayload>();
    bridge.readiness.set('ws://127.0.0.1:18790', workReady.promise);
    const { getActiveGatewayConnection } = await import('../electron/bridge/gateway/GatewayIpcBridge');

    const workSwitch = invokeSwitch('work');
    const personalResult = await invokeSwitch('personal');
    expect(personalResult.ok).toBe(true);
    workReady.resolve(readyPayload('ws://127.0.0.1:18790'));
    const workResult = await workSwitch;

    expect(workResult.ok).toBe(false);
    expect(personalResult.profileId).toBe('personal');
    expect(getActiveGatewayConnection()?.id).toBe('personal');
    expect(bridge.savedRegistries.map((registry) => registry.activeProfileId)).toEqual(['personal']);
    expect(bridge.transports.find((transport) => transport.config.url.endsWith('18790'))?.state).toBe('disconnected');
  });
});

describe('Gateway IPC send-based RPC bridge', () => {
  interface SentMessage {
    readonly channel: string;
    readonly message: unknown;
  }

  function createCallEvent(sent: SentMessage[]) {
    return {
      sender: {
        isDestroyed: () => false,
        send: (channel: string, message: unknown) => {
          sent.push({ channel, message });
        },
      },
    };
  }

  it('answers a renderer call on gateway:response with the correlated result', async () => {
    const listener = bridge.listeners.get('gateway:call');
    expect(typeof listener).toBe('function');
    const sent: SentMessage[] = [];

    listener!(createCallEvent(sent), { id: 'req-42', method: 'session.list', params: {} });

    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      channel: 'gateway:response',
      message: { id: 'req-42', result: { sessions: [] } },
    });
  });

  it('answers a failed renderer call with the gateway error code', async () => {
    const listener = bridge.listeners.get('gateway:call');
    expect(typeof listener).toBe('function');
    const sent: SentMessage[] = [];

    listener!(createCallEvent(sent), { id: 'req-43', method: 'method.does.not.exist', params: {} });

    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      channel: 'gateway:response',
      message: {
        id: 'req-43',
        error: {
          code: 'unsupported_method',
          message: 'Unsupported gateway method: method.does.not.exist',
        },
      },
    });
  });
});
