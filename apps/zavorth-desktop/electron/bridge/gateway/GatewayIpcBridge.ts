import { app, ipcMain, IpcMainInvokeEvent, BrowserWindow } from 'electron';
import { resolveGatewayConnectionProfile } from './ConnectionProfile.js';
import {
  CanonicalGatewayTransport,
  type CanonicalTransportState,
} from './CanonicalGatewayTransport.js';
import { resolveRendererGatewayMethod } from './GatewayIpcMethodTable.js';

/**
 * Gateway IPC bridge — the renderer's window onto the canonical v4 Gateway.
 *
 * The main process owns the single connection, and that connection is
 * `@zavorth/gateway-client` (ADR-041). This bridge only translates the
 * renderer's generic call channel into canonical requests and forwards the
 * desktop event vocabulary back; it implements no Gateway protocol of its own.
 */

const RENDERER_CHANNELS = {
  CONNECT: 'gateway:connect',
  DISCONNECT: 'gateway:disconnect',
  CALL: 'gateway:call',
  NOTIFY: 'gateway:notify',
  RESPONSE: 'gateway:response',
  EVENT: 'gateway:event',
  STATE_CHANGE: 'gateway:state-change',
} as const;

type RendererCallRequest = {
  readonly id: string;
  readonly method: string;
  readonly params?: unknown;
};

type RendererCallResponse = {
  readonly id: string;
  readonly ok: boolean;
  readonly result?: unknown;
  readonly error?: string;
};

let transport: CanonicalGatewayTransport | null = null;
let isInitialized = false;
let attachedWindow: BrowserWindow | null = null;

function sendToRenderer(channel: string, payload: unknown): void {
  if (attachedWindow && !attachedWindow.isDestroyed()) {
    attachedWindow.webContents.send(channel, payload);
  }
}

function describeUnserved(method: string): string {
  return `The Gateway does not serve "${method}" on the canonical wire yet.`;
}

export function initializeGatewayIpcBridge(mainWindow: BrowserWindow): () => void {
  if (isInitialized) {
    return () => {};
  }
  isInitialized = true;
  attachedWindow = mainWindow;

  // The control WebSocket lives on the Gateway host (default port 18789): the
  // environment, then the stored connection file, then the default decide which
  // one this desktop talks to.
  const connectionProfile = resolveGatewayConnectionProfile();
  transport = new CanonicalGatewayTransport({
    url: connectionProfile.url,
    ...(connectionProfile.token ? { token: connectionProfile.token } : {}),
    desktopVersion: app.getVersion(),
    platform: process.platform,
    onStateChange: (state: CanonicalTransportState) => {
      sendToRenderer(RENDERER_CHANNELS.STATE_CHANGE, { state });
    },
    onDesktopEvent: (event) => {
      sendToRenderer(RENDERER_CHANNELS.EVENT, { name: event.name, payload: event.payload });
    },
    onUnmappedEvent: (frame) => {
      // A canonical event with no desktop equivalent is dropped by contract;
      // record it at debug level instead of silently vanishing.
      sendToRenderer(RENDERER_CHANNELS.EVENT, { name: 'gateway.unmapped', payload: frame });
    },
    onConnectError: (error: Error) => {
      sendToRenderer(RENDERER_CHANNELS.STATE_CHANGE, { state: 'disconnected', error: error.message });
    },
  });

  const ipcHandlers: Array<() => void> = [];

  ipcHandlers.push(ipcMain.handle(RENDERER_CHANNELS.CONNECT, async () => {
    await transport?.start();
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(RENDERER_CHANNELS.DISCONNECT, async () => {
    await transport?.stop();
  }) as unknown as () => void);

  ipcHandlers.push(
    ipcMain.handle(RENDERER_CHANNELS.CALL, async (_: IpcMainInvokeEvent, request: RendererCallRequest) => {
      const response = await handleRendererCall(request);
      // The renderer correlates by id on its own response channel, so a lost
      // invoke never leaves a request without an outcome.
      sendToRenderer(RENDERER_CHANNELS.RESPONSE, response);
      return response;
    }) as unknown as () => void,
  );

  ipcHandlers.push(
    ipcMain.handle(RENDERER_CHANNELS.NOTIFY, async (_: IpcMainInvokeEvent, request: RendererCallRequest) => {
      await handleRendererCall(request);
    }) as unknown as () => void,
  );

  void transport.start().catch((error: unknown) => {
    sendToRenderer(RENDERER_CHANNELS.STATE_CHANGE, {
      state: 'disconnected',
      error: error instanceof Error ? error.message : String(error),
    });
  });

  return () => {
    for (const handler of ipcHandlers) {
      handler();
    }
    attachedWindow = null;
    const stopping = transport?.stop();
    transport = null;
    void stopping?.catch(() => undefined);
    isInitialized = false;
  };
}

async function handleRendererCall(request: RendererCallRequest): Promise<RendererCallResponse> {
  const id = typeof request?.id === 'string' ? request.id : '';
  const method = typeof request?.method === 'string' ? request.method : '';
  if (!method) {
    return { id, ok: false, error: 'A gateway call must name its method.' };
  }
  const resolved = resolveRendererGatewayMethod(method, request.params);
  if (!resolved.ok) {
    return {
      id,
      ok: false,
      error:
        resolved.reason === 'unserved'
          ? describeUnserved(method)
          : `The gateway call "${method}" carried no usable params.`,
    };
  }
  try {
    const result = await transport?.request(resolved.request.method, resolved.request.params);
    return { id, ok: true, result };
  } catch (error: unknown) {
    return {
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Current transport lifecycle state, for status surfaces and diagnostics. */
export function getCanonicalTransportState(): CanonicalTransportState | null {
  return transport?.state ?? null;
}

/**
 * One canonical request from the main process itself (SystemBridge status and
 * session operations). It uses the same explicit resolution as the renderer's
 * call channel, so there is exactly one place a method name becomes a wire
 * request, and an unserved method fails closed here too.
 */
export async function requestCanonicalGatewayMethod(
  method: string,
  params?: Record<string, unknown>,
): Promise<unknown> {
  const resolved = resolveRendererGatewayMethod(method, params);
  if (!resolved.ok) {
    throw new Error(
      resolved.reason === "unserved"
        ? describeUnserved(method)
        : `The gateway call "${method}" carried no usable params.`,
    );
  }
  return transport?.request(resolved.request.method, resolved.request.params);
}