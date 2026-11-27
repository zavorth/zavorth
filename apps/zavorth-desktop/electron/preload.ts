import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  type FindInPageOptions,
  type FindInPageResult,
  type FindInPageStopAction,
  type QuickEntryHostStatus,
} from './bridge/IpcContracts.js';

type IpcListener = (...args: unknown[]) => void;
type ElectronIpcWrapper = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => void;

const listenerWrappers = new WeakMap<IpcListener, Map<string, ElectronIpcWrapper>>();

export interface DesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly skipIntro?: boolean;
  readonly ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  readonly ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
  readonly ipcOn: (channel: string, listener: IpcListener) => () => void;
  readonly ipcOff: (channel: string, listener: IpcListener) => void;
  readonly findInPage: (text: string, options?: FindInPageOptions) => Promise<number>;
  readonly findNext: (text?: string) => Promise<number>;
  readonly findPrevious: (text?: string) => Promise<number>;
  readonly stopFindInPage: (action?: FindInPageStopAction) => Promise<void>;
  readonly onFoundInPage: (listener: (result: FindInPageResult) => void) => () => void;
  readonly requestMicrophoneAccess: () => Promise<boolean>;
  readonly island: {
    readonly getMode: () => Promise<string>;
    readonly setMode: (mode: string) => void;
    readonly toggle: () => void;
    readonly updateRect: (rect: { x: number; y: number; w: number; h: number }) => void;
    readonly sendState: (payload: unknown) => void;
    readonly pushState: (payload: unknown) => void;
    readonly sendControl: (payload: unknown) => void;
    readonly onState: (cb: (payload: unknown) => void) => () => void;
    readonly onMode: (cb: (mode: string) => void) => () => void;
    readonly onHover: (cb: (hovered: boolean) => void) => () => void;
    readonly onControl: (cb: (payload: unknown) => void) => () => void;
    readonly getHotkeys: () => Promise<unknown>;
    readonly setHotkey: (action: string, accelerator: string | null) => Promise<unknown>;
  };
  readonly quickEntry: {
    readonly getSettings: () => Promise<QuickEntryHostStatus>;
    readonly setSettings: (patch: { enabled?: boolean; shortcut?: string }) => Promise<QuickEntryHostStatus>;
    readonly submit: (payload: { text: string; target: string }) => void;
    readonly dismiss: () => void;
    readonly pushState: (payload: { connected: boolean; sessions: readonly { id: string; title: string }[] }) => void;
    readonly onState: (cb: (payload: { connected: boolean; sessions: readonly { id: string; title: string }[] }) => void) => () => void;
    readonly onSubmit: (cb: (payload: unknown) => void) => () => void;
    readonly onShown: (cb: () => void) => () => void;
  };
  readonly companion: {
    readonly summon: (mode?: 'voice' | 'text') => Promise<unknown>;
    readonly dismiss: () => Promise<unknown>;
    readonly toggle: () => void;
    readonly resize: (dim: { width: number; height: number }) => void;
    readonly getState: () => Promise<{ visible: boolean; bounds: { x: number; y: number; width: number; height: number } | null }>;
    readonly dispatchPrompt: (payload: { prompt: string; attachmentIds?: string[] }) => Promise<unknown>;
    readonly captureScreen: () => Promise<unknown>;
    readonly onEvent: (cb: (payload: unknown) => void) => () => void;
    readonly onAction: (cb: (payload: { prompt: string; attachmentIds?: string[] }) => void) => () => void;
  };
  readonly petOverlay: {
    readonly open: (request: unknown) => Promise<{ ok: boolean; bounds?: { x: number; y: number; width: number; height: number } }>;
    readonly close: () => Promise<{ ok: boolean }>;
    readonly setBounds: (bounds: { x: number; y: number; width: number; height: number }) => void;
    readonly setIgnoreMouse: (ignore: boolean) => void;
    readonly setFocusable: (focusable: boolean) => void;
    readonly pushState: (payload: unknown) => void;
    readonly control: (payload: unknown) => void;
    readonly onState: (cb: (payload: unknown) => void) => () => void;
    readonly onControl: (cb: (payload: unknown) => void) => () => void;
  };
  readonly introReveal: {
    readonly open: (payload?: { hideMain?: boolean }) => Promise<{ ok: boolean }>;
    readonly close: (payload?: { showMain?: boolean }) => Promise<{ ok: boolean }>;
    readonly skip: () => void;
    readonly ready: () => void;
    readonly onSkip: (cb: () => void) => () => void;
    readonly onClosed: (cb: () => void) => () => void;
  };
  readonly wakeIndicator: {
    readonly getState: () => Promise<'hidden' | 'detected' | 'capturing'>;
    readonly setState: (state: 'hidden' | 'detected' | 'capturing') => void;
    readonly onState: (cb: (state: 'hidden' | 'detected' | 'capturing') => void) => () => void;
  };
  readonly voice: {
    readonly start: () => Promise<unknown>;
    readonly stop: () => Promise<unknown>;
    readonly toggle: () => Promise<unknown>;
    readonly pushFrame: (bytes: unknown) => void;
    readonly endCapture: () => void;
    readonly readConsent: () => Promise<unknown>;
    readonly grantConsent: (scope: string) => Promise<unknown>;
    readonly onCommand: (cb: (command: 'start' | 'stop') => void) => () => void;
    readonly onEvent: (cb: (event: unknown) => void) => () => void;
  };
}

const desktopApi: DesktopApi = {
  platform: process.platform,
  version: process.versions.electron,
  skipIntro: process.env.ZAVORTH_SKIP_INTRO === '1',
  ipcInvoke: (channel: string, ...args: unknown[]): Promise<unknown> => {
    return ipcRenderer.invoke(channel, ...args);
  },
  ipcSend: (channel: string, ...args: unknown[]): Promise<void> => {
    ipcRenderer.send(channel, ...args);
    return Promise.resolve();
  },
  ipcOn: (channel: string, listener: IpcListener): (() => void) => {
    const wrapper: ElectronIpcWrapper = (_event, ...args) => listener(...args);
    let channelMap = listenerWrappers.get(listener);
    if (!channelMap) {
      channelMap = new Map();
      listenerWrappers.set(listener, channelMap);
    }
    channelMap.set(channel, wrapper);
    ipcRenderer.on(channel, wrapper);
    return () => {
      ipcRenderer.removeListener(channel, wrapper);
      channelMap?.delete(channel);
    };
  },
  ipcOff: (channel: string, listener: IpcListener): void => {
    const channelMap = listenerWrappers.get(listener);
    const wrapper = channelMap?.get(channel);
    if (wrapper) {
      ipcRenderer.removeListener(channel, wrapper);
      channelMap?.delete(channel);
      return;
    }
    ipcRenderer.removeListener(channel, listener as ElectronIpcWrapper);
  },
  findInPage: (text: string, options?: FindInPageOptions): Promise<number> => {
    return ipcRenderer.invoke(IPC_CHANNELS.FIND_IN_PAGE_START, text, options) as Promise<number>;
  },
  findNext: (text?: string): Promise<number> => {
    return ipcRenderer.invoke(IPC_CHANNELS.FIND_IN_PAGE_NEXT, text) as Promise<number>;
  },
  findPrevious: (text?: string): Promise<number> => {
    return ipcRenderer.invoke(IPC_CHANNELS.FIND_IN_PAGE_PREVIOUS, text) as Promise<number>;
  },
  stopFindInPage: (action?: FindInPageStopAction): Promise<void> => {
    return ipcRenderer.invoke(IPC_CHANNELS.FIND_IN_PAGE_STOP, action) as Promise<void>;
  },
  onFoundInPage: (listener: (result: FindInPageResult) => void): (() => void) => {
    const wrapper = (_event: Electron.IpcRendererEvent, result: FindInPageResult) => listener(result);
    ipcRenderer.on(IPC_CHANNELS.FIND_IN_PAGE_RESULT, wrapper);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.FIND_IN_PAGE_RESULT, wrapper);
    };
  },
  requestMicrophoneAccess: () =>
    ipcRenderer.invoke('zavorth:requestMicrophoneAccess') as Promise<boolean>,
  island: {
    getMode: () => ipcRenderer.invoke('zavorth:island:get-mode') as Promise<string>,
    setMode: (mode: string) => ipcRenderer.send('zavorth:island:set-mode', mode),
    toggle: () => ipcRenderer.send('zavorth:island:toggle'),
    updateRect: (rect: { x: number; y: number; w: number; h: number }) =>
      ipcRenderer.send('zavorth:island:update-rect', rect),
    sendState: (payload: unknown) => ipcRenderer.send('zavorth:island:state', payload),
    pushState: (payload: unknown) => ipcRenderer.send('zavorth:island:state', payload),
    sendControl: (payload: unknown) => ipcRenderer.send('zavorth:island:control', payload),
    onState: (cb: (payload: unknown) => void) => desktopApi.ipcOn('zavorth:island:state', cb),
    onMode: (cb: (mode: string) => void) =>
      desktopApi.ipcOn('zavorth:island:mode', (m) => cb(String(m))),
    onHover: (cb: (hovered: boolean) => void) =>
      desktopApi.ipcOn('zavorth:island:hover', (h) => cb(Boolean(h))),
    onControl: (cb: (payload: unknown) => void) => desktopApi.ipcOn('zavorth:island:control', cb),
    getHotkeys: () => ipcRenderer.invoke('zavorth:island:hotkeys:get'),
    setHotkey: (action: string, accelerator: string | null) =>
      ipcRenderer.invoke('zavorth:island:hotkeys:set', { action, accelerator }),
  },
  quickEntry: {
    getSettings: () =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_STATUS) as Promise<QuickEntryHostStatus>,
    setSettings: (patch: { enabled?: boolean; shortcut?: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_SET, patch) as Promise<QuickEntryHostStatus>,
    submit: (payload: { text: string; target: string }) =>
      ipcRenderer.send('zavorth:quick-entry:submit', payload),
    dismiss: () => ipcRenderer.send('zavorth:quick-entry:dismiss'),
    pushState: (payload: { connected: boolean; sessions: readonly { id: string; title: string }[] }) =>
      ipcRenderer.send('zavorth:quick-entry:state', payload),
    onState: (cb) => desktopApi.ipcOn('zavorth:quick-entry:state', cb as IpcListener),
    onSubmit: (cb) => desktopApi.ipcOn('zavorth:quick-entry:submit', cb as IpcListener),
    onShown: (cb) => desktopApi.ipcOn('zavorth:quick-entry:shown', cb as IpcListener),
  },
  companion: {
    summon: (mode?: 'voice' | 'text') => ipcRenderer.invoke('zavorth:companion:summon', { mode }),
    dismiss: () => ipcRenderer.invoke('zavorth:companion:dismiss'),
    toggle: () => ipcRenderer.send('zavorth:companion:toggle'),
    resize: (dim: { width: number; height: number }) =>
      ipcRenderer.send('zavorth:companion:resize', dim),
    getState: () =>
      ipcRenderer.invoke('zavorth:companion:get-state') as Promise<{
        visible: boolean;
        bounds: { x: number; y: number; width: number; height: number } | null;
      }>,
    dispatchPrompt: (payload: { prompt: string; attachmentIds?: string[] }) =>
      ipcRenderer.invoke('zavorth:companion:dispatch-prompt', payload),
    captureScreen: () => ipcRenderer.invoke('zavorth:companion:capture-screen'),
    onEvent: (cb) => desktopApi.ipcOn('zavorth:companion:event', cb as IpcListener),
    onAction: (cb) => desktopApi.ipcOn('zavorth:companion:action', cb as IpcListener),
  },
  petOverlay: {
    open: (request: unknown) =>
      ipcRenderer.invoke('zavorth:pet-overlay:open', request) as Promise<{
        ok: boolean;
        bounds?: { x: number; y: number; width: number; height: number };
      }>,
    close: () => ipcRenderer.invoke('zavorth:pet-overlay:close') as Promise<{ ok: boolean }>,
    setBounds: (bounds: { x: number; y: number; width: number; height: number }) =>
      ipcRenderer.send('zavorth:pet-overlay:set-bounds', bounds),
    setIgnoreMouse: (ignore: boolean) =>
      ipcRenderer.send('zavorth:pet-overlay:ignore-mouse', ignore),
    setFocusable: (focusable: boolean) =>
      ipcRenderer.send('zavorth:pet-overlay:set-focusable', focusable),
    pushState: (payload: unknown) => ipcRenderer.send('zavorth:pet-overlay:state', payload),
    control: (payload: unknown) => ipcRenderer.send('zavorth:pet-overlay:control', payload),
    onState: (cb) => desktopApi.ipcOn('zavorth:pet-overlay:state', cb as IpcListener),
    onControl: (cb) => desktopApi.ipcOn('zavorth:pet-overlay:control', cb as IpcListener),
  },
  introReveal: {
    open: (payload?: { hideMain?: boolean }) =>
      ipcRenderer.invoke('zavorth:intro-reveal:open', payload) as Promise<{ ok: boolean }>,
    close: (payload?: { showMain?: boolean }) =>
      ipcRenderer.invoke('zavorth:intro-reveal:close', payload) as Promise<{ ok: boolean }>,
    skip: () => ipcRenderer.send('zavorth:intro-reveal:skip'),
    ready: () => ipcRenderer.send('zavorth:intro-reveal:ready'),
    onSkip: (cb) => desktopApi.ipcOn('zavorth:intro-reveal:skip', cb as IpcListener),
    onClosed: (cb) => desktopApi.ipcOn('zavorth:intro-reveal:closed', cb as IpcListener),
  },
  wakeIndicator: {
    getState: () =>
      ipcRenderer.invoke('zavorth:wake-indicator:get') as Promise<
        'hidden' | 'detected' | 'capturing'
      >,
    setState: (state: 'hidden' | 'detected' | 'capturing') =>
      ipcRenderer.send('zavorth:wake-indicator:set', state),
    onState: (cb) => desktopApi.ipcOn('zavorth:wake-indicator:state', cb as IpcListener),
  },
  voice: {
    start: () => ipcRenderer.invoke('zavorth:voice:start'),
    stop: () => ipcRenderer.invoke('zavorth:voice:stop'),
    toggle: () => ipcRenderer.invoke('zavorth:voice:toggle'),
    pushFrame: (bytes: unknown) => ipcRenderer.send('zavorth:voice:frame', bytes),
    endCapture: () => ipcRenderer.send('zavorth:voice:frame-end'),
    readConsent: () => ipcRenderer.invoke('zavorth:voice:consent:read'),
    grantConsent: (scope: string) => ipcRenderer.invoke('zavorth:voice:consent:grant', scope),
    onCommand: (cb) => desktopApi.ipcOn('zavorth:voice:command', cb as IpcListener),
    onEvent: (cb) => desktopApi.ipcOn('zavorth:voice:event', cb as IpcListener),
  },
};

contextBridge.exposeInMainWorld('zavorthDesktop', desktopApi);
