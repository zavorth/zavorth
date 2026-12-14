import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import {
  SURFACE_IPC_CHANNELS,
  type SurfaceActionDispatch,
  type SurfaceActionResult,
  type SurfaceOperationResult,
} from '../src/core/contracts/IpcContracts';

const native = vi.hoisted(() => ({
  handlers: new Map<string, (event: IpcMainInvokeEvent, payload: unknown) => unknown>(),
}));

vi.mock('electron', () => ({
  BrowserWindow: class {},
  app: { getAppPath: () => 'C:\\app' },
  globalShortcut: {
    register: () => true,
    unregister: () => undefined,
    isRegistered: () => false,
  },
  screen: {
    getPrimaryDisplay: () => ({
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    }),
    getDisplayNearestPoint: () => ({
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    }),
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
  },
  ipcMain: {
    handle: (channel: string, handler: (event: IpcMainInvokeEvent, payload: unknown) => unknown) => {
      native.handlers.set(channel, handler);
    },
    removeHandler: (channel: string) => native.handlers.delete(channel),
  },
}));

import { registerSurfaceWindowHandlers } from '../electron/surfaces/SurfaceWindowManager';

interface NativeHarness {
  readonly cleanup: () => void;
  readonly sent: { channel: string; payload: unknown }[];
  readonly invoke: <T>(channel: string, payload: unknown) => Promise<T>;
}

async function createHarness(): Promise<NativeHarness> {
  vi.resetModules();
  const { registerSurfaceWindowHandlers: registerFresh } = await import('../electron/surfaces/SurfaceWindowManager');
  const sent: { channel: string; payload: unknown }[] = [];
  const mainWindow = {
    isDestroyed: () => false,
    webContents: {
      isDestroyed: () => false,
      send: (channel: string, payload: unknown) => sent.push({ channel, payload }),
    },
  } as unknown as BrowserWindow;
  const registered = registerFresh(mainWindow, {
    isDev: true,
    devServerUrl: 'http://127.0.0.1:5174',
  });
  return {
    cleanup: registered.cleanup,
    sent,
    invoke: async <T>(channel: string, payload: unknown) => {
      const handler = native.handlers.get(channel);
      if (!handler) throw new Error(`Missing native handler: ${channel}`);
      return await handler({} as IpcMainInvokeEvent, payload) as T;
    },
  };
}

function action(requestId = 'surface-request-1'): SurfaceActionDispatch {
  return {
    id: 'surface-island',
    requestId,
    type: 'island',
    action: 'dismiss-error',
  };
}

let harness: NativeHarness | null = null;

beforeEach(() => {
  native.handlers.clear();
});

afterEach(() => {
  harness?.cleanup();
  harness = null;
  native.handlers.clear();
  vi.useRealTimers();
});

describe('Surface native action acknowledgements', () => {
  it('forwards a typed request to the workspace and resolves only its matching acknowledgement', async () => {
    harness = await createHarness();
    const pending = harness.invoke<SurfaceOperationResult>(SURFACE_IPC_CHANNELS.ACTION, action());

    expect(harness.sent).toEqual([{
      channel: SURFACE_IPC_CHANNELS.ACTION_EVENT,
      payload: action(),
    }]);
    const acknowledgement: SurfaceActionResult = {
      requestId: 'surface-request-1',
      result: { ok: true, id: 'surface-island' },
    };
    const accepted = await harness.invoke<SurfaceOperationResult>(
      SURFACE_IPC_CHANNELS.ACTION_RESULT,
      acknowledgement,
    );
    expect(accepted.ok).toBe(true);
    await expect(pending).resolves.toEqual({ ok: true, id: 'surface-island' });

    const duplicate = await harness.invoke<SurfaceOperationResult>(
      SURFACE_IPC_CHANNELS.ACTION_RESULT,
      acknowledgement,
    );
    expect(duplicate).toEqual({ ok: false, error: 'Unknown or expired surface action' });
  });

  it('returns a structured timeout and forgets the expired request', async () => {
    vi.useFakeTimers();
    harness = await createHarness();
    const pending = harness.invoke<SurfaceOperationResult>(SURFACE_IPC_CHANNELS.ACTION, action('timeout-request'));

    await vi.advanceTimersByTimeAsync(30_000);

    await expect(pending).resolves.toEqual({
      ok: false,
      id: 'surface-island',
      error: 'Surface action acknowledgement timed out',
    });
    const late = await harness.invoke<SurfaceOperationResult>(SURFACE_IPC_CHANNELS.ACTION_RESULT, {
      requestId: 'timeout-request',
      result: { ok: true, id: 'surface-island' },
    });
    expect(late).toEqual({ ok: false, error: 'Unknown or expired surface action' });
  });

  it('fails pending native actions during shutdown instead of leaving promises unresolved', async () => {
    harness = await createHarness();
    const pending = harness.invoke<SurfaceOperationResult>(SURFACE_IPC_CHANNELS.ACTION, action('shutdown-request'));

    harness.cleanup();
    harness = null;

    await expect(pending).resolves.toEqual({
      ok: false,
      error: 'Surface window manager is shutting down',
    });
    expect(native.handlers.has(SURFACE_IPC_CHANNELS.ACTION)).toBe(false);
    expect(native.handlers.has(SURFACE_IPC_CHANNELS.ACTION_RESULT)).toBe(false);
  });
});
