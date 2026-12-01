import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

type InvokeHandler = (event: unknown, ...args: unknown[]) => unknown;
type IpcRendererListener = (event: unknown, ...args: unknown[]) => void;

const registeredInvokeHandlers = new Map<string, InvokeHandler>();
const removedInvokeHandlers: string[] = [];
const rendererListeners = new Map<string, Set<IpcRendererListener>>();
const exposedGlobals = new Map<string, unknown>();

const mockDialog = {
  showOpenDialog: jest.fn(async () => ({ canceled: true, filePaths: [] as string[] })),
};
const mockShell = {
  openPath: jest.fn(async () => ''),
  showItemInFolder: jest.fn(),
  openExternal: jest.fn(async () => {}),
};
const mockApp = {
  getVersion: () => '2.0.0-test',
  isPackaged: false,
  whenReady: () => Promise.resolve(),
  on: jest.fn(),
  quit: jest.fn(),
};

const mockIpcMain = {
  handle: jest.fn((channel: string, handler: InvokeHandler) => {
    registeredInvokeHandlers.set(channel, handler);
  }),
  removeHandler: jest.fn((channel: string) => {
    registeredInvokeHandlers.delete(channel);
    removedInvokeHandlers.push(channel);
  }),
  on: jest.fn(),
  removeListener: jest.fn(),
};

const mockIpcRenderer = {
  invoke: jest.fn(async (channel: string, ...args: unknown[]) => ({ channel, args })),
  send: jest.fn(),
  on: jest.fn((channel: string, listener: IpcRendererListener) => {
    let set = rendererListeners.get(channel);
    if (!set) {
      set = new Set();
      rendererListeners.set(channel, set);
    }
    set.add(listener);
  }),
  removeListener: jest.fn((channel: string, listener: IpcRendererListener) => {
    rendererListeners.get(channel)?.delete(listener);
  }),
};

const mockContextBridge = {
  exposeInMainWorld: jest.fn((key: string, api: unknown) => {
    exposedGlobals.set(key, api);
  }),
};

jest.mock('electron', () => ({
  app: mockApp,
  BrowserWindow: jest.fn(),
  contextBridge: mockContextBridge,
  dialog: mockDialog,
  ipcMain: mockIpcMain,
  ipcRenderer: mockIpcRenderer,
  shell: mockShell,
}));

import {
  IPC_CHANNELS,
  type DevServerCandidate,
  type GatewayConnectionMetadata,
  type StudioRollbackResult,
  type TerminalStartResult,
  type WorkspaceGitOpResult,
  type WriteFileResult,
} from '../../../apps/zavorth-desktop/electron/bridge/IpcContracts';
import {
  registerSystemBridge,
  type NodePtyInstance,
  type NodePtyModule,
} from '../../../apps/zavorth-desktop/electron/bridge/SystemBridge';
import {
  getGatewayConnectionMetadata,
  initializeGatewayIpcBridge,
  isGatewayIpcBridgeInitialized,
} from '../../../apps/zavorth-desktop/electron/bridge/gateway/GatewayIpcBridge';
import {
  BridgeUnavailableError,
  desktopBridge,
} from '../../../apps/zavorth-desktop/src/core/bridge/DesktopBridge';
import { RendererIpcTransport } from '../../../apps/zavorth-desktop/src/core/gateway/RendererGatewayClient';

function createFakeWindow(): {
  readonly window: Electron.BrowserWindow;
  readonly sentMessages: Array<{ channel: string; payload: unknown }>;
  readonly destroyListeners: Array<() => void>;
} {
  const sentMessages: Array<{ channel: string; payload: unknown }> = [];
  const destroyListeners: Array<() => void> = [];
  const fakeWindow = {
    isDestroyed: () => false,
    setTitleBarOverlay: jest.fn(),
    webContents: {
      id: 42,
      isDestroyed: () => false,
      send: (channel: string, payload: unknown) => {
        sentMessages.push({ channel, payload });
      },
      once: (event: string, listener: () => void) => {
        if (event === 'destroyed') {
          destroyListeners.push(listener);
        }
      },
    },
  } as unknown as Electron.BrowserWindow;
  return { window: fakeWindow, sentMessages, destroyListeners };
}

function createFakeEvent(window: Electron.BrowserWindow): Electron.IpcMainInvokeEvent {
  return {
    sender: (window as unknown as { webContents: Electron.WebContents }).webContents,
  } as unknown as Electron.IpcMainInvokeEvent;
}

function runGitSync(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
}

describe('DesktopBridge & Electron IPC repair suite', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const tempDirs: string[] = [];

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  beforeEach(() => {
    registeredInvokeHandlers.clear();
    removedInvokeHandlers.length = 0;
    rendererListeners.clear();
    exposedGlobals.clear();
    jest.clearAllMocks();
    delete (globalThis as { window?: unknown }).window;
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
    delete process.env.ZAVORTH_DESKTOP_DEVICE_IDENTITY_FILE;
    delete process.env.ZAVORTH_GATEWAY_URL;
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('1. Preload <-> DesktopBridge <-> vite-env.d.ts contract alignment', () => {
    it('aligns vite-env.d.ts strictly onto preload ipcInvoke/ipcSend/ipcOn/ipcOff', () => {
      const viteEnv = fs.readFileSync(
        path.resolve('apps/zavorth-desktop/src/vite-env.d.ts'),
        'utf8',
      );
      expect(viteEnv).toContain('ipcInvoke:');
      expect(viteEnv).toContain('ipcSend:');
      expect(viteEnv).toContain('ipcOn:');
      expect(viteEnv).toContain('ipcOff:');
      expect(viteEnv).not.toContain('sendIpc');
      expect(viteEnv).not.toContain('onIpc');
    });

    it('exposes ipcInvoke/ipcSend/ipcOn/ipcOff from preload and properly removes listeners in ipcOff', async () => {
      await import('../../../apps/zavorth-desktop/electron/preload');
      const api = exposedGlobals.get('zavorthDesktop') as {
        ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
        ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
        ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
        ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
      };
      expect(api).toBeDefined();

      const received: unknown[] = [];
      const listener = (payload: unknown) => {
        received.push(payload);
      };

      const unsub = api.ipcOn('test:channel', listener);
      expect(rendererListeners.get('test:channel')?.size).toBe(1);

      for (const wrapped of rendererListeners.get('test:channel') ?? []) {
        wrapped({}, { ok: 1 });
      }
      expect(received).toEqual([{ ok: 1 }]);

      api.ipcOff('test:channel', listener);
      expect(rendererListeners.get('test:channel')?.size).toBe(0);
      unsub();

      await api.ipcInvoke('test:invoke', { a: 1 });
      expect(mockIpcRenderer.invoke).toHaveBeenCalledWith('test:invoke', { a: 1 });

      await api.ipcSend('test:send', { b: 2 });
      expect(mockIpcRenderer.send).toHaveBeenCalledWith('test:send', { b: 2 });
    });

    it('routes DesktopBridge calls through window.zavorthDesktop.ipcInvoke/ipcOn/ipcOff', async () => {
      const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
      const mockPreload = {
        platform: 'win32',
        version: '40.8.0',
        ipcInvoke: jest.fn(async (channel: string, payload?: unknown) => ({ channel, payload })),
        ipcSend: jest.fn(async () => {}),
        ipcOn: jest.fn((channel: string, listener: (...args: unknown[]) => void) => {
          let set = listeners.get(channel);
          if (!set) {
            set = new Set();
            listeners.set(channel, set);
          }
          set.add(listener);
          return () => {
            set?.delete(listener);
          };
        }),
        ipcOff: jest.fn((channel: string, listener: (...args: unknown[]) => void) => {
          listeners.get(channel)?.delete(listener);
        }),
      };

      (globalThis as unknown as { window: { zavorthDesktop: typeof mockPreload } }).window = {
        zavorthDesktop: mockPreload,
      };

      expect(desktopBridge.isElectron).toBe(true);
      expect(desktopBridge.platform).toBe('win32');

      const invokeResult = await desktopBridge.ipcInvoke('zavorth:test', { x: 42 });
      expect(invokeResult).toEqual({ channel: 'zavorth:test', payload: { x: 42 } });
      expect(mockPreload.ipcInvoke).toHaveBeenCalledWith('zavorth:test', { x: 42 });

      await desktopBridge.ipcSend('zavorth:notify', { ping: true });
      expect(mockPreload.ipcSend).toHaveBeenCalledWith('zavorth:notify', { ping: true });

      const seen: number[] = [];
      const handler = (val: number) => seen.push(val);
      desktopBridge.ipcOn<number>('zavorth:stream', handler);
      expect(listeners.get('zavorth:stream')?.size).toBe(1);

      for (const fn of listeners.get('zavorth:stream') ?? []) {
        fn(7);
      }
      expect(seen).toEqual([7]);

      desktopBridge.ipcOff('zavorth:stream', handler);
      expect(mockPreload.ipcOff).toHaveBeenCalledTimes(1);
      expect(listeners.get('zavorth:stream')?.size).toBe(0);
    });

    it('throws BridgeUnavailableError outside Electron on ipcInvoke, ipcSend, and all write/mutation ops', async () => {
      expect(desktopBridge.isElectron).toBe(false);

      await expect(desktopBridge.ipcInvoke('any:channel')).rejects.toThrow(BridgeUnavailableError);
      await expect(desktopBridge.ipcSend('any:channel')).rejects.toThrow(BridgeUnavailableError);
      await expect(desktopBridge.terminalStart()).rejects.toThrow(BridgeUnavailableError);
      await expect(
        desktopBridge.terminalWrite({ sessionId: 's1', data: 'ls\n' }),
      ).rejects.toThrow(BridgeUnavailableError);
      await expect(
        desktopBridge.terminalResize({ sessionId: 's1', cols: 80, rows: 24 }),
      ).rejects.toThrow(BridgeUnavailableError);
      await expect(desktopBridge.terminalClose({ sessionId: 's1' })).rejects.toThrow(
        BridgeUnavailableError,
      );
      await expect(
        desktopBridge.workspaceWriteFile({ filePath: 'a.txt', content: 'hi' }),
      ).rejects.toThrow(BridgeUnavailableError);
      await expect(
        desktopBridge.workspaceGitOp({ op: 'stage', filePath: 'a.txt' }),
      ).rejects.toThrow(BridgeUnavailableError);
      await expect(desktopBridge.studioRollback({ filePath: 'a.txt' })).rejects.toThrow(
        BridgeUnavailableError,
      );
      await expect(desktopBridge.sessionGatewayCreate({ title: 'Test' })).rejects.toThrow(
        BridgeUnavailableError,
      );
      const originalFetch = globalThis.fetch;
      (globalThis as { fetch?: typeof fetch }).fetch = undefined;
      try {
        await expect(
          desktopBridge.cronCreateJob({ prompt: 'ping', schedule: '*/5 * * * *' }),
        ).rejects.toThrow(BridgeUnavailableError);
        await expect(desktopBridge.cronDeleteJob('job-1')).rejects.toThrow(BridgeUnavailableError);
      } finally {
        (globalThis as { fetch?: typeof fetch }).fetch = originalFetch;
      }
    });
  });

  describe('2. RendererIpcTransport.disconnect() listener cleanup', () => {
    it('stores and invokes every unsubscribe closure returned by api.ipcOn on disconnect', async () => {
      const unsubscribeMocks: jest.Mock[] = [];
      const activeChannels = new Set<string>();
      const api = {
        platform: 'win32',
        version: '40.8.0',
        ipcInvoke: jest.fn(async () => undefined),
        ipcSend: jest.fn(async () => {}),
        ipcOn: jest.fn((channel: string) => {
          activeChannels.add(channel);
          const unsub = jest.fn(() => {
            activeChannels.delete(channel);
          });
          unsubscribeMocks.push(unsub);
          return unsub;
        }),
        ipcOff: jest.fn(),
      };
      (globalThis as unknown as { window: { zavorthDesktop: typeof api } }).window = {
        zavorthDesktop: api,
      };

      const transport = new RendererIpcTransport({ clientId: 'renderer-test' });
      await transport.connect();

      expect(api.ipcOn).toHaveBeenCalledTimes(4);
      expect(activeChannels.size).toBe(4);
      expect(transport.state).toBe('connected');

      await transport.disconnect();

      expect(transport.state).toBe('disconnected');
      expect(activeChannels.size).toBe(0);
      for (const unsub of unsubscribeMocks) {
        expect(unsub).toHaveBeenCalledTimes(1);
      }
      expect(api.ipcOff).not.toHaveBeenCalled();
    });

    it('unsubscribes ipcOn closures if gateway:connect fails', async () => {
      const activeChannels = new Set<string>();
      const api = {
        platform: 'win32',
        version: '40.8.0',
        ipcInvoke: jest.fn(async () => {
          throw new Error('connect refused');
        }),
        ipcSend: jest.fn(async () => {}),
        ipcOn: jest.fn((channel: string) => {
          activeChannels.add(channel);
          return () => {
            activeChannels.delete(channel);
          };
        }),
        ipcOff: jest.fn(),
      };
      (globalThis as unknown as { window: { zavorthDesktop: typeof api } }).window = {
        zavorthDesktop: api,
      };

      const transport = new RendererIpcTransport({ clientId: 'renderer-fail-test' });
      await expect(transport.connect()).rejects.toThrow('connect refused');
      expect(transport.state).toBe('failed');
      expect(activeChannels.size).toBe(0);
    });
  });

  describe('3. SystemBridge <-> GatewayIpcBridge lifecycle, cleanup parity, and DeviceIdentity', () => {
    it('does not initialize GatewayIpcBridge inside registerSystemBridge and cleans up all handlers including SESSION_GATEWAY_*', () => {
      const root = makeTempDir('sysbridge-cleanup-');
      const { window } = createFakeWindow();
      const cleanup = registerSystemBridge(window, root);

      expect(getGatewayConnectionMetadata()).toBeNull();
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.SESSION_GATEWAY_LIST)).toBe(true);
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.SESSION_GATEWAY_CREATE)).toBe(true);
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.WORKSPACE_WRITE_FILE)).toBe(true);
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.DEVSERVER_LIST)).toBe(true);
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.WORKSPACE_GIT_OP)).toBe(true);
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.STUDIO_ROLLBACK)).toBe(true);
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.TERMINAL_START)).toBe(true);
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.TERMINAL_WRITE)).toBe(true);
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.TERMINAL_RESIZE)).toBe(true);
      expect(registeredInvokeHandlers.has(IPC_CHANNELS.TERMINAL_CLOSE)).toBe(true);

      const registeredCount = registeredInvokeHandlers.size;
      cleanup();

      expect(registeredInvokeHandlers.size).toBe(0);
      expect(removedInvokeHandlers.length).toBe(registeredCount);
      expect(removedInvokeHandlers).toContain(IPC_CHANNELS.SESSION_GATEWAY_LIST);
      expect(removedInvokeHandlers).toContain(IPC_CHANNELS.SESSION_GATEWAY_CREATE);
    });

    it('wires loadOrCreateDesktopDeviceIdentity into GatewayIpcBridge connection metadata safely without leaking private keys', async () => {
      const identityDir = makeTempDir('dev-id-');
      const identityFile = path.join(identityDir, 'device-identity.json');
      process.env.ZAVORTH_DESKTOP_DEVICE_IDENTITY_FILE = identityFile;
      process.env.ZAVORTH_GATEWAY_URL = 'ws://127.0.0.1:19999/';

      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const { window } = createFakeWindow();
      const cleanup = initializeGatewayIpcBridge(window);

      try {
        expect(isGatewayIpcBridgeInitialized()).toBe(true);
        const duplicateCleanup = initializeGatewayIpcBridge(window);
        duplicateCleanup();
        expect(isGatewayIpcBridgeInitialized()).toBe(true);

        const meta = getGatewayConnectionMetadata();
        expect(meta).not.toBeNull();
        expect(meta?.deviceId).toMatch(/^[a-f0-9]{64}$/);
        expect(meta?.clientId).toBe(`zavorth-desktop-${meta?.deviceId?.slice(0, 12)}`);
        expect(typeof meta?.publicKeyBase64Url).toBe('string');
        expect((meta as unknown as Record<string, unknown>).privateKeyPem).toBeUndefined();
        expect(fs.existsSync(identityFile)).toBe(true);

        const ipcMeta = (await registeredInvokeHandlers.get('gateway:get-connection-metadata')?.({})) as GatewayConnectionMetadata;
        expect(ipcMeta).toEqual(meta);
      } finally {
        cleanup();
        errSpy.mockRestore();
      }
      expect(isGatewayIpcBridgeInitialized()).toBe(false);
      expect(getGatewayConnectionMetadata()).toBeNull();
    });

    it('degrades gracefully when device identity file is corrupt', () => {
      const identityDir = makeTempDir('dev-id-corrupt-');
      const identityFile = path.join(identityDir, 'device-identity.json');
      fs.writeFileSync(identityFile, '{not-valid-json', 'utf8');
      process.env.ZAVORTH_DESKTOP_DEVICE_IDENTITY_FILE = identityFile;
      process.env.ZAVORTH_GATEWAY_URL = 'ws://127.0.0.1:19998/';

      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { window } = createFakeWindow();
      const cleanup = initializeGatewayIpcBridge(window);

      try {
        const meta = getGatewayConnectionMetadata();
        expect(meta).not.toBeNull();
        expect(meta?.deviceId).toBeNull();
        expect(meta?.publicKeyBase64Url).toBeNull();
        expect(meta?.clientId).toMatch(/^zavorth-main-/);
      } finally {
        cleanup();
        warnSpy.mockRestore();
        errSpy.mockRestore();
      }
    });
  });

  describe('4. Real PTY terminal, WORKSPACE_WRITE_FILE, DEVSERVER_LIST, WORKSPACE_GIT_OP, and studio:rollback', () => {
    it('throws an explicit error on TERMINAL_START when PTY is unavailable (no fake echo)', async () => {
      const root = makeTempDir('pty-missing-');
      const { window } = createFakeWindow();
      const cleanup = registerSystemBridge(window, root, { loadPty: () => null });

      try {
        const startHandler = registeredInvokeHandlers.get(IPC_CHANNELS.TERMINAL_START)!;
        await expect(startHandler(createFakeEvent(window), {})).rejects.toThrow(
          /Real PTY unavailable/i,
        );
      } finally {
        cleanup();
      }
    });

    it('drives real PTY lifecycle (start, write, resize, data/exit events, close, and teardown)', async () => {
      const root = makeTempDir('pty-live-');
      const { window, sentMessages } = createFakeWindow();
      let onDataCb: ((data: string) => void) | null = null;
      let onExitCb: ((event: { exitCode: number }) => void) | null = null;
      const dispatchFakeData = (chunk: string): void => {
        onDataCb?.(chunk);
      };
      const dispatchFakeExit = (code: number): void => {
        onExitCb?.({ exitCode: code });
      };

      const fakePtyInstance: NodePtyInstance = {
        pid: 12345,
        onData: jest.fn((cb: (data: string) => void) => {
          onDataCb = cb;
          return { dispose: jest.fn() };
        }),
        onExit: jest.fn((cb: (event: { exitCode: number }) => void) => {
          onExitCb = cb;
          return { dispose: jest.fn() };
        }),
        write: jest.fn(),
        resize: jest.fn(),
        kill: jest.fn(),
      };
      const fakePtyModule: NodePtyModule = {
        spawn: jest.fn(() => fakePtyInstance),
      };

      const cleanup = registerSystemBridge(window, root, { loadPty: () => fakePtyModule });

      try {
        const event = createFakeEvent(window);
        const startHandler = registeredInvokeHandlers.get(IPC_CHANNELS.TERMINAL_START)!;
        const writeHandler = registeredInvokeHandlers.get(IPC_CHANNELS.TERMINAL_WRITE)!;
        const resizeHandler = registeredInvokeHandlers.get(IPC_CHANNELS.TERMINAL_RESIZE)!;
        const closeHandler = registeredInvokeHandlers.get(IPC_CHANNELS.TERMINAL_CLOSE)!;

        const started = (await startHandler(event, {
          cwd: root,
          cols: 120,
          rows: 40,
        })) as TerminalStartResult;

        expect(started.sessionId).toBeTruthy();
        expect(started.cwd).toBe(root);

        dispatchFakeData('hello pty');
        expect(sentMessages).toContainEqual({
          channel: `zavorth:terminal:data:${started.sessionId}`,
          payload: 'hello pty',
        });

        await writeHandler(event, { sessionId: started.sessionId, data: 'pwd\n' });
        expect(fakePtyInstance.write).toHaveBeenCalledWith('pwd\n');

        await resizeHandler(event, { sessionId: started.sessionId, cols: 100, rows: 30 });
        expect(fakePtyInstance.resize).toHaveBeenCalledWith(100, 30);

        dispatchFakeExit(0);
        expect(sentMessages).toContainEqual({
          channel: `zavorth:terminal:exit:${started.sessionId}`,
          payload: 0,
        });

        const second = (await startHandler(event, { cwd: root })) as TerminalStartResult;
        await closeHandler(event, { sessionId: second.sessionId });
        expect(fakePtyInstance.kill).toHaveBeenCalledTimes(1);
        await expect(
          writeHandler(event, { sessionId: second.sessionId, data: 'after-close' }),
        ).rejects.toThrow(/Terminal session not found/);
      } finally {
        cleanup();
      }
    });

    it('strictly confines WORKSPACE_WRITE_FILE inside workspaceRoot', async () => {
      const parent = makeTempDir('write-confinement-');
      const root = path.join(parent, 'workspace');
      const sibling = path.join(parent, 'workspace-evil');
      fs.mkdirSync(root, { recursive: true });
      fs.mkdirSync(sibling, { recursive: true });

      const { window } = createFakeWindow();
      const cleanup = registerSystemBridge(window, root);

      try {
        const event = createFakeEvent(window);
        const writeHandler = registeredInvokeHandlers.get(IPC_CHANNELS.WORKSPACE_WRITE_FILE)!;

        const okResult = (await writeHandler(event, {
          filePath: 'nested/hello.txt',
          content: 'confined write',
        })) as WriteFileResult;
        expect(okResult.relativePath).toBe('nested/hello.txt');
        expect(fs.readFileSync(path.join(root, 'nested', 'hello.txt'), 'utf8')).toBe(
          'confined write',
        );

        await expect(
          writeHandler(event, { filePath: '../outside.txt', content: 'escape' }),
        ).rejects.toThrow(/escapes workspaceRoot/i);

        await expect(
          writeHandler(event, { filePath: path.join(sibling, 'evil.txt'), content: 'escape' }),
        ).rejects.toThrow(/escapes workspaceRoot/i);

        await expect(
          writeHandler(event, {
            filePath: 'ok.txt',
            rootPath: sibling,
            content: 'escape',
          }),
        ).rejects.toThrow(/escapes workspaceRoot/i);

        await expect(
          writeHandler(event, { filePath: '.env', content: 'SECRET=1' }),
        ).rejects.toThrow(/blocked/i);

        await expect(
          writeHandler(event, { filePath: '//?/C:/temp/x.txt', content: 'bad' }),
        ).rejects.toThrow(/device paths/i);
      } finally {
        cleanup();
      }
    });

    it('probes active local dev server ports in DEVSERVER_LIST', async () => {
      const root = makeTempDir('devserver-');
      const server = net.createServer();
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
      const address = server.address();
      const activePort = typeof address === 'object' && address ? address.port : 0;

      const closedServer = net.createServer();
      await new Promise<void>((resolve) => closedServer.listen(0, '127.0.0.1', () => resolve()));
      const closedAddress = closedServer.address();
      const closedPort =
        typeof closedAddress === 'object' && closedAddress ? closedAddress.port : 0;
      await new Promise<void>((resolve) => closedServer.close(() => resolve()));

      const { window } = createFakeWindow();
      const cleanup = registerSystemBridge(window, root);

      try {
        const handler = registeredInvokeHandlers.get(IPC_CHANNELS.DEVSERVER_LIST)!;
        const candidates = (await handler(createFakeEvent(window), {
          ports: [activePort, closedPort],
          timeoutMs: 300,
        })) as DevServerCandidate[];

        expect(candidates).toHaveLength(1);
        expect(candidates[0]).toMatchObject({
          port: activePort,
          url: `http://localhost:${activePort}`,
          status: 'active',
        });
      } finally {
        cleanup();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });

    it('executes real WORKSPACE_GIT_OP and studio:rollback with hooks disabled and no fake catch-return-true', async () => {
      const repoDir = makeTempDir('git-ops-');
      runGitSync(repoDir, ['init', '-b', 'main']);
      runGitSync(repoDir, ['config', 'core.autocrlf', 'false']);
      runGitSync(repoDir, ['config', 'user.name', 'Zavorth Test']);
      runGitSync(repoDir, ['config', 'user.email', 'test@zavorth.local']);

      // Install a failing pre-commit hook to verify hooks are disabled on WORKSPACE_GIT_OP
      const hookPath = path.join(repoDir, '.git', 'hooks', 'pre-commit');
      fs.mkdirSync(path.dirname(hookPath), { recursive: true });
      fs.writeFileSync(hookPath, '#!/bin/sh\nexit 1\n', { mode: 0o755 });

      const trackedFile = path.join(repoDir, 'app.ts');
      fs.writeFileSync(trackedFile, 'export const v = 1;\n', 'utf8');
      runGitSync(repoDir, ['add', 'app.ts']);
      runGitSync(repoDir, ['commit', '--no-verify', '-m', 'Initial commit']);

      const { window } = createFakeWindow();
      const cleanup = registerSystemBridge(window, repoDir);

      try {
        const event = createFakeEvent(window);
        const writeHandler = registeredInvokeHandlers.get(IPC_CHANNELS.WORKSPACE_WRITE_FILE)!;
        const gitOpHandler = registeredInvokeHandlers.get(IPC_CHANNELS.WORKSPACE_GIT_OP)!;
        const rollbackHandler = registeredInvokeHandlers.get(IPC_CHANNELS.STUDIO_ROLLBACK)!;

        // 1. Write, stage, unstage, stage again, and commit (with pre-commit hook bypassed via core.hooksPath)
        await writeHandler(event, { filePath: 'feature.ts', content: 'export const f = 1;\n' });
        await gitOpHandler(event, { op: 'stage', filePath: 'feature.ts' });
        expect(runGitSync(repoDir, ['diff', '--cached', '--name-only'])).toBe('feature.ts');

        await gitOpHandler(event, { op: 'unstage', filePath: 'feature.ts' });
        expect(runGitSync(repoDir, ['diff', '--cached', '--name-only'])).toBe('');

        await gitOpHandler(event, { op: 'stage', filePath: 'feature.ts' });
        const commitResult = (await gitOpHandler(event, {
          op: 'commit',
          message: 'Add feature file',
        })) as WorkspaceGitOpResult;
        expect(commitResult.ok).toBe(true);
        expect(commitResult.commitSha).toMatch(/^[a-f0-9]{40}$/);

        // 2. Branches & worktree operations
        const branchesResult = (await gitOpHandler(event, {
          op: 'branches',
          action: 'list',
        })) as WorkspaceGitOpResult;
        expect(branchesResult.ok).toBe(true);
        expect(branchesResult.branch).toBe('main');
        expect(branchesResult.branches?.some((b) => b.name === 'main')).toBe(true);

        const worktreeAddResult = (await gitOpHandler(event, {
          op: 'worktree',
          action: 'add',
          name: 'wt-task',
          branch: 'feat/wt-task',
        })) as WorkspaceGitOpResult;
        expect(worktreeAddResult.ok).toBe(true);
        expect(worktreeAddResult.worktree?.branch).toBe('feat/wt-task');
        expect(fs.existsSync(worktreeAddResult.worktree!.path)).toBe(true);

        const worktreeListResult = (await gitOpHandler(event, {
          op: 'worktree',
          action: 'list',
        })) as WorkspaceGitOpResult;
        expect(worktreeListResult.worktrees?.length).toBe(2);

        await gitOpHandler(event, {
          op: 'worktree',
          action: 'remove',
          worktreePath: worktreeAddResult.worktree!.path,
          force: true,
        });
        expect(fs.existsSync(worktreeAddResult.worktree!.path)).toBe(false);

        // 3. Real studio:rollback restores tracked file from HEAD
        fs.writeFileSync(trackedFile, 'export const v = 999;\n', 'utf8');
        const rollbackTracked = (await rollbackHandler(event, {
          filePath: 'app.ts',
        })) as StudioRollbackResult;
        expect(rollbackTracked).toMatchObject({
          ok: true,
          restoredFrom: 'git-head',
        });
        expect(fs.readFileSync(trackedFile, 'utf8')).toBe('export const v = 1;\n');

        // 4. Real studio:rollback removes untracked file
        const scratchPath = path.join(repoDir, 'scratch-untracked.ts');
        fs.writeFileSync(scratchPath, 'temp\n', 'utf8');
        const rollbackUntracked = (await rollbackHandler(event, {
          filePath: 'scratch-untracked.ts',
        })) as StudioRollbackResult;
        expect(rollbackUntracked).toMatchObject({
          ok: true,
          restoredFrom: 'removed-untracked',
        });
        expect(fs.existsSync(scratchPath)).toBe(false);

        // 5. Real studio:rollback throws instead of returning fake true on clean/missing/outside paths
        await expect(rollbackHandler(event, { filePath: 'does-not-exist.ts' })).rejects.toThrow();
        await expect(rollbackHandler(event, { filePath: '../outside.ts' })).rejects.toThrow(
          /escapes workspaceRoot/i,
        );
      } finally {
        cleanup();
      }
    });
  });
});
