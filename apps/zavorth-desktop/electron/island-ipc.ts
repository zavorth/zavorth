import { type BrowserWindow, ipcMain } from 'electron';
import type { IslandRect, IslandMode } from './island-geometry.js';
import type { createIslandWindowController } from './island-window-controller.js';

export interface IslandIpcDeps {
  getMainWindow: () => BrowserWindow | null;
  getIslandController: () => ReturnType<typeof createIslandWindowController>;
}

export function registerIslandIpc({
  getMainWindow,
  getIslandController,
}: IslandIpcDeps) {
  ipcMain.handle('zavorth:island:get-mode', () => {
    return getIslandController().getMode();
  });

  ipcMain.on('zavorth:island:set-mode', (_event, mode: IslandMode) => {
    getIslandController().setMode(mode);
  });

  ipcMain.on('zavorth:island:toggle', () => {
    const ctrl = getIslandController();
    ctrl.setMode(ctrl.getMode() === 'strip' ? 'panel' : 'strip');
  });

  ipcMain.on('zavorth:island:update-rect', (_event, rect: IslandRect) => {
    getIslandController().updateIslandRect(rect);
  });

  ipcMain.on('zavorth:island:state', (_event, payload: unknown) => {
    const islandWin = getIslandController().getWindow();
    if (islandWin && !islandWin.isDestroyed()) {
      islandWin.webContents.send('zavorth:island:state', payload);
    }
  });

  ipcMain.on('zavorth:island:control', (_event, payload: { type?: string }) => {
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
  });
}
