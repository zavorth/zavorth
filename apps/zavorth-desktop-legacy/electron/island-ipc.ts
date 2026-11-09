import { type BrowserWindow, ipcMain } from 'electron';
import type { IslandRect, IslandMode } from './island-geometry.js';
import {
  isIslandHotkeyAction,
  isValidAccelerator,
  type IslandHotkeySetResult,
  type IslandHotkeysState,
} from './island-hotkeys.js';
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

  // Hotkey registry truth: every named island shortcut with its defaults,
  // persisted override, exclusive effective combos and the live
  // registered/taken state. The island settings UI reads this to render and
  // rebind shortcuts against main's authoritative answer.
  ipcMain.handle('zavorth:island:hotkeys:get', (): IslandHotkeysState => {
    return getIslandController().getHotkeyState();
  });

  // Rebind (null = reset) one named action. The payload is REVALIDATED here
  // in main — action known, accelerator well-formed — before the controller
  // ever touches persistence or globalShortcut; the renderer is never
  // trusted. The controller re-validates too (defense in depth) and owns
  // the authoritative result contract.
  ipcMain.handle(
    'zavorth:island:hotkeys:set',
    (_event, params: { action?: unknown; accelerator?: unknown }): IslandHotkeySetResult => {
      const { action, accelerator } = params ?? {};

      if (!isIslandHotkeyAction(action)) {
        return { ok: false, error: 'unknown_action' };
      }
      // Sequential guards so `accelerator` narrows from `unknown` to
      // `string | null` before it crosses into the controller: null is the
      // reset verb, anything non-string is malformed, and a string must
      // still be a well-formed accelerator.
      if (accelerator === null) {
        return getIslandController().setHotkeyOverride(action, null);
      }
      if (typeof accelerator !== 'string' || !isValidAccelerator(accelerator)) {
        return { ok: false, error: 'invalid_accelerator' };
      }

      return getIslandController().setHotkeyOverride(action, accelerator);
    }
  );
}
