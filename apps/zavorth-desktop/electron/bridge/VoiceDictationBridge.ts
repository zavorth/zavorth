/**
 * Voice dictation IPC — the channel between the renderer that captures
 * (the island surface owns the microphone) and the main process that
 * drives the dictation host.
 *
 * The new desktop has no in-process dictation runtime composition yet, so
 * the default composer fails closed: the session resolves
 * `provider-unavailable` immediately, the microphone is never opened, and
 * the surface shows the honest unavailable state. When a real runtime
 * composition lands it injects through `compose` and this bridge does not
 * change. Consent likewise has no runtime owner here: reads report no
 * capabilities and grants are refused loudly rather than recorded against
 * a store nobody honors.
 *
 * While a session is live the bridge holds a power-activity token (sleep
 * stops the capture) and mirrors "dictation active" into the window
 * close guard so closing mid-dictation asks first.
 */

import { ipcMain, type BrowserWindow } from 'electron';

import { IPC_CHANNELS } from '../../src/core/contracts/IpcContracts.js';
import type { PowerActivityRefcount } from '../power-activity.js';
import {
  createVoiceDictationHost,
  type VoiceDictationCommand,
  type VoiceDictationComposer,
  type VoiceDictationHost,
  type VoiceDictationPhaseEvent,
} from './VoiceDictationHost.js';

/** A frame bigger than this is refused: a renderer must not flood main. */
export const VOICE_MAX_FRAME_BYTES = 1_048_576;

export interface VoiceDictationConsentCapability {
  readonly scope: string;
  readonly status: 'pending' | 'accepted' | 'revoked';
  readonly updatedAt: string | null;
}

export interface VoiceDictationConsentReadiness {
  readonly capabilities: readonly VoiceDictationConsentCapability[];
}

export interface VoiceDictationConsentService {
  read: () => VoiceDictationConsentReadiness;
  grant: (scope: string) => VoiceDictationConsentReadiness;
}

/** Fail-closed composer used until a real dictation runtime is composed. */
export const unavailableVoiceComposer: VoiceDictationComposer = () => ({
  pushFrame: () => undefined,
  endCapture: () => undefined,
  run: async () => ({
    status: 'provider-unavailable',
    transcript: null,
    error: 'Voice dictation is not available in this build yet.',
    pendingConsentScopes: [],
  }),
});

/** Consent with no runtime owner: reads empty, grants refused loudly. */
export const unavailableVoiceConsent: VoiceDictationConsentService = {
  read: () => ({ capabilities: [] }),
  grant: () => {
    throw new Error('Voice dictation consent is unavailable in this build yet.');
  },
};

export interface VoiceDictationBridgeDeps {
  /** The window that captures the microphone and shows the phases. */
  readonly getVoiceWindow: () => BrowserWindow | null;
  /** Optional close-guard mirror: true while a dictation session is live. */
  readonly setDictationActive?: (active: boolean) => void;
  /** Power refcount held for the session; sleep stops the capture. */
  readonly powerActivity?: PowerActivityRefcount;
  /** Real runtime composition when one exists; defaults to fail-closed. */
  readonly compose?: VoiceDictationComposer;
  /** Real consent owner when one exists; defaults to fail-closed. */
  readonly createConsent?: () => VoiceDictationConsentService;
  readonly log?: (message: string) => void;
}

export interface VoiceDictationBridgeHandle {
  readonly host: VoiceDictationHost;
  readonly cleanup: () => void;
}

export function registerVoiceDictationBridge(deps: VoiceDictationBridgeDeps): VoiceDictationBridgeHandle {
  const log = deps.log ?? (() => undefined);
  const compose = deps.compose ?? unavailableVoiceComposer;
  const createConsent = deps.createConsent ?? (() => unavailableVoiceConsent);
  let host: VoiceDictationHost | null = null;
  let releasePowerToken: (() => void) | null = null;

  const releaseActivity = (): void => {
    releasePowerToken?.();
    releasePowerToken = null;
    deps.setDictationActive?.(false);
  };

  const publish = (event: VoiceDictationPhaseEvent): void => {
    const window = deps.getVoiceWindow();

    if (event.phase === 'listening') {
      deps.setDictationActive?.(true);
    }
    if (event.phase === 'result') {
      releaseActivity();
    }

    if (!window || window.isDestroyed()) {
      return;
    }

    try {
      window.webContents.send(IPC_CHANNELS.VOICE_EVENT, event);
      if (event.phase === 'listening') {
        window.webContents.send(IPC_CHANNELS.VOICE_COMMAND, 'start' satisfies VoiceDictationCommand);
      }
      if (event.phase === 'capture-ended' || event.phase === 'result') {
        // The microphone is released at capture-end, not after transcription;
        // `result` is the terminal safety net for failures before capture.
        window.webContents.send(IPC_CHANNELS.VOICE_COMMAND, 'stop' satisfies VoiceDictationCommand);
      }
    } catch (error: unknown) {
      log(`Voice dictation could not reach the voice window: ${describe(error)}`);
    }
  };

  const ensureHost = (): VoiceDictationHost => {
    if (!host) {
      host = createVoiceDictationHost({ compose, onEvent: publish, log });
    }
    return host;
  };

  const stopSleepUnsubscribe = deps.powerActivity?.onSleep(() => {
    try {
      host?.stop();
    } catch {
      void 0;
    }
    releaseActivity();
  });

  const handleStart = (): boolean => {
    const started = ensureHost().start();

    if (started && deps.powerActivity && !releasePowerToken) {
      releasePowerToken = deps.powerActivity.acquire('voice-dictation');
    }

    return started;
  };

  const handleStop = (): boolean => {
    ensureHost().stop();
    return true;
  };

  const handleToggle = (): boolean => {
    const active = ensureHost();
    const result = active.toggle();

    if (result && deps.powerActivity && !releasePowerToken) {
      releasePowerToken = deps.powerActivity.acquire('voice-dictation');
    }

    return result;
  };

  const handleFrame = (_event: unknown, bytes: unknown): void => {
    const frame = toFrame(bytes);
    if (!frame) {
      return;
    }
    ensureHost().pushFrame(frame);
  };

  const handleFrameEnd = (): void => {
    ensureHost().endCapture();
  };

  const handleConsentRead = (): VoiceDictationConsentReadiness => createConsent().read();

  const handleConsentGrant = (_event: unknown, scope: unknown): VoiceDictationConsentReadiness => {
    if (typeof scope !== 'string' || scope.length === 0) {
      throw new Error('A voice consent grant needs the capability it grants.');
    }
    return createConsent().grant(scope);
  };

  ipcMain.handle(IPC_CHANNELS.VOICE_START, handleStart);
  ipcMain.handle(IPC_CHANNELS.VOICE_STOP, handleStop);
  ipcMain.handle(IPC_CHANNELS.VOICE_TOGGLE, handleToggle);
  ipcMain.on(IPC_CHANNELS.VOICE_FRAME, handleFrame);
  ipcMain.on(IPC_CHANNELS.VOICE_FRAME_END, handleFrameEnd);
  ipcMain.handle(IPC_CHANNELS.VOICE_CONSENT_READ, handleConsentRead);
  ipcMain.handle(IPC_CHANNELS.VOICE_CONSENT_GRANT, handleConsentGrant);

  return {
    host: ensureHost(),
    cleanup: () => {
      stopSleepUnsubscribe?.();
      try {
        host?.stop();
      } catch {
        void 0;
      }
      releaseActivity();
      ipcMain.removeHandler(IPC_CHANNELS.VOICE_START);
      ipcMain.removeHandler(IPC_CHANNELS.VOICE_STOP);
      ipcMain.removeHandler(IPC_CHANNELS.VOICE_TOGGLE);
      ipcMain.removeHandler(IPC_CHANNELS.VOICE_CONSENT_READ);
      ipcMain.removeHandler(IPC_CHANNELS.VOICE_CONSENT_GRANT);
      ipcMain.removeListener(IPC_CHANNELS.VOICE_FRAME, handleFrame);
      ipcMain.removeListener(IPC_CHANNELS.VOICE_FRAME_END, handleFrameEnd);
    },
  };
}

const toFrame = (bytes: unknown): Uint8Array | null => {
  if (bytes instanceof Uint8Array) {
    return bytes.byteLength > 0 && bytes.byteLength <= VOICE_MAX_FRAME_BYTES ? bytes : null;
  }
  if (Array.isArray(bytes)) {
    const frame = Uint8Array.from(bytes as number[]);
    return frame.byteLength > 0 && frame.byteLength <= VOICE_MAX_FRAME_BYTES ? frame : null;
  }
  return null;
};

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));
