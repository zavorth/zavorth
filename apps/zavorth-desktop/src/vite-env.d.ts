/// <reference types="vite/client" />
import type { FindInPageResult, FindInPageStopAction } from '@zavorth/core';

interface ZavorthIslandApi {
  readonly sendControl: (payload: Record<string, unknown>) => void;
  readonly setMode: (mode: 'panel' | 'strip') => void;
  readonly updateRect: (rect: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }) => void;
}

interface ZavorthVoiceApi {
  readonly grantConsent?: (scope: string) => Promise<unknown>;
}

interface ZavorthDesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  readonly ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
  readonly ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
  readonly ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
  readonly island?: ZavorthIslandApi;
  readonly voice?: ZavorthVoiceApi;
  readonly findInPage?: (query: string) => Promise<number> | number;
  readonly findNext?: (query: string) => Promise<number> | number;
  readonly findPrevious?: (query: string) => Promise<number> | number;
  readonly stopFindInPage?: (action: FindInPageStopAction) => Promise<void> | void;
  readonly onFoundInPage?: (listener: (result: FindInPageResult) => void) => () => void;
}

interface Window {
  zavorthDesktop?: ZavorthDesktopApi;
}
