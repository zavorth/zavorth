import { type BrowserWindow, type Display, ipcMain } from 'electron';
import type { IslandMode, IslandRect } from './island-geometry.js';
import {
  isIslandHotkeyAction,
  isValidAccelerator,
  type IslandHotkeySetResult,
  type IslandHotkeysState,
} from './island-hotkeys.js';

export interface IslandWindowControllerLike {
  getWindow(): BrowserWindow | null;
  getMode(): IslandMode;
  setMode(mode: IslandMode): void;
  updateIslandRect(rect: IslandRect): void;
  getHotkeyState(): IslandHotkeysState;
  setHotkeyOverride(action: string, accelerator: string | null): IslandHotkeySetResult;
  open?: () => void;
  ensureVisibleOnDisplay?: (display: Display) => void;
  destroy?: () => void;
}

export interface IslandIpcDeps {
  getMainWindow: () => BrowserWindow | null;
  getIslandController: () => IslandWindowControllerLike;
}

export function registerIslandIpc({
  getMainWindow,
  getIslandController,
}: IslandIpcDeps): () => void {
  const onSetMode = (_event: Electron.IpcMainEvent, mode: IslandMode) => {
    getIslandController().setMode(mode);
  };
  const onToggle = () => {
    const ctrl = getIslandController();
    ctrl.setMode(ctrl.getMode() === 'strip' ? 'panel' : 'strip');
  };
  const onUpdateRect = (_event: Electron.IpcMainEvent, rect: IslandRect) => {
    getIslandController().updateIslandRect(rect);
  };
  const onState = (_event: Electron.IpcMainEvent, payload: unknown) => {
    const islandWin = getIslandController().getWindow();
    if (islandWin && !islandWin.isDestroyed()) {
      islandWin.webContents.send('zavorth:island:state', payload);
    }
  };
  const onControl = (_event: Electron.IpcMainEvent, payload: { type?: string }) => {
    const mainWin = getMainWindow();
    if (mainWin && !mainWin.isDestroyed()) {
      if (payload && payload.type === 'open-app') {
        if (mainWin.isMinimized()) {
          mainWin.restore();
        }
        mainWin.show();
        mainWin.focus();
      }
      mainWin.webContents.send('zavorth:island:control', payload);
    }
  };

  ipcMain.handle('zavorth:island:get-mode', () => getIslandController().getMode());
  ipcMain.on('zavorth:island:set-mode', onSetMode);
  ipcMain.on('zavorth:island:toggle', onToggle);
  ipcMain.on('zavorth:island:update-rect', onUpdateRect);
  ipcMain.on('zavorth:island:state', onState);
  ipcMain.on('zavorth:island:control', onControl);
  ipcMain.handle('zavorth:island:hotkeys:get', (): IslandHotkeysState => {
    return getIslandController().getHotkeyState();
  });
  ipcMain.handle(
    'zavorth:island:hotkeys:set',
    (_event, params: { action?: unknown; accelerator?: unknown }): IslandHotkeySetResult => {
      const { action, accelerator } = params ?? {};
      if (!isIslandHotkeyAction(action)) {
        return { ok: false, error: 'unknown_action' };
      }
      if (accelerator === null) {
        return getIslandController().setHotkeyOverride(action, null);
      }
      if (typeof accelerator !== 'string' || !isValidAccelerator(accelerator)) {
        return { ok: false, error: 'invalid_accelerator' };
      }
      return getIslandController().setHotkeyOverride(action, accelerator);
    },
  );

  return () => {
    ipcMain.removeHandler('zavorth:island:get-mode');
    ipcMain.removeHandler('zavorth:island:hotkeys:get');
    ipcMain.removeHandler('zavorth:island:hotkeys:set');
    ipcMain.removeListener('zavorth:island:set-mode', onSetMode);
    ipcMain.removeListener('zavorth:island:toggle', onToggle);
    ipcMain.removeListener('zavorth:island:update-rect', onUpdateRect);
    ipcMain.removeListener('zavorth:island:state', onState);
    ipcMain.removeListener('zavorth:island:control', onControl);
  };
}
