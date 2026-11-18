/// <reference types="vite/client" />

import type {
  FindInPageOptions,
  FindInPageResult,
  FindInPageStopAction,
} from '../electron/bridge/IpcContracts.js';

declare global {
  interface Window {
    zavorthDesktop?: {
      platform: string;
      version: string;
      sendIpc: (channel: string, payload: unknown) => Promise<unknown>;
      onIpc: (channel: string, callback: (payload: unknown) => void) => () => void;
      findInPage?: (text: string, options?: FindInPageOptions) => Promise<number>;
      findNext?: (text?: string) => Promise<number>;
      findPrevious?: (text?: string) => Promise<number>;
      stopFindInPage?: (action?: FindInPageStopAction) => Promise<void>;
      onFoundInPage?: (listener: (result: FindInPageResult) => void) => () => void;
    };
  }
}
