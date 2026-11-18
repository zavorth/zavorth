import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron';
import {
  IPC_CHANNELS,
  type FindInPageOptions,
  type FindInPageResult,
  type FindInPageStopAction,
} from './bridge/IpcContracts.js';

interface WindowFindSession {
  readonly cleanup: () => void;
  lastQuery: string;
}

const windowSessions = new Map<number, WindowFindSession>();

/**
 * Attaches a `found-in-page` listener to a specific BrowserWindow and forwards
 * native match ordinals/counts back to that window's renderer.
 */
export function registerFindInPageWindow(window: BrowserWindow): () => void {
  const webContents = window.webContents;
  const webContentsId = webContents.id;

  const onFoundInPage = (_event: Electron.Event, result: Electron.Result): void => {
    if (window.isDestroyed() || webContents.isDestroyed()) return;
    const payload: FindInPageResult = {
      requestId: result.requestId,
      activeMatchOrdinal: result.activeMatchOrdinal,
      matches: result.matches,
      finalUpdate: result.finalUpdate,
    };
    webContents.send(IPC_CHANNELS.FIND_IN_PAGE_RESULT, payload);
  };

  webContents.on('found-in-page', onFoundInPage);

  const cleanup = (): void => {
    if (!webContents.isDestroyed()) {
      webContents.removeListener('found-in-page', onFoundInPage);
    }
    windowSessions.delete(webContentsId);
  };

  window.once('closed', cleanup);
  windowSessions.set(webContentsId, { cleanup, lastQuery: '' });

  return cleanup;
}

function resolveSenderWindow(event: IpcMainInvokeEvent): BrowserWindow | null {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) {
    return null;
  }
  return win;
}

/**
 * Registers multi-window IPC handlers for native Chromium find-in-page.
 */
export function registerFindInPageHandlers(): () => void {
  ipcMain.handle(
    IPC_CHANNELS.FIND_IN_PAGE_START,
    (event: IpcMainInvokeEvent, text: string, options?: FindInPageOptions): number => {
      const win = resolveSenderWindow(event);
      if (!win) return 0;

      const query = typeof text === 'string' ? text : '';
      const session = windowSessions.get(win.webContents.id);
      if (!query.trim()) {
        if (session) session.lastQuery = '';
        win.webContents.stopFindInPage('clearSelection');
        return 0;
      }

      if (session) session.lastQuery = query;
      return win.webContents.findInPage(query, {
        forward: options?.forward ?? true,
        findNext: options?.findNext ?? false,
        matchCase: options?.matchCase ?? false,
      });
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.FIND_IN_PAGE_NEXT,
    (event: IpcMainInvokeEvent, text?: string): number => {
      const win = resolveSenderWindow(event);
      if (!win) return 0;
      const session = windowSessions.get(win.webContents.id);
      const query = typeof text === 'string' && text.length > 0 ? text : (session?.lastQuery ?? '');
      if (!query.trim()) return 0;
      if (session) session.lastQuery = query;
      return win.webContents.findInPage(query, { forward: true, findNext: true });
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.FIND_IN_PAGE_PREVIOUS,
    (event: IpcMainInvokeEvent, text?: string): number => {
      const win = resolveSenderWindow(event);
      if (!win) return 0;
      const session = windowSessions.get(win.webContents.id);
      const query = typeof text === 'string' && text.length > 0 ? text : (session?.lastQuery ?? '');
      if (!query.trim()) return 0;
      if (session) session.lastQuery = query;
      return win.webContents.findInPage(query, { forward: false, findNext: true });
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.FIND_IN_PAGE_STOP,
    (event: IpcMainInvokeEvent, action?: FindInPageStopAction): void => {
      const win = resolveSenderWindow(event);
      if (!win) return;
      const session = windowSessions.get(win.webContents.id);
      if (session) session.lastQuery = '';
      win.webContents.stopFindInPage(action ?? 'clearSelection');
    },
  );

  return (): void => {
    ipcMain.removeHandler(IPC_CHANNELS.FIND_IN_PAGE_START);
    ipcMain.removeHandler(IPC_CHANNELS.FIND_IN_PAGE_NEXT);
    ipcMain.removeHandler(IPC_CHANNELS.FIND_IN_PAGE_PREVIOUS);
    ipcMain.removeHandler(IPC_CHANNELS.FIND_IN_PAGE_STOP);
    for (const session of windowSessions.values()) {
      session.cleanup();
    }
    windowSessions.clear();
  };
}
