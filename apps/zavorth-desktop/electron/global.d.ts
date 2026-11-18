// Global type declarations for Electron main process
// These types are defined in preload.ts and exposed via contextBridge

import type {
  FindInPageOptions,
  FindInPageResult,
  FindInPageStopAction,
} from './bridge/IpcContracts.js';

interface ZavorthDesktopApi {
  readonly platform: string;
  readonly version: string;
  ipcInvoke(channel: string, ...args: unknown[]): Promise<unknown>;
  ipcSend(channel: string, ...args: unknown[]): Promise<void>;
  ipcOn(channel: string, listener: (...args: unknown[]) => void): () => void;
  ipcOff(channel: string, listener: (...args: unknown[]) => void): void;
  findInPage(text: string, options?: FindInPageOptions): Promise<number>;
  findNext(text?: string): Promise<number>;
  findPrevious(text?: string): Promise<number>;
  stopFindInPage(action?: FindInPageStopAction): Promise<void>;
  onFoundInPage(listener: (result: FindInPageResult) => void): () => void;
}

declare global {
  interface Window {
    zavorthDesktop?: ZavorthDesktopApi;
  }
}