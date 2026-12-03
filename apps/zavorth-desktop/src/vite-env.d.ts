/// <reference types="vite/client" />

import type {
  FindInPageOptions,
  FindInPageResult,
  FindInPageStopAction,
} from '@zavorth/core';

declare global {
  interface ZavorthDesktopApi {
    readonly platform: string;
    readonly version: string;
    readonly ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
    readonly ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
    readonly ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
    readonly ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
    readonly findInPage?: (text: string, options?: FindInPageOptions) => Promise<number>;
    readonly findNext?: (text?: string) => Promise<number>;
    readonly findPrevious?: (text?: string) => Promise<number>;
    readonly stopFindInPage?: (action?: FindInPageStopAction) => Promise<void>;
    readonly onFoundInPage?: (listener: (result: FindInPageResult) => void) => () => void;
  }

  interface Window {
    zavorthDesktop?: ZavorthDesktopApi;
  }
}
