/**
 * Voice dictation IPC — the channel between the renderer that captures and
 * the main process that decides.
 *
 * The renderer owns the microphone (the browser is the only place a
 * microphone can be opened) and the main process owns the decision. The
 * channel is narrow on purpose: the renderer sends frames and commands, and
 * receives phases. It never receives the decision and never decides.
 */

import { ipcMain, type BrowserWindow } from 'electron';

import type {
  VoiceDictationCommand,
  VoiceDictationHost,
  VoiceDictationPhaseEvent,
} from './voice-dictation-host.js';
import type { VoiceDictationConsentService } from './voice-dictation-consent.js';

export type { VoiceDictationCommand };

/** Every channel of the dictation, in one place. */
export const VOICE_DICTATION_CHANNELS = {
  /** The renderer asks for a capture. */
  start: 'zavorth:voice:start',
  /** The renderer asks to end the capture. */
  stop: 'zavorth:voice:stop',
  /** The renderer asks to alternate the capture. */
  toggle: 'zavorth:voice:toggle',
  /** One captured frame of raw PCM, renderer to main. */
  frame: 'zavorth:voice:frame',
  /** The renderer will not deliver more frames. */
  frameEnd: 'zavorth:voice:frame-end',
  /** The phases of the dictation, main to renderer. */
  event: 'zavorth:voice:event',
  /** The capture command, main to renderer. */
  command: 'zavorth:voice:command',
  /** The renderer asks what the operator granted. */
  consentRead: 'zavorth:voice:consent:read',
  /** The renderer grants one capability. */
  consentGrant: 'zavorth:voice:consent:grant',
} as const;

/** A frame bigger than this is refused: a renderer must not be able to
 *  flood the main process with megabytes of audio in one message. */
const MAX_FRAME_BYTES = 1_048_576;

export interface VoiceDictationIpcDeps {
  /** Builds the host of the dictation, wired to the phase publisher. */
  createHost: (onEvent: (event: VoiceDictationPhaseEvent) => void) => VoiceDictationHost;
  /** The window that captures the microphone and shows the phases. */
  getVoiceWindow: () => BrowserWindow | null;
  /**
   * The operator's grants. It is a factory because the runtime must be
   * loaded on demand: a desktop that never asks about consent never pays
   * for it.
   */
  createConsent: () => VoiceDictationConsentService;
  log?: (message: string) => void;
}

/**
 * Registers the dictation channels and returns the host they drive.
 *
 * The host is created lazily: a desktop that never dictates never pays for
 * the runtime composition, and the failure to reach the runtime surfaces
 * when the operator asks for a dictation instead of at boot.
 */
export function registerVoiceDictationIpc(deps: VoiceDictationIpcDeps): VoiceDictationHost {
  const log = deps.log ?? (() => undefined);
  let host: VoiceDictationHost | null = null;

  const publish = (event: VoiceDictationPhaseEvent): void => {
    const window = deps.getVoiceWindow();
    if (!window || window.isDestroyed()) {
      return;
    }

    try {
      window.webContents.send(VOICE_DICTATION_CHANNELS.event, event);
      if (event.phase === 'listening') {
        window.webContents.send(VOICE_DICTATION_CHANNELS.command, 'start' satisfies VoiceDictationCommand);
      }
      if (event.phase === 'capture-ended') {
        // The capture is over: the microphone is released now, not when the
        // transcription finishes. The renderer owns the microphone, so it can
        // only be closed by the renderer.
        window.webContents.send(VOICE_DICTATION_CHANNELS.command, 'stop' satisfies VoiceDictationCommand);
      }
      if (event.phase === 'result') {
        // The terminal safety net: a dictation that failed before the capture
        // ever reached the core still has to leave the microphone closed.
        window.webContents.send(VOICE_DICTATION_CHANNELS.command, 'stop' satisfies VoiceDictationCommand);
      }
    } catch (error: unknown) {
      log(`Voice dictation could not reach the voice window: ${describe(error)}`);
    }
  };

  const ensureHost = (): VoiceDictationHost => {
    if (!host) {
      host = deps.createHost(publish);
    }
    return host;
  };

  ipcMain.handle(VOICE_DICTATION_CHANNELS.start, () => ensureHost().start());

  ipcMain.handle(VOICE_DICTATION_CHANNELS.stop, () => {
    ensureHost().stop();
    return true;
  });

  ipcMain.handle(VOICE_DICTATION_CHANNELS.toggle, () => ensureHost().toggle());

  ipcMain.on(VOICE_DICTATION_CHANNELS.frame, (_event, bytes: unknown) => {
    const frame = toFrame(bytes);
    if (!frame) {
      return;
    }
    ensureHost().pushFrame(frame);
  });

  ipcMain.on(VOICE_DICTATION_CHANNELS.frameEnd, () => {
    ensureHost().endCapture();
  });

  // The consent of the dictation. The runtime owns the grants; the desktop
  // only asks the owner and reports what the operator decided.
  ipcMain.handle(VOICE_DICTATION_CHANNELS.consentRead, () => deps.createConsent().read());

  ipcMain.handle(VOICE_DICTATION_CHANNELS.consentGrant, (_event, scope: unknown) => {
    if (typeof scope !== 'string' || scope.length === 0) {
      throw new Error('A voice consent grant needs the capability it grants.');
    }
    return deps.createConsent().grant(scope);
  });

  return ensureHost();
}

const toFrame = (bytes: unknown): Uint8Array | null => {
  if (bytes instanceof Uint8Array) {
    return bytes.byteLength > 0 && bytes.byteLength <= MAX_FRAME_BYTES ? bytes : null;
  }
  if (Array.isArray(bytes)) {
    const frame = Uint8Array.from(bytes as number[]);
    return frame.byteLength > 0 && frame.byteLength <= MAX_FRAME_BYTES ? frame : null;
  }
  return null;
};

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
