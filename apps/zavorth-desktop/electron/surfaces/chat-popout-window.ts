import { BrowserWindow, ipcMain, screen } from 'electron';
import path from 'node:path';
import {
  IPC_CHANNELS,
  type ChatPopoutOpenPayload,
  type ChatPopoutOpenResult,
} from '../../src/core/contracts/IpcContracts.js';
import { handleExternalWindowOpen } from '../bridge/SystemFileBridge.js';
import {
  readWindowBounds,
  writeWindowBounds,
  type PersistedWindowBounds,
  type WindowBoundsLimits,
} from '../window-bounds.js';

/** A popout starts narrower than the main window and remembers its own size. */
export const POPOUT_WINDOW_BOUNDS: PersistedWindowBounds = {
  width: 540,
  height: 780,
  isMaximized: false,
};

export const POPOUT_WINDOW_LIMITS: WindowBoundsLimits = {
  minWidth: 360,
  minHeight: 420,
};

const POPOUT_BOUNDS_FILE = 'chat-popout-bounds.json';
const MAX_SESSION_ID_LENGTH = 256;

export interface ChatPopoutWindowOptions {
  readonly isDev: boolean;
  readonly devServerUrl: string;
  readonly distHtmlPath: string;
  readonly preloadPath: string;
  readonly userDataPath: string;
  readonly createWindow?: (options: Electron.BrowserWindowConstructorOptions) => BrowserWindow;
}

export interface ChatPopoutWindowHandle {
  readonly open: (sessionId: string) => ChatPopoutOpenResult;
  readonly cleanup: () => void;
}

function popoutSearch(sessionId: string): string {
  return `popout=1&session=${encodeURIComponent(sessionId)}`;
}

/**
 * Opens one chat transcript per window, keyed by session id. Reopening the same
 * session focuses the existing window instead of stacking duplicates. Geometry
 * persists to `chat-popout-bounds.json` (distance-free absolute bounds, clamped
 * to the visible displays by the shared window-bounds helper) so the popout
 * reopens where the person left it.
 */
export function registerChatPopoutWindow(
  options: ChatPopoutWindowOptions,
): ChatPopoutWindowHandle {
  const createWindow = options.createWindow ?? ((opts) => new BrowserWindow(opts));
  const boundsPath = path.join(options.userDataPath, POPOUT_BOUNDS_FILE);
  const windows = new Map<string, BrowserWindow>();
  const saveTimers = new Map<BrowserWindow, ReturnType<typeof setTimeout>>();
  let disposed = false;

  const persistBounds = (win: BrowserWindow): void => {
    if (win.isDestroyed()) return;
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    writeWindowBounds(boundsPath, {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized,
    });
  };

  const scheduleBoundsSave = (win: BrowserWindow): void => {
    const existing = saveTimers.get(win);
    if (existing) clearTimeout(existing);
    saveTimers.set(
      win,
      setTimeout(() => {
        saveTimers.delete(win);
        persistBounds(win);
      }, 250),
    );
  };

  const open = (sessionId: string): ChatPopoutOpenResult => {
    if (disposed) return { ok: false, error: 'popout_unavailable' };
    const normalized = sessionId.trim();
    if (!normalized || normalized.length > MAX_SESSION_ID_LENGTH) {
      return { ok: false, error: 'invalid_session' };
    }

    const existing = windows.get(normalized);
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      return { ok: true };
    }

    const bounds = readWindowBounds(
      boundsPath,
      screen.getAllDisplays(),
      POPOUT_WINDOW_BOUNDS,
      POPOUT_WINDOW_LIMITS,
    );

    const win = createWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: POPOUT_WINDOW_LIMITS.minWidth,
      minHeight: POPOUT_WINDOW_LIMITS.minHeight,
      title: 'Zavorth Chat',
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: options.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        webviewTag: true,
      },
    });

    windows.set(normalized, win);

    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      win.show();
      if (bounds.isMaximized) win.maximize();
    });

    win.webContents.setWindowOpenHandler(handleExternalWindowOpen);
    win.on('resize', () => scheduleBoundsSave(win));
    win.on('move', () => scheduleBoundsSave(win));
    win.on('close', () => {
      persistBounds(win);
    });
    win.on('closed', () => {
      const timer = saveTimers.get(win);
      if (timer) clearTimeout(timer);
      saveTimers.delete(win);
      if (windows.get(normalized) === win) windows.delete(normalized);
    });

    const search = popoutSearch(normalized);
    if (options.isDev) {
      void win.loadURL(`${options.devServerUrl.replace(/\/$/, '')}/?${search}`);
    } else {
      void win.loadFile(options.distHtmlPath, { search });
    }

    return { ok: true };
  };

  const handleOpen = (
    _event: Electron.IpcMainInvokeEvent,
    payload?: ChatPopoutOpenPayload | string,
  ): ChatPopoutOpenResult => {
    const sessionId = typeof payload === 'string' ? payload : payload?.sessionId;
    if (typeof sessionId !== 'string') return { ok: false, error: 'invalid_session' };
    return open(sessionId);
  };

  ipcMain.handle(IPC_CHANNELS.SESSION_OPEN_POPOUT, handleOpen);

  return {
    open,
    cleanup() {
      disposed = true;
      ipcMain.removeHandler(IPC_CHANNELS.SESSION_OPEN_POPOUT);
      for (const timer of saveTimers.values()) clearTimeout(timer);
      saveTimers.clear();
      for (const win of windows.values()) {
        if (!win.isDestroyed()) win.destroy();
      }
      windows.clear();
    },
  };
}
