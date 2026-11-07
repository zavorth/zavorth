/**
 * Voice dictation runtime binding — the desktop's bridge to the runtime
 * composition.
 *
 * The desktop does not reimplement the dictation. It asks the runtime to
 * compose it: the runtime owns the recognizer, the consent, the scope and
 * the receipt, and the desktop only brings the machine — the frames the
 * renderer captured, the clipboard and the paste keystroke.
 *
 * The runtime modules are loaded with a runtime `require` on purpose. The
 * desktop's Electron project compiles with a `rootDir` that does not contain
 * the repository runtime, so a static import of it would break the desktop
 * build. The bundler still resolves the literal path and ships the code
 * inside the application, exactly like the other best-effort runtime hooks
 * in the main process.
 */

import type {
  VoiceDictationComposer,
  VoiceDictationOutcome,
  VoiceDictationPhaseEvent,
} from './voice-dictation-host.js';
import { createVoiceDictationAudioPort } from './voice-dictation-audio-port.js';

export type VoiceDictationClipboard = {
  writeText: (text: string) => void | Promise<void>;
};

export type VoiceDictationRuntimeOptions = {
  /** The operator whose consent grants the dictation reads. */
  operator: string;
  /**
   * Where the runtime state of the dictation lives.
   *
   * It is a function because the root can change under the desktop — a
   * profile switch re-homes the runtime — and a dictation must never write
   * its proof where the previous profile kept it. When it answers nothing,
   * the runtime resolves its own root.
   */
  resolveProjectRoot?: () => string | undefined;
  /** The clipboard of the machine. */
  clipboard: VoiceDictationClipboard;
  /** The keystroke that pastes into the focused field. */
  paste?: { pasteIntoFocusedField: () => Promise<void> };
};

/**
 * Builds the composer that runs the real dictation.
 *
 * Every runtime dependency is resolved inside the factory, so a desktop
 * that cannot reach the runtime fails at the moment the operator asks for a
 * dictation — with an honest message — instead of at boot.
 */
export function createRuntimeVoiceDictationComposer(
  options: VoiceDictationRuntimeOptions
): VoiceDictationComposer {
  return ({ onPhase }) => {
    const { VoiceDictationPcmAudioAdapter } = require(
      '../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationPcmAudioAdapter.js'
    );
    const { VoiceDictationSurfaceAdapter } = require(
      '../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationSurfaceAdapter.js'
    );
    const { composeVoiceDictation } = require(
      '../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationComposition.js'
    );
    const { VoiceOsPasteBridge } = require(
      '../../../src/domain/channels/infrastructure/adapters/voice/host/VoiceOsPasteBridge.js'
    );

    const projectRoot = options.resolveProjectRoot?.();

    const audio = new VoiceDictationPcmAudioAdapter();
    // The core closes the audio port when the capture is over — by silence,
    // by the operator or by a failure. That is the moment the machine must
    // release the microphone: the transcription that follows can take
    // seconds, and a microphone that stays open for all of them records a
    // room the operator never asked to dictate.
    const audioPort = createVoiceDictationAudioPort(audio, () => {
      onPhase({ phase: 'capture-ended' });
    });

    const surface = new VoiceDictationSurfaceAdapter({
      sink: {
        emit: (event: { phase: string }) => {
          // The result of the dictation carries the truth about what
          // happened; the surface only reports that something was drawn.
          if (event.phase === 'result') {
            return;
          }
          onPhase(event as VoiceDictationPhaseEvent);
        },
      },
    });

    const { service } = composeVoiceDictation({
      host: {
        audio: audioPort,
        clipboard: {
          writeText: async (text: string) => {
            await options.clipboard.writeText(text);
          },
        },
        paste: options.paste ?? new VoiceOsPasteBridge(),
        surface,
      },
      userId: options.operator,
      ...(projectRoot ? { projectRoot } : {}),
    });

    return {
      pushFrame: (bytes: Uint8Array) => {
        audio.push(bytes);
      },
      endCapture: () => {
        audio.close();
      },
      run: async (): Promise<VoiceDictationOutcome> => {
        // The adapter is opened **before** the core asks for it, so the
        // frames that arrive between the shortcut and the core are not
        // thrown away.
        await audio.start();
        const result = await service.run();
        return {
          status: result.status,
          transcript: result.transcript,
          error: result.error,
          // The receipt is where the runtime recorded which capabilities were
          // missing: the surface asks for exactly those, never for a guess.
          pendingConsentScopes: result.receipt.consent.pending,
        };
      },
    };
  };
}
