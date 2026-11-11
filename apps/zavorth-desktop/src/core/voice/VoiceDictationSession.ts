/**
 * Voice dictation session — the renderer side of the dictation.
 *
 * The session owns the microphone and nothing else. It opens the capture
 * when the main process asks for it, closes it when the main process says
 * the capture is over, and publishes the phases the runtime decided. It
 * never decides what a phase means: that translation is pure and lives in
 * the state module.
 *
 * The ports are **injected**: the bridge and the capture are handed to the
 * session, so the whole cycle — open, tap, close, grant — is provable
 * without a microphone and without Electron.
 */

import type {
  DesktopVoiceApi,
  VoiceDictationCommand,
  VoiceDictationPhaseEvent,
} from '../bridge/DesktopBridge';
import type { VoiceCapture } from './VoiceCapture';
import {
  failVoiceCapture,
  grantVoiceConsent as recordVoiceConsentGrant,
  publishVoicePhase,
} from './VoiceIslandStore';

export type VoiceDictationPorts = {
  /** The bridge that carries the frames and the phases. */
  readonly voice: DesktopVoiceApi;
  /** Builds the capture that taps the microphone. */
  readonly createCapture: (onFrame: (bytes: Uint8Array) => void) => VoiceCapture;
  /** Where the diagnostics go. */
  readonly log?: (message: string) => void;
};

export interface VoiceDictationSession {
  /** Subscribes to the phases and to the commands. */
  readonly start: () => void;
  /** Unsubscribes and releases the microphone. */
  readonly stop: () => void;
  /** Grants one capability and records what the operator decided. */
  readonly grantConsent: (scope: string) => Promise<boolean>;
}

/**
 * Creates the session of the dictation.
 *
 * The session is a state machine with one capture at a time: the shortcut
 * alternates, so there is never a second microphone fighting the first one
 * for the frames.
 */
export function createVoiceDictationSession(ports: VoiceDictationPorts): VoiceDictationSession {
  const log = ports.log ?? ((): void => undefined);

  let capture: VoiceCapture | null = null;
  let captureWanted = false;
  let offCommand: (() => void) | null = null;
  let offEvent: (() => void) | null = null;

  const onFrame = (bytes: Uint8Array): void => {
    // A frame of a capture that already ended belongs to no dictation, so it
    // is dropped instead of leaking into the next one.
    if (!captureWanted) {
      return;
    }
    ports.voice.pushFrame(bytes);
  };

  const closeCapture = (): void => {
    capture?.stop();
    capture = null;
  };

  const handleCommand = (command: VoiceDictationCommand): void => {
    // The capture follows the INTENDED state, not the order of the messages:
    // opening a microphone is asynchronous, so a "stop" that arrives while
    // the microphone is still opening would otherwise be lost and leave the
    // microphone open after the dictation ended.
    captureWanted = command === 'start';

    if (command === 'start') {
      const current = capture ?? (capture = ports.createCapture(onFrame));
      void current
        .start()
        .then(() => {
          // The dictation may have ended while the microphone was opening.
          if (!captureWanted) {
            current.stop();
          }
        })
        .catch((error: unknown) => {
          log(`The microphone could not be opened: ${describe(error)}`);
          failVoiceCapture();
          // The runtime is waiting for frames that will never come, so it
          // has to be told that the capture is over.
          ports.voice.endCapture();
        });
      return;
    }

    closeCapture();
  };

  const handleEvent = (event: VoiceDictationPhaseEvent): void => {
    publishVoicePhase(event);
  };

  const start = (): void => {
    if (offCommand) {
      return;
    }
    offCommand = ports.voice.onCommand(handleCommand);
    offEvent = ports.voice.onEvent(handleEvent);
  };

  const stop = (): void => {
    offCommand?.();
    offCommand = null;
    offEvent?.();
    offEvent = null;
    captureWanted = false;

    if (capture) {
      // The runtime is waiting for frames of a capture that will never
      // happen again, so it has to be told that the capture is over.
      ports.voice.endCapture();
    }
    closeCapture();
  };

  const grantConsent = async (scope: string): Promise<boolean> => {
    const readiness = await ports.voice.grantConsent(scope);
    const accepted = readiness.capabilities.some(
      (capability) => capability.scope === scope && capability.status === 'accepted',
    );
    if (accepted) {
      recordVoiceConsentGrant(scope);
    }
    return accepted;
  };

  return { start, stop, grantConsent };
}

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
