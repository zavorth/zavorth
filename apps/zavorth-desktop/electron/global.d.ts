// Global type declarations for Electron main process
// These types are defined in preload.ts and exposed via contextBridge

interface ZavorthDesktopApi {
  readonly platform: string;
  readonly version: string;
  ipcInvoke(channel: string, ...args: unknown[]): Promise<unknown>;
  ipcSend(channel: string, ...args: unknown[]): Promise<void>;
  ipcOn(channel: string, listener: (...args: unknown[]) => void): () => void;
  ipcOff(channel: string, listener: (...args: unknown[]) => void): void;
}

declare global {
  interface Window {
    zavorthDesktop?: ZavorthDesktopApi;
  }
}