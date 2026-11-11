import { contextBridge, ipcRenderer } from 'electron';

import {
  IPC_CHANNELS,
  type IslandHotkeyAction,
  type IslandHotkeysState,
  type IslandHotkeySetResult,
  type VoiceConsentReadiness,
  type VoiceDictationCommand,
  type VoiceDictationPhaseEvent,
} from './bridge/IpcContracts.js';

export interface DesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly sendIpc: (channel: string, payload: unknown) => Promise<unknown>;
  readonly onIpc: (channel: string, callback: (payload: unknown) => void) => () => void;
  /**
   * The voice dictation.
   *
   * The renderer owns the microphone and the main process owns the decision:
   * the renderer sends frames and receives phases, and it never decides
   * anything about the dictation itself.
   */
  readonly voice: {
    /** Opens a capture. */
    start: () => Promise<boolean>;
    /** Ends the capture of the open session. */
    stop: () => Promise<boolean>;
    /** Opens the capture, or ends the one that is open. */
    toggle: () => Promise<boolean>;
    /** Delivers one captured frame of raw PCM. */
    pushFrame: (bytes: Uint8Array) => void;
    /** Announces that no more frames will arrive. */
    endCapture: () => void;
    /** Subscribes to the phases of the dictation. */
    onEvent: (callback: (event: VoiceDictationPhaseEvent) => void) => () => void;
    /** Subscribes to the commands about the microphone. */
    onCommand: (callback: (command: VoiceDictationCommand) => void) => () => void;
    /** What the operator granted, capability by capability. */
    readConsent: () => Promise<VoiceConsentReadiness>;
    /** Grants one capability. */
    grantConsent: (scope: string) => Promise<VoiceConsentReadiness>;
  };
  /** The global shortcuts of the island. */
  readonly islandHotkeys: {
    /** The live truth of the registry. */
    get: () => Promise<IslandHotkeysState>;
    /** Sets a new override for one action. */
    set: (action: IslandHotkeyAction, combo: string) => Promise<IslandHotkeySetResult>;
  };
}

const desktopApi: DesktopApi = {
  platform: process.platform,
  version: process.versions.electron,
  sendIpc: (channel: string, payload: unknown): Promise<unknown> => {
    return ipcRenderer.invoke(channel, payload);
  },
  onIpc: (channel: string, callback: (payload: unknown) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on(channel, handler);
    return () => {
      ipcRenderer.removeListener(channel, handler);
    };
  },
  voice: {
    start: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_START),
    stop: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_STOP),
    toggle: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_TOGGLE),
    pushFrame: (bytes: Uint8Array) => ipcRenderer.send(IPC_CHANNELS.VOICE_FRAME, bytes),
    endCapture: () => ipcRenderer.send(IPC_CHANNELS.VOICE_FRAME_END),
    onEvent: (callback: (event: VoiceDictationPhaseEvent) => void): (() => void) => {
      const handler = (_event: Electron.IpcRendererEvent, data: unknown) =>
        callback(data as VoiceDictationPhaseEvent);
      ipcRenderer.on(IPC_CHANNELS.VOICE_EVENT, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.VOICE_EVENT, handler);
      };
    },
    onCommand: (callback: (command: VoiceDictationCommand) => void): (() => void) => {
      const handler = (_event: Electron.IpcRendererEvent, data: unknown) =>
        callback(data as VoiceDictationCommand);
      ipcRenderer.on(IPC_CHANNELS.VOICE_COMMAND, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.VOICE_COMMAND, handler);
      };
    },
    readConsent: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_CONSENT_READ),
    grantConsent: (scope: string) => ipcRenderer.invoke(IPC_CHANNELS.VOICE_CONSENT_GRANT, scope),
  },
  islandHotkeys: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.ISLAND_HOTKEYS_GET),
    set: (action: IslandHotkeyAction, combo: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ISLAND_HOTKEYS_SET, { action, combo }),
  },
};

contextBridge.exposeInMainWorld('zavorthDesktop', desktopApi);
