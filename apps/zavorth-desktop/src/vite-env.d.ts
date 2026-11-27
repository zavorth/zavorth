/// <reference types="vite/client" />

import type {
  FindInPageOptions,
  FindInPageResult,
  FindInPageStopAction,
} from '@zavorth/core';

declare global {
  interface Window {
    zavorthDesktop?: {
      platform: string;
      version: string;
      ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
      ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
      ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
      ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
      findInPage?: (text: string, options?: FindInPageOptions) => Promise<number>;
      findNext?: (text?: string) => Promise<number>;
      findPrevious?: (text?: string) => Promise<number>;
      stopFindInPage?: (action?: FindInPageStopAction) => Promise<void>;
      onFoundInPage?: (listener: (result: FindInPageResult) => void) => () => void;
    };
  }
}
