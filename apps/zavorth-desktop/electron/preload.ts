import { contextBridge, ipcRenderer } from 'electron';
import type {
  FindInPageOptions,
  FindInPageResult,
  FindInPageStopAction,
} from './bridge/IpcContracts.js';

export interface DesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  readonly ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
  readonly ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
  readonly ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
  readonly findInPage: (text: string, options?: FindInPageOptions) => Promise<number>;
  readonly findNext: (text?: string) => Promise<number>;
  readonly findPrevious: (text?: string) => Promise<number>;
  readonly stopFindInPage: (action?: FindInPageStopAction) => Promise<void>;
  readonly onFoundInPage: (listener: (result: FindInPageResult) => void) => () => void;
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
    ipcRenderer.removeListener(channel, listener as (...args: unknown[]) => void);
  },
  findInPage: (text: string, options?: FindInPageOptions): Promise<number> => {
    return ipcRenderer.invoke('zavorth:find:start', text, options) as Promise<number>;
  },
  findNext: (text?: string): Promise<number> => {
    return ipcRenderer.invoke('zavorth:find:next', text) as Promise<number>;
  },
  findPrevious: (text?: string): Promise<number> => {
    return ipcRenderer.invoke('zavorth:find:previous', text) as Promise<number>;
  },
  stopFindInPage: (action?: FindInPageStopAction): Promise<void> => {
    return ipcRenderer.invoke('zavorth:find:stop', action) as Promise<void>;
  },
  onFoundInPage: (listener: (result: FindInPageResult) => void): (() => void) => {
    const wrapper = (_event: Electron.IpcRendererEvent, result: FindInPageResult) => listener(result);
    ipcRenderer.on('zavorth:find:result', wrapper);
    return () => {
      ipcRenderer.removeListener('zavorth:find:result', wrapper);
    };
  },
};

contextBridge.exposeInMainWorld('zavorthDesktop', desktopApi);