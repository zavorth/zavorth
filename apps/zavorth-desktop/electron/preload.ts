import { contextBridge, ipcRenderer } from 'electron';
import { CRON_IPC_CHANNELS, IPC_CHANNELS } from './bridge/IpcContracts.js';

export interface DesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  readonly ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
  readonly ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
  readonly ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
}

const WHITELISTED_IPC_CHANNELS = new Set<string>([
  ...Object.values(IPC_CHANNELS),
  ...Object.values(CRON_IPC_CHANNELS),
  IPC_CHANNELS.WORKSPACE_SEARCH_CONTENT,
]);

const ALLOWED_CHANNEL_PREFIXES = [
  'zavorth:',
  'gateway:',
  'studio:',
  'workspace:',
] as const;

function isAllowedIpcChannel(channel: string): boolean {
  if (typeof channel !== 'string' || !channel.trim()) {
    return false;
  }
  if (WHITELISTED_IPC_CHANNELS.has(channel)) {
    return true;
  }
  if (ALLOWED_CHANNEL_PREFIXES.some((prefix) => channel.startsWith(prefix))) {
    return true;
  }
  if (
    (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined) &&
    channel.startsWith('test:')
  ) {
    return true;
  }
  return false;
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
    if (!isAllowedIpcChannel(channel)) {
      return Promise.reject(new Error(`Blocked IPC invoke channel: ${channel}`));
    }
    return ipcRenderer.invoke(channel, ...args);
  },
  ipcSend: (channel: string, ...args: unknown[]): Promise<void> => {
    if (!isAllowedIpcChannel(channel)) {
      return Promise.reject(new Error(`Blocked IPC send channel: ${channel}`));
    }
    ipcRenderer.send(channel, ...args);
    return Promise.resolve();
  },
  ipcOn: (channel: string, listener: IpcListener): (() => void) => {
    if (!isAllowedIpcChannel(channel)) {
      return () => {};
    }
    const wrapper: ElectronIpcWrapper = (_event, ...args) => listener(...args);
    trackListenerWrapper(channel, listener, wrapper);
    ipcRenderer.on(channel, wrapper);
    return () => {
      ipcRenderer.removeListener(channel, wrapper);
      untrackListenerWrapper(channel, listener, wrapper);
    };
  },
  ipcOff: (channel: string, listener: IpcListener): void => {
    if (!isAllowedIpcChannel(channel)) {
      return;
    }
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
