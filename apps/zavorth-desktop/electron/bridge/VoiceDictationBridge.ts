/**
 * Voice dictation bridge — the main process side of the dictation.
 *
 * The renderer owns the microphone (the browser is the only place a
 * microphone can be opened) and the main process owns the decision. The
 * channel is narrow on purpose: the renderer sends frames and commands, and
 * receives phases. It never receives the decision and never decides.
 *
 * The Electron APIs are **ports**: the bridge talks to `ipcMain` and to the
 * voice window through shapes it declares, so the whole channel is provable
 * without booting Electron.
 */

import { IPC_CHANNELS, type VoiceDictationCommand, type VoiceDictationPhaseEvent } from './IpcContracts.js';
import type { VoiceDictationHost } from './VoiceDictationHost.js';
import type { VoiceDictationConsentService } from './VoiceDictationConsent.js';

/** The IPC surface of the main process, as the bridge uses it. */
export type VoiceDictationIpcPort = {
  handle: (
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => unknown,
  ) => void;
  on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) => void;
  removeHandler: (channel: string) => void;
  removeAllListeners: (channel: string) => void;
};

/** The window that captures the microphone and shows the phases. */
export type VoiceDictationWindow = {
  isDestroyed: () => boolean;
  webContents: { send: (channel: string, payload: unknown) => void };
};

export type VoiceDictationBridgeDeps = {
  /** The IPC surface of the main process. */
  ipc: VoiceDictationIpcPort;
  /** Builds the host of the dictation, wired to the phase publisher. */
  createHost: (onEvent: (event: VoiceDictationPhaseEvent) => void) => VoiceDictationHost;
  /** The window that captures the microphone and shows the phases. */
  getVoiceWindow: () => VoiceDictationWindow | null;
  /**
   * The operator's grants. It is a factory because the runtime must be
   * loaded on demand: a desktop that never asks about consent never pays
   * for it.
   */
  createConsent: () => VoiceDictationConsentService;
  log?: (message: string) => void;
};

/**
 * A frame bigger than this is refused: a renderer must not be able to
 * flood the main process with megabytes of audio in one message.
 */
const MAX_FRAME_BYTES = 1_048_576;

/**
 * Registers the dictation channels and returns the host they drive.
 *
 * The host is created lazily: a desktop that never dictates never pays for
 * the runtime composition, and the failure to reach the runtime surfaces
 * when the operator asks for a dictation instead of at boot.
 */
export function registerVoiceDictationBridge(deps: VoiceDictationBridgeDeps): VoiceDictationHost {
  const log = deps.log ?? (() => undefined);
  let host: VoiceDictationHost | null = null;

  const publish = (event: VoiceDictationPhaseEvent): void => {
    const window = deps.getVoiceWindow();
    if (!window || window.isDestroyed()) {
      return;
    }

    try {
      window.webContents.send(IPC_CHANNELS.VOICE_EVENT, event);
      if (event.phase === 'listening') {
        window.webContents.send(IPC_CHANNELS.VOICE_COMMAND, 'start' satisfies VoiceDictationCommand);
      }
      if (event.phase === 'capture-ended') {
        // The capture is over: the microphone is released now, not when the
        // transcription finishes. The renderer owns the microphone, so it can
        // only be closed by the renderer.
        window.webContents.send(IPC_CHANNELS.VOICE_COMMAND, 'stop' satisfies VoiceDictationCommand);
      }
      if (event.phase === 'result') {
        // The terminal safety net: a dictation that failed before the capture
        // ever reached the core still has to leave the microphone closed.
        window.webContents.send(IPC_CHANNELS.VOICE_COMMAND, 'stop' satisfies VoiceDictationCommand);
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

  deps.ipc.handle(IPC_CHANNELS.VOICE_START, () => ensureHost().start());

  deps.ipc.handle(IPC_CHANNELS.VOICE_STOP, () => {
    ensureHost().stop();
    return true;
  });

  deps.ipc.handle(IPC_CHANNELS.VOICE_TOGGLE, () => ensureHost().toggle());

  deps.ipc.on(IPC_CHANNELS.VOICE_FRAME, (_event, bytes: unknown) => {
    const frame = toFrame(bytes);
    if (!frame) {
      return;
    }
    ensureHost().pushFrame(frame);
  });

  deps.ipc.on(IPC_CHANNELS.VOICE_FRAME_END, () => {
    ensureHost().endCapture();
  });

  // The consent of the dictation. The runtime owns the grants; the desktop
  // only asks the owner and reports what the operator decided.
  deps.ipc.handle(IPC_CHANNELS.VOICE_CONSENT_READ, () => deps.createConsent().read());

  deps.ipc.handle(IPC_CHANNELS.VOICE_CONSENT_GRANT, (_event, scope: unknown) => {
    if (typeof scope !== 'string' || scope.length === 0) {
      throw new Error('A voice consent grant needs the capability it grants.');
    }
    return deps.createConsent().grant(scope);
  });

  return ensureHost();
}

/**
 * Removes the dictation channels.
 *
 * The cleanup only touches the channels this bridge owns: a desktop that
 * keeps other listeners on the same process is not affected.
 */
export function unregisterVoiceDictationBridge(ipc: VoiceDictationIpcPort): void {
  ipc.removeHandler(IPC_CHANNELS.VOICE_START);
  ipc.removeHandler(IPC_CHANNELS.VOICE_STOP);
  ipc.removeHandler(IPC_CHANNELS.VOICE_TOGGLE);
  ipc.removeHandler(IPC_CHANNELS.VOICE_CONSENT_READ);
  ipc.removeHandler(IPC_CHANNELS.VOICE_CONSENT_GRANT);
  ipc.removeAllListeners(IPC_CHANNELS.VOICE_FRAME);
  ipc.removeAllListeners(IPC_CHANNELS.VOICE_FRAME_END);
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
