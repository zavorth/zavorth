/**
 * The Electron bridge between the renderer and the Gateway.
 *
 * The renderer's transport speaks JSON-RPC through the main process. Without
 * the generic call channel every renderer request (sessions, agents, rooms)
 * waited for a timeout nobody answered, so the desktop never saw the real
 * harness. This suite drives the bridge against a real WebSocket server that
 * speaks the Gateway control protocol.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { WebSocketServer, type WebSocket } from 'ws';

type IpcListener = (event: unknown, ...args: unknown[]) => void;

const ipcListeners = new Map<string, IpcListener>();
const ipcHandlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
/** Everything the bridge forwarded to the renderer, in order. */
let sentToRenderer: { channel: string; payload: unknown }[] = [];

const ipcMain = {
  handle(channel: string, handler: (event: unknown, ...args: unknown[]) => unknown): void {
    ipcHandlers.set(channel, handler);
  },
  on(channel: string, listener: IpcListener): void {
    ipcListeners.set(channel, listener);
  },
  removeListener(channel: string, listener: IpcListener): void {
    if (ipcListeners.get(channel) === listener) {
      ipcListeners.delete(channel);
    }
  },
  removeHandler(channel: string): void {
    ipcHandlers.delete(channel);
  },
};

/**
 * The bridge answers through `event.sender`, which is what Electron supplies
 * for a renderer IPC event. A bare `{}` made the bridge throw before it could
 * answer, so the fake mirrors the two members the bridge actually uses.
 */
function fakeIpcEvent(): { sender: { isDestroyed: () => boolean; send: (channel: string, payload: unknown) => void } } {
  return {
    sender: {
      isDestroyed: () => false,
      send: (channel: string, payload: unknown) => {
        sentToRenderer.push({ channel, payload });
      },
    },
  };
}

jest.mock('electron', () => ({ ipcMain, BrowserWindow: jest.fn() }));

// ProfileBackendManager is ESM-only (import.meta.url) and is not exercised by
// these transport assertions. Mock it so the bridge module can load under the
// root Jest CJS transform without weakening the Gateway IPC coverage.
jest.mock('../../../apps/zavorth-desktop/electron/bridge/gateway/ProfileBackendManager', () => ({
  ProfileBackendManager: class {
    syncRemoteProfiles(): void {}
    touchProfile(): boolean {
      return true;
    }
    async ensureBackend(): Promise<{ ok: boolean }> {
      return { ok: true };
    }
    async stopProfile(): Promise<void> {}
    async dispose(): Promise<void> {}
  },
}));

import { initializeGatewayIpcBridge } from '../../../apps/zavorth-desktop/electron/bridge/gateway/GatewayIpcBridge';

type GatewayFrame = {
  id?: string;
  method?: string;
  params?: Record<string, unknown>;
};

describe('the renderer-to-gateway IPC bridge', () => {
  let server: WebSocketServer;
  let port: number;
  let sockets: WebSocket[] = [];
  let cleanupBridge: (() => void) | null = null;

  const fakeWindow = {
    isDestroyed: () => false,
    webContents: {
      send: (channel: string, payload: unknown) => {
        sentToRenderer.push({ channel, payload });
      },
    },
  } as unknown as Electron.BrowserWindow;

  beforeAll(async () => {
    server = new WebSocketServer({ port: 0 });
    await new Promise<void>((resolve) => {
      server.on('listening', () => resolve());
    });
    const address = server.address();
    port = typeof address === 'object' && address ? address.port : 0;

    server.on('connection', (socket: WebSocket) => {
      sockets.push(socket);
      socket.on('message', (raw: Buffer) => {
        const frame = JSON.parse(raw.toString()) as GatewayFrame;
        if (!frame.id) return;
        if (frame.method === 'room.send') {
          socket.send(JSON.stringify({
            jsonrpc: '2.0',
            id: frame.id,
            result: { groupId: 'room-1', policy: 'everyone', recipients: ['member-a'] },
          }));
          return;
        }
        socket.send(JSON.stringify({
          jsonrpc: '2.0',
          id: frame.id,
          error: { code: -32601, message: `Unknown method ${frame.method}` },
        }));
      });
    });
  });

  afterAll(async () => {
    for (const socket of sockets) socket.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(async () => {
    sentToRenderer = [];
    process.env.ZAVORTH_GATEWAY_URL = `ws://127.0.0.1:${port}/`;
    delete process.env.ZAVORTH_GATEWAY_TOKEN;
    cleanupBridge = initializeGatewayIpcBridge(fakeWindow);
    // The bridge connects on its own; a call made before the socket is open
    // would be answered by the transport's "not connected" error instead of
    // reaching the gateway.
    await waitForConnected();
  });

  afterEach(() => {
    cleanupBridge?.();
    cleanupBridge = null;
    delete process.env.ZAVORTH_GATEWAY_URL;
  });

  it('forwards a renderer call to the gateway and answers the renderer', async () => {
    const listener = ipcListeners.get('gateway:call');
    expect(listener).toBeDefined();

    listener?.(fakeIpcEvent(), { id: 'req-1', method: 'room.send', params: { groupId: 'room-1', message: 'hi' } });

    const response = await waitFor(() => sentToRenderer.find((entry) => entry.channel === 'gateway:response'));
    expect(response?.payload).toEqual({
      id: 'req-1',
      result: { groupId: 'room-1', policy: 'everyone', recipients: ['member-a'] },
    });
  });

  it('answers the renderer with the gateway error instead of hanging', async () => {
    const listener = ipcListeners.get('gateway:call');
    expect(listener).toBeDefined();

    // `session.list` is routed to the Gateway by the bridge; the fake server
    // rejects it, so this exercises the gateway-error path rather than the
    // bridge's local unsupported-method guard.
    listener?.(fakeIpcEvent(), { id: 'req-2', method: 'session.list', params: {} });

    const response = await waitFor(() => sentToRenderer.find((entry) => entry.channel === 'gateway:response'));
    expect(response?.payload).toMatchObject({
      id: 'req-2',
      error: { message: expect.stringContaining('Unknown method') },
    });
  });

  it('refuses a call without a method', async () => {
    const listener = ipcListeners.get('gateway:call');
    expect(listener).toBeDefined();

    // Without a method there is nothing to route, so the bridge must answer
    // immediately with its invalid-request error instead of leaving the
    // renderer waiting.
    listener?.(fakeIpcEvent(), { id: 'req-3' });

    const response = sentToRenderer.find((entry) => entry.channel === 'gateway:response');
    expect(response?.payload).toMatchObject({
      id: 'req-3',
      error: { code: 'invalid-request' },
    });
  });
});

async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Waits until the bridge reports that the gateway socket is connected. */
async function waitForConnected(timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const connected = sentToRenderer.some(
      (entry) =>
        entry.channel === 'gateway:state-change' &&
        (entry.payload as { state?: string } | undefined)?.state === 'connected',
    );
    if (connected) return;
    if (Date.now() > deadline) {
      throw new Error('The bridge did not report a connected gateway socket.');
    }
    await delay(25);
  }
}

async function waitFor(
  read: () => { channel: string; payload: unknown } | undefined,
  timeoutMs = 5000,
): Promise<{ channel: string; payload: unknown } | undefined> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) return undefined;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
