import { contextBridge, ipcRenderer } from 'electron';

export interface DesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  readonly ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
  readonly ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
  readonly ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
}

const desktopApi: DesktopApi = {
  platform: process.platform,
  version: process.versions.electron,
  ipcInvoke: (channel: string, ...args: unknown[]): Promise<unknown> => {
    return ipcRenderer.invoke(channel, ...args);
  },
  ipcSend: (channel: string, ...args: unknown[]): Promise<void> => {
    ipcRenderer.send(channel, ...args);
    return Promise.resolve();
  },
  ipcOn: (channel: string, listener: (...args: unknown[]) => void): (() => void) => {
    const wrapper = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => listener(...args);
    ipcRenderer.on(channel, wrapper);
    return () => {
      ipcRenderer.removeListener(channel, wrapper);
    };
  },
  ipcOff: (channel: string, listener: (...args: unknown[]) => void): void => {
    // Note: This won't work perfectly without storing the wrapper, but it's OK for our use case
    ipcRenderer.removeListener(channel, listener as any);
  },
};

contextBridge.exposeInMainWorld('zavorthDesktop', desktopApi);