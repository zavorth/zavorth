import { contextBridge, ipcRenderer } from 'electron';

export interface DesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  readonly ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
  readonly ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
  readonly ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
}

type IpcListener = (...args: unknown[]) => void;
type ElectronIpcWrapper = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => void;

const listenerWrappers = new Map<string, Map<IpcListener, Set<ElectronIpcWrapper>>>();

function trackListenerWrapper(channel: string, listener: IpcListener, wrapper: ElectronIpcWrapper): void {
  let byListener = listenerWrappers.get(channel);
  if (!byListener) {
    byListener = new Map();
    listenerWrappers.set(channel, byListener);
  }
  let wrappers = byListener.get(listener);
  if (!wrappers) {
    wrappers = new Set();
    byListener.set(listener, wrappers);
  }
  wrappers.add(wrapper);
}

function untrackListenerWrapper(channel: string, listener: IpcListener, wrapper: ElectronIpcWrapper): void {
  const byListener = listenerWrappers.get(channel);
  if (!byListener) return;
  const wrappers = byListener.get(listener);
  if (!wrappers) return;
  wrappers.delete(wrapper);
  if (wrappers.size === 0) {
    byListener.delete(listener);
  }
  if (byListener.size === 0) {
    listenerWrappers.delete(channel);
  }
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
  ipcOn: (channel: string, listener: IpcListener): (() => void) => {
    const wrapper: ElectronIpcWrapper = (_event, ...args) => listener(...args);
    trackListenerWrapper(channel, listener, wrapper);
    ipcRenderer.on(channel, wrapper);
    return () => {
      ipcRenderer.removeListener(channel, wrapper);
      untrackListenerWrapper(channel, listener, wrapper);
    };
  },
  ipcOff: (channel: string, listener: IpcListener): void => {
    const byListener = listenerWrappers.get(channel);
    const wrappers = byListener?.get(listener);
    if (!wrappers) return;
    for (const wrapper of [...wrappers]) {
      ipcRenderer.removeListener(channel, wrapper);
      untrackListenerWrapper(channel, listener, wrapper);
    }
  },
};

contextBridge.exposeInMainWorld('zavorthDesktop', desktopApi);
