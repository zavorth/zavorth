import { ipcMain, BrowserWindow } from 'electron';
import os from 'os';
import path from 'path';
import { IPC_CHANNELS, type SystemInfo, type WindowControlPayload } from './IpcContracts.js';

export function registerSystemBridge(mainWindow: BrowserWindow, workspaceRoot: string): () => void {
  const handleGetInfo = (): SystemInfo => {
    return {
      platform: process.platform,
      arch: process.arch,
      version: process.versions.electron,
      workspaceRoot: path.resolve(workspaceRoot),
    };
  };

  const handleWindowControl = (_event: Electron.IpcMainInvokeEvent, payload: WindowControlPayload): void => {
    switch (payload.action) {
      case 'minimize':
        mainWindow.minimize();
        break;
      case 'maximize':
        if (mainWindow.isMaximized()) {
          mainWindow.unmaximize();
        } else {
          mainWindow.maximize();
        }
        break;
      case 'close':
        mainWindow.close();
        break;
      case 'toggle-devtools':
        mainWindow.webContents.toggleDevTools();
        break;
    }
  };

  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_INFO, handleGetInfo);
  ipcMain.handle(IPC_CHANNELS.WINDOW_CONTROL, handleWindowControl);

  return () => {
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_GET_INFO);
    ipcMain.removeHandler(IPC_CHANNELS.WINDOW_CONTROL);
  };
}
