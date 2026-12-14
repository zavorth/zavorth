/**
 * Voice dictation runtime binding — the desktop's bridge to the runtime
 * composition.
 *
 * The desktop does not reimplement the dictation. It asks the runtime to
 * compose it: the runtime owns the recognizer, the consent, the scope
 * and the receipt, and the desktop only brings the machine — the frames
 * the renderer captured, the clipboard and the paste keystroke.
 *
 * The runtime modules are loaded with a runtime `require` on literal
 * paths, exactly like the legacy desktop: the Electron project does not
 * compile the repository runtime, so a static import would break its
 * build, while the bundler still resolves the literal path and ships
 * the code inside the application. The loader is injectable so the
 * binding is provable without the runtime; when the runtime cannot be
 * reached, the failure surfaces at the moment the operator asks for a
 * dictation — with an honest message — instead of at boot.
 */

import {
  createVoiceDictationAudioPort,
  type VoiceDictationAudioPort,
  type VoiceDictationAudioSource,
} from './VoiceDictationAudioPort.js';
import type {
  VoiceDictationComposer,
  VoiceDictationOutcome,
  VoiceDictationPhaseEvent,
} from './VoiceDictationHost.js';

// Ambient local `require` for the literal runtime loads below: the
// bundler banner provides the real one at runtime, and esbuild statically
// resolves these literal paths into the bundle (the legacy pattern).
declare const require: (id: string) => unknown;

/** The PCM capture source the runtime adapter exposes. */
export interface VoiceDictationPcmAudioLike extends VoiceDictationAudioSource {
  push: (bytes: Uint8Array) => void;
  close: () => void;
}

export interface VoiceDictationRunResultLike {
  readonly status: VoiceDictationOutcome['status'];
  readonly transcript: string | null;
  readonly error: string | null;
  readonly receipt: { readonly consent: { readonly pending: readonly string[] } };
}

export interface VoiceDictationPasteLike {
  pasteIntoFocusedField: () => Promise<void>;
}

/** The runtime modules this binding depends on, in the desktop's own types. */
export interface VoiceDictationRuntimeModules {
  readonly VoiceDictationPcmAudioAdapter: new () => VoiceDictationPcmAudioLike;
  readonly VoiceDictationSurfaceAdapter: new (options: {
    sink: { emit: (event: { phase: string }) => void };
  }) => unknown;
  readonly composeVoiceDictation: (input: {
    host: {
      audio: VoiceDictationAudioPort;
      clipboard: { writeText: (text: string) => Promise<void> };
      paste: VoiceDictationPasteLike;
      surface: unknown;
    };
    userId: string;
    projectRoot?: string;
  }) => { readonly service: { run: () => Promise<VoiceDictationRunResultLike> } };
  readonly VoiceOsPasteBridge: new () => VoiceDictationPasteLike;
}

export interface VoiceDictationRuntimeOptions {
  /** The operator whose consent grants the dictation reads. */
  readonly operator: string;
  /**
   * Where the runtime state of the dictation lives. A function because
   * the root can change under the desktop — a profile switch re-homes
   * the runtime. When it answers nothing, the runtime resolves its own
   * root.
   */
  readonly resolveProjectRoot?: () => string | undefined;
  /** The clipboard of the machine. */
  readonly clipboard: { writeText: (text: string) => void | Promise<void> };
  /** The keystroke that pastes into the focused field; runtime default when omitted. */
  readonly paste?: VoiceDictationPasteLike;
  /** Loads the runtime modules; exists so the binding is provable without them. */
  readonly loadRuntime?: () => VoiceDictationRuntimeModules;
}

/**
 * Builds the composer that runs the real dictation. Every runtime
 * dependency is resolved inside the factory (per session), so a desktop
 * that cannot reach the runtime fails when the operator asks — loudly,
 * through the host's failed result — instead of at boot.
 */
export function createRuntimeVoiceDictationComposer(
  options: VoiceDictationRuntimeOptions,
): VoiceDictationComposer {
  const loadRuntime = options.loadRuntime ?? loadRuntimeModules;

  return ({ onPhase }) => {
    const {
      VoiceDictationPcmAudioAdapter,
      VoiceDictationSurfaceAdapter,
      composeVoiceDictation,
      VoiceOsPasteBridge,
    } = loadRuntime();
    const projectRoot = options.resolveProjectRoot?.();

    const audio = new VoiceDictationPcmAudioAdapter();
    // The core closes the audio port when the capture is over — by
    // silence, by the operator or by a failure. That is the moment the
    // machine must release the microphone: the transcription that
    // follows can take seconds, and a microphone that stays open for all
    // of them records a room the operator never asked to dictate.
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
        // The adapter is opened before the core asks for it, so frames
        // that arrive between the shortcut and the core are not lost.
        await audio.start();
        const result = await service.run();
        return {
          status: result.status,
          transcript: result.transcript,
          error: result.error,
          // The receipt is where the runtime recorded which capabilities
          // were missing: the surface asks for exactly those.
          pendingConsentScopes: result.receipt.consent.pending,
        };
      },
    };
  };
}

/** Loads the real runtime composition from the repository runtime. */
function loadRuntimeModules(): VoiceDictationRuntimeModules {
  const pcm = require(
    '../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationPcmAudioAdapter.js',
  ) as { VoiceDictationPcmAudioAdapter: VoiceDictationRuntimeModules['VoiceDictationPcmAudioAdapter'] };
  const surfaceModule = require(
    '../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationSurfaceAdapter.js',
  ) as { VoiceDictationSurfaceAdapter: VoiceDictationRuntimeModules['VoiceDictationSurfaceAdapter'] };
  const composition = require(
    '../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationComposition.js',
  ) as { composeVoiceDictation: VoiceDictationRuntimeModules['composeVoiceDictation'] };
  const pasteModule = require(
    '../../../../src/domain/channels/infrastructure/adapters/voice/host/VoiceOsPasteBridge.js',
  ) as { VoiceOsPasteBridge: VoiceDictationRuntimeModules['VoiceOsPasteBridge'] };

  return {
    VoiceDictationPcmAudioAdapter: pcm.VoiceDictationPcmAudioAdapter,
    VoiceDictationSurfaceAdapter: surfaceModule.VoiceDictationSurfaceAdapter,
    composeVoiceDictation: composition.composeVoiceDictation,
    VoiceOsPasteBridge: pasteModule.VoiceOsPasteBridge,
  };
}
