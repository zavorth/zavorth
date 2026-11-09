import { contextBridge, ipcRenderer } from 'electron';

export interface DesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly sendIpc: (channel: string, payload: unknown) => Promise<unknown>;
  readonly onIpc: (channel: string, callback: (payload: unknown) => void) => () => void;
}

const desktopApi: DesktopApi = {
  platform: process.platform,
  version: process.versions.electron,
  sendIpc: (channel: string, payload: unknown): Promise<unknown> => {
    return ipcRenderer.invoke(channel, payload);
  },
  onIpc: (channel: string, callback: (payload: unknown) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(channel, handler);
    return () => {
      ipcRenderer.removeListener(channel, handler);
    };
  },
};

contextBridge.exposeInMainWorld('zavorthDesktop', desktopApi);
