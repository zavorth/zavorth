import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';

const native = vi.hoisted(() => ({
  handlers: new Map<string, (event: IpcMainInvokeEvent, payload: unknown) => unknown>(),
}));

vi.mock('electron', () => ({
  BrowserWindow: class {},
  screen: {
    getAllDisplays: () => [
      { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    ],
  },
  ipcMain: {
    handle: (channel: string, handler: (event: IpcMainInvokeEvent, payload: unknown) => unknown) => {
      native.handlers.set(channel, handler);
    },
    removeHandler: (channel: string) => native.handlers.delete(channel),
  },
}));

vi.mock('../electron/bridge/SystemFileBridge', () => ({
  handleExternalWindowOpen: () => ({ action: 'deny' }),
}));

import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts';
import {
  POPOUT_WINDOW_LIMITS,
  registerChatPopoutWindow,
  type ChatPopoutWindowOptions,
} from '../electron/surfaces/chat-popout-window';
import { parsePopoutDeepLink } from '../src/core/session/popoutDeepLink';
import { sanitizeWindowBounds } from '../electron/window-bounds';

interface FakeWindow {
  readonly options: Electron.BrowserWindowConstructorOptions;
  destroyed: boolean;
  minimized: boolean;
  maximized: boolean;
  showCalls: number;
  focusCalls: number;
  maximizeCalls: number;
  bounds: { x: number; y: number; width: number; height: number };
  readonly loadFileCalls: { filePath: string; options?: { search?: string } }[];
  readonly loadURLs: string[];
  emit(event: string): void;
  isDestroyed(): boolean;
  isMinimized(): boolean;
  isMaximized(): boolean;
  getNormalBounds(): { x: number; y: number; width: number; height: number };
  getBounds(): { x: number; y: number; width: number; height: number };
}

function fakeWindow(options: Electron.BrowserWindowConstructorOptions): FakeWindow {
  const listeners = new Map<string, Array<() => void>>();
  const onceListeners = new Map<string, Array<() => void>>();

  const win: FakeWindow & {
    restore(): void;
    show(): void;
    focus(): void;
    maximize(): void;
    destroy(): void;
    loadURL(url: string): Promise<void>;
    loadFile(filePath: string, opts?: { search?: string }): Promise<void>;
    on(event: string, cb: () => void): void;
    once(event: string, cb: () => void): void;
    webContents: { setWindowOpenHandler: (handler: unknown) => void };
  } = {
    options,
    destroyed: false,
    minimized: false,
    maximized: false,
    showCalls: 0,
    focusCalls: 0,
    maximizeCalls: 0,
    bounds: { x: 0, y: 0, width: 540, height: 780 },
    loadFileCalls: [],
    loadURLs: [],
    webContents: { setWindowOpenHandler: vi.fn() },
    isDestroyed: () => win.destroyed,
    isMinimized: () => win.minimized,
    isMaximized: () => win.maximized,
    getNormalBounds: () => ({ ...win.bounds }),
    getBounds: () => ({ ...win.bounds }),
    restore: () => {
      win.minimized = false;
    },
    show: () => {
      win.showCalls += 1;
    },
    focus: () => {
      win.focusCalls += 1;
    },
    maximize: () => {
      win.maximized = true;
      win.maximizeCalls += 1;
    },
    destroy: () => {
      win.destroyed = true;
      win.emit('closed');
    },
    loadURL: (url: string) => {
      win.loadURLs.push(url);
      return Promise.resolve();
    },
    loadFile: (filePath: string, opts?: { search?: string }) => {
      win.loadFileCalls.push({ filePath, options: opts });
      return Promise.resolve();
    },
    on: (event: string, cb: () => void) => {
      const list = listeners.get(event) ?? [];
      list.push(cb);
      listeners.set(event, list);
    },
    once: (event: string, cb: () => void) => {
      const list = onceListeners.get(event) ?? [];
      list.push(cb);
      onceListeners.set(event, list);
    },
    emit: (event: string) => {
      for (const cb of listeners.get(event) ?? []) cb();
      const once = onceListeners.get(event) ?? [];
      onceListeners.delete(event);
      for (const cb of once) cb();
    },
  };

  return win;
}

let tempDir: string;
let windows: FakeWindow[];

function options(overrides: Partial<ChatPopoutWindowOptions> = {}): ChatPopoutWindowOptions {
  return {
    isDev: false,
    devServerUrl: 'http://localhost:5173',
    distHtmlPath: path.join(tempDir, 'index.html'),
    preloadPath: path.join(tempDir, 'preload.cjs'),
    userDataPath: tempDir,
    createWindow: (opts) => {
      const win = fakeWindow(opts);
      windows.push(win);
      return win as unknown as BrowserWindow;
    },
    ...overrides,
  };
}

beforeEach(() => {
  native.handlers.clear();
  windows = [];
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-chat-popout-'));
});

afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('popout deep link', () => {
  it('only treats popout=1 as a popout and trims the session target', () => {
    expect(parsePopoutDeepLink('?popout=1&session=abc')).toEqual({
      popout: true,
      sessionId: 'abc',
    });
    expect(parsePopoutDeepLink('?popout=0&session=abc')).toEqual({
      popout: false,
      sessionId: 'abc',
    });
    expect(parsePopoutDeepLink('?popout=1&session=%20%20')).toEqual({
      popout: true,
      sessionId: null,
    });
    expect(parsePopoutDeepLink('')).toEqual({ popout: false, sessionId: null });
  });
});

describe('chat popout window', () => {
  it('opens one native window per session with the popout query', () => {
    const handle = registerChatPopoutWindow(options());
    expect(handle.open('sess-1')).toEqual({ ok: true });
    expect(windows).toHaveLength(1);
    expect(windows[0].options.width).toBe(540);
    expect(windows[0].options.height).toBe(780);
    expect(windows[0].options.webPreferences?.preload).toBe(
      path.join(tempDir, 'preload.cjs'),
    );
    expect(windows[0].loadFileCalls[0]).toEqual({
      filePath: path.join(tempDir, 'index.html'),
      options: { search: 'popout=1&session=sess-1' },
    });

    windows[0].emit('ready-to-show');
    expect(windows[0].showCalls).toBe(1);
    handle.cleanup();
  });

  it('uses the dev server URL when running from source', () => {
    const handle = registerChatPopoutWindow(options({ isDev: true }));
    handle.open('sess dev/1');
    expect(windows[0].loadURLs[0]).toBe(
      'http://localhost:5173/?popout=1&session=sess%20dev%2F1',
    );
    handle.cleanup();
  });

  it('focuses the existing window instead of opening a duplicate session', () => {
    const handle = registerChatPopoutWindow(options());
    handle.open('sess-1');
    windows[0].minimized = true;

    expect(handle.open('sess-1')).toEqual({ ok: true });
    expect(windows).toHaveLength(1);
    expect(windows[0].minimized).toBe(false);
    expect(windows[0].showCalls).toBe(1);
    expect(windows[0].focusCalls).toBe(1);
    handle.cleanup();
  });

  it('restores persisted geometry through the shared bounds helper', () => {
    fs.writeFileSync(
      path.join(tempDir, 'chat-popout-bounds.json'),
      JSON.stringify({ x: 40, y: 50, width: 100, height: 100, isMaximized: true }),
    );

    const handle = registerChatPopoutWindow(options());
    handle.open('sess-1');

    expect(windows[0].options).toMatchObject({
      x: 40,
      y: 50,
      width: POPOUT_WINDOW_LIMITS.minWidth,
      height: POPOUT_WINDOW_LIMITS.minHeight,
    });
    windows[0].emit('ready-to-show');
    expect(windows[0].maximizeCalls).toBe(1);
    handle.cleanup();
  });

  it('persists the latest geometry on a debounced resize and on close', () => {
    vi.useFakeTimers();
    const boundsPath = path.join(tempDir, 'chat-popout-bounds.json');
    const handle = registerChatPopoutWindow(options());
    handle.open('sess-1');

    windows[0].bounds = { x: 10, y: 20, width: 600, height: 700 };
    windows[0].emit('resize');
    vi.advanceTimersByTime(250);

    expect(JSON.parse(fs.readFileSync(boundsPath, 'utf8'))).toEqual({
      x: 10,
      y: 20,
      width: 600,
      height: 700,
      isMaximized: false,
    });

    windows[0].bounds = { x: 15, y: 25, width: 640, height: 720 };
    windows[0].emit('close');
    expect(JSON.parse(fs.readFileSync(boundsPath, 'utf8'))).toMatchObject({
      x: 15,
      y: 25,
      width: 640,
      height: 720,
    });
    handle.cleanup();
  });

  it('validates the IPC payload and closes every window on cleanup', () => {
    const handle = registerChatPopoutWindow(options());
    const handler = native.handlers.get(IPC_CHANNELS.SESSION_OPEN_POPOUT);
    expect(handler).toBeTypeOf('function');

    expect(handler!({} as IpcMainInvokeEvent, { sessionId: 'sess-2' })).toEqual({ ok: true });
    expect(handler!({} as IpcMainInvokeEvent, undefined)).toEqual({
      ok: false,
      error: 'invalid_session',
    });
    expect(handler!({} as IpcMainInvokeEvent, { sessionId: '   ' })).toEqual({
      ok: false,
      error: 'invalid_session',
    });
    expect(handler!({} as IpcMainInvokeEvent, { sessionId: 'x'.repeat(300) })).toEqual({
      ok: false,
      error: 'invalid_session',
    });

    handle.cleanup();
    expect(windows.every((win) => win.destroyed)).toBe(true);
    expect(native.handlers.has(IPC_CHANNELS.SESSION_OPEN_POPOUT)).toBe(false);
    expect(handle.open('sess-3')).toEqual({ ok: false, error: 'popout_unavailable' });
  });
});

describe('window bounds limits', () => {
  it('keeps the main-window minimums as the default', () => {
    expect(
      sanitizeWindowBounds({ width: 100, height: 100 }, [
        { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
      ]),
    ).toMatchObject({ width: 960, height: 640 });
  });
});
