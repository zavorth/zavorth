import { contextBridge, ipcRenderer } from 'electron';
import {
  CRON_IPC_CHANNELS,
  GATEWAY_IPC_CHANNELS,
  IPC_CHANNELS,
  SECRET_IPC_CHANNELS,
  SURFACE_IPC_CHANNELS,
  type FindInPageOptions,
  type FindInPageResult,
  type FindInPageStopAction,
  type QuickEntryHostStatus,
} from '../src/core/contracts/IpcContracts.js';

export interface CompanionAttachmentPayload {
  readonly id: string;
  readonly name: string;
  readonly thumbnailDataUrl?: string;
  readonly byteSize?: number;
  readonly mimeType?: string;
  readonly dataUrl?: string;
  readonly captureId?: string;
  readonly kind?: 'image' | 'audio' | 'video' | 'file';
  readonly durationMs?: number;
  readonly width?: number;
  readonly height?: number;
}

export interface CompanionSettingsPayload {
  readonly enabled: boolean;
  readonly shortcut: string;
  readonly voiceMuted?: boolean;
}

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
    readonly dispatchPrompt: (payload: {
      prompt: string;
      attachmentIds?: string[];
      attachments?: readonly CompanionAttachmentPayload[];
    }) => Promise<{ ok: boolean; error?: string }>;
    readonly reportDispatchResult: (
      requestId: string,
      result: { readonly ok: boolean; readonly error?: string },
    ) => void;
    readonly cancel: () => Promise<{ ok: boolean; error?: string }>;
    readonly captureScreen: () => Promise<unknown>;
    readonly readCapture: (captureId: string) => Promise<{
      ok: boolean;
      data?: {
        dataUrl: string;
        mimeType: string;
        byteSize: number;
        width?: number;
        height?: number;
      };
      error?: string;
    }>;
    readonly getSettings: () => Promise<CompanionSettingsPayload>;
    readonly updateSettings: (patch: Partial<CompanionSettingsPayload>) => Promise<{
      ok: boolean;
      settings: CompanionSettingsPayload;
      registered?: boolean;
      error?: string | null;
    }>;
    readonly setVoiceMuted: (muted: boolean) => Promise<{
      ok: boolean;
      settings?: CompanionSettingsPayload;
      error?: string;
    }>;
    readonly openInZavorth: () => Promise<{ ok: boolean }>;
    readonly pushEvent: (payload: unknown) => void;
    readonly onEvent: (cb: (payload: unknown) => void) => () => void;
    readonly onContext: (cb: (payload: { text: string }) => void) => () => void;
    readonly onCancel: (cb: () => void) => () => void;
    readonly onVoiceMuted: (cb: (payload: { muted: boolean }) => void) => () => void;
    readonly onAction: (
      cb: (payload: {
        requestId?: string;
        prompt: string;
        attachmentIds?: string[];
        attachments?: readonly CompanionAttachmentPayload[];
      }) => void,
    ) => () => void;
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

const WHITELISTED_IPC_CHANNELS = new Set<string>([
  ...Object.values(IPC_CHANNELS),
  ...Object.values(CRON_IPC_CHANNELS),
  ...Object.values(GATEWAY_IPC_CHANNELS),
  ...Object.values(SECRET_IPC_CHANNELS),
  ...Object.values(SURFACE_IPC_CHANNELS),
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
  return (
    (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined) &&
    channel.startsWith('test:')
  );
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
  if (wrappers.size === 0) byListener.delete(listener);
  if (byListener.size === 0) listenerWrappers.delete(channel);
}

const desktopApi: DesktopApi = {
  platform: process.platform,
  version: process.versions.electron,
  skipIntro: process.env.ZAVORTH_SKIP_INTRO === '1',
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
    if (!isAllowedIpcChannel(channel)) return () => {};
    const wrapper: ElectronIpcWrapper = (_event, ...args) => listener(...args);
    trackListenerWrapper(channel, listener, wrapper);
    ipcRenderer.on(channel, wrapper);
    return () => {
      ipcRenderer.removeListener(channel, wrapper);
      untrackListenerWrapper(channel, listener, wrapper);
    };
  },
  ipcOff: (channel: string, listener: IpcListener): void => {
    if (!isAllowedIpcChannel(channel)) return;
    const wrappers = listenerWrappers.get(channel)?.get(listener);
    if (!wrappers) return;
    for (const wrapper of [...wrappers]) {
      ipcRenderer.removeListener(channel, wrapper);
      untrackListenerWrapper(channel, listener, wrapper);
    }
  },
  findInPage: (text: string, options?: FindInPageOptions): Promise<number> =>
    ipcRenderer.invoke(IPC_CHANNELS.FIND_IN_PAGE_START, text, options) as Promise<number>,
  findNext: (text?: string): Promise<number> =>
    ipcRenderer.invoke(IPC_CHANNELS.FIND_IN_PAGE_NEXT, text) as Promise<number>,
  findPrevious: (text?: string): Promise<number> =>
    ipcRenderer.invoke(IPC_CHANNELS.FIND_IN_PAGE_PREVIOUS, text) as Promise<number>,
  stopFindInPage: (action?: FindInPageStopAction): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.FIND_IN_PAGE_STOP, action) as Promise<void>,
  onFoundInPage: (listener: (result: FindInPageResult) => void): (() => void) => {
    const wrapper = (_event: Electron.IpcRendererEvent, result: FindInPageResult) => listener(result);
    ipcRenderer.on(IPC_CHANNELS.FIND_IN_PAGE_RESULT, wrapper);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.FIND_IN_PAGE_RESULT, wrapper);
  },
  requestMicrophoneAccess: () =>
    ipcRenderer.invoke(IPC_CHANNELS.REQUEST_MICROPHONE_ACCESS) as Promise<boolean>,
  island: {
    getMode: () => ipcRenderer.invoke(IPC_CHANNELS.ISLAND_GET_MODE) as Promise<string>,
    setMode: (mode: string) => ipcRenderer.send(IPC_CHANNELS.ISLAND_SET_MODE, mode),
    toggle: () => ipcRenderer.send(IPC_CHANNELS.ISLAND_TOGGLE),
    updateRect: (rect) => ipcRenderer.send(IPC_CHANNELS.ISLAND_UPDATE_RECT, rect),
    sendState: (payload: unknown) => ipcRenderer.send(IPC_CHANNELS.ISLAND_STATE, payload),
    pushState: (payload: unknown) => ipcRenderer.send(IPC_CHANNELS.ISLAND_STATE, payload),
    sendControl: (payload: unknown) => ipcRenderer.send(IPC_CHANNELS.ISLAND_CONTROL, payload),
    onState: (cb) => desktopApi.ipcOn(IPC_CHANNELS.ISLAND_STATE, cb),
    onMode: (cb) => desktopApi.ipcOn(IPC_CHANNELS.ISLAND_MODE, (mode) => cb(String(mode))),
    onHover: (cb) => desktopApi.ipcOn(IPC_CHANNELS.ISLAND_HOVER, (hovered) => cb(Boolean(hovered))),
    onControl: (cb) => desktopApi.ipcOn(IPC_CHANNELS.ISLAND_CONTROL, cb),
    getHotkeys: () => ipcRenderer.invoke(IPC_CHANNELS.ISLAND_HOTKEYS_GET),
    setHotkey: (action: string, accelerator: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.ISLAND_HOTKEYS_SET, { action, accelerator }),
  },
  quickEntry: {
    getSettings: () =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_STATUS) as Promise<QuickEntryHostStatus>,
    setSettings: (patch) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_SET, patch) as Promise<QuickEntryHostStatus>,
    submit: (payload) => ipcRenderer.send(IPC_CHANNELS.QUICK_ENTRY_SUBMIT, payload),
    dismiss: () => ipcRenderer.send(IPC_CHANNELS.QUICK_ENTRY_DISMISS),
    pushState: (payload) => ipcRenderer.send(IPC_CHANNELS.QUICK_ENTRY_STATE, payload),
    onState: (cb) => desktopApi.ipcOn(IPC_CHANNELS.QUICK_ENTRY_STATE, cb as IpcListener),
    onSubmit: (cb) => desktopApi.ipcOn(IPC_CHANNELS.QUICK_ENTRY_SUBMIT, cb as IpcListener),
    onShown: (cb) => desktopApi.ipcOn(IPC_CHANNELS.QUICK_ENTRY_SHOWN, cb as IpcListener),
  },
  companion: {
    summon: (mode?: 'voice' | 'text') => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_SUMMON, { mode }),
    dismiss: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_DISMISS),
    toggle: () => ipcRenderer.send(IPC_CHANNELS.COMPANION_TOGGLE),
    resize: (dim) => ipcRenderer.send(IPC_CHANNELS.COMPANION_RESIZE, dim),
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_GET_STATE) as Promise<{
      visible: boolean;
      bounds: { x: number; y: number; width: number; height: number } | null;
    }>,
    dispatchPrompt: (payload) => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_DISPATCH_PROMPT, payload),
    reportDispatchResult: (requestId, result) =>
      ipcRenderer.send(IPC_CHANNELS.COMPANION_DISPATCH_RESULT, { requestId, result }),
    cancel: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_CANCEL),
    captureScreen: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_CAPTURE_SCREEN),
    readCapture: (captureId) =>
      ipcRenderer.invoke(IPC_CHANNELS.COMPANION_READ_CAPTURE, { captureId }),
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_GET_SETTINGS),
    updateSettings: (patch) => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_UPDATE_SETTINGS, patch),
    setVoiceMuted: (muted) =>
      ipcRenderer.invoke(IPC_CHANNELS.COMPANION_SET_VOICE_MUTED, { muted }),
    openInZavorth: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_OPEN_IN_ZAVORTH),
    pushEvent: (payload) => ipcRenderer.send(IPC_CHANNELS.COMPANION_PUSH_EVENT, payload),
    onEvent: (cb) => desktopApi.ipcOn(IPC_CHANNELS.COMPANION_EVENT, cb as IpcListener),
    onContext: (cb) => desktopApi.ipcOn(IPC_CHANNELS.COMPANION_CONTEXT, cb as IpcListener),
    onCancel: (cb) => desktopApi.ipcOn(IPC_CHANNELS.COMPANION_CANCEL, cb as IpcListener),
    onVoiceMuted: (cb) => desktopApi.ipcOn(IPC_CHANNELS.COMPANION_VOICE_MUTED, cb as IpcListener),
    onAction: (cb) => desktopApi.ipcOn(IPC_CHANNELS.COMPANION_ACTION, cb as IpcListener),
  },
  petOverlay: {
    open: (request: unknown) => ipcRenderer.invoke(IPC_CHANNELS.PET_OVERLAY_OPEN, request) as Promise<{
      ok: boolean;
      bounds?: { x: number; y: number; width: number; height: number };
    }>,
    close: () => ipcRenderer.invoke(IPC_CHANNELS.PET_OVERLAY_CLOSE) as Promise<{ ok: boolean }>,
    setBounds: (bounds) => ipcRenderer.send(IPC_CHANNELS.PET_OVERLAY_SET_BOUNDS, bounds),
    setIgnoreMouse: (ignore: boolean) => ipcRenderer.send(IPC_CHANNELS.PET_OVERLAY_IGNORE_MOUSE, ignore),
    setFocusable: (focusable: boolean) => ipcRenderer.send(IPC_CHANNELS.PET_OVERLAY_SET_FOCUSABLE, focusable),
    pushState: (payload: unknown) => ipcRenderer.send(IPC_CHANNELS.PET_OVERLAY_STATE, payload),
    control: (payload: unknown) => ipcRenderer.send(IPC_CHANNELS.PET_OVERLAY_CONTROL, payload),
    onState: (cb) => desktopApi.ipcOn(IPC_CHANNELS.PET_OVERLAY_STATE, cb as IpcListener),
    onControl: (cb) => desktopApi.ipcOn(IPC_CHANNELS.PET_OVERLAY_CONTROL, cb as IpcListener),
  },
  introReveal: {
    open: (payload) => ipcRenderer.invoke(IPC_CHANNELS.INTRO_REVEAL_OPEN, payload) as Promise<{ ok: boolean }>,
    close: (payload) => ipcRenderer.invoke(IPC_CHANNELS.INTRO_REVEAL_CLOSE, payload) as Promise<{ ok: boolean }>,
    skip: () => ipcRenderer.send(IPC_CHANNELS.INTRO_REVEAL_SKIP),
    ready: () => ipcRenderer.send(IPC_CHANNELS.INTRO_REVEAL_READY),
    onSkip: (cb) => desktopApi.ipcOn(IPC_CHANNELS.INTRO_REVEAL_SKIP, cb as IpcListener),
    onClosed: (cb) => desktopApi.ipcOn(IPC_CHANNELS.INTRO_REVEAL_CLOSED, cb as IpcListener),
  },
  wakeIndicator: {
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.WAKE_INDICATOR_GET) as Promise<'hidden' | 'detected' | 'capturing'>,
    setState: (state) => ipcRenderer.send(IPC_CHANNELS.WAKE_INDICATOR_SET, state),
    onState: (cb) => desktopApi.ipcOn(IPC_CHANNELS.WAKE_INDICATOR_STATE, cb as IpcListener),
  },
  voice: {
    start: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_START),
    stop: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_STOP),
    toggle: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_TOGGLE),
    pushFrame: (bytes: unknown) => ipcRenderer.send(IPC_CHANNELS.VOICE_FRAME, bytes),
    endCapture: () => ipcRenderer.send(IPC_CHANNELS.VOICE_FRAME_END),
    readConsent: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_CONSENT_READ),
    grantConsent: (scope: string) => ipcRenderer.invoke(IPC_CHANNELS.VOICE_CONSENT_GRANT, scope),
    onCommand: (cb) => desktopApi.ipcOn(IPC_CHANNELS.VOICE_COMMAND, cb as IpcListener),
    onEvent: (cb) => desktopApi.ipcOn(IPC_CHANNELS.VOICE_EVENT, cb as IpcListener),
  },
};

contextBridge.exposeInMainWorld('zavorthDesktop', desktopApi);
