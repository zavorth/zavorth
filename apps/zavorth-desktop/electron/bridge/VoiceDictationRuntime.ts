/**
 * Voice dictation composition — the desktop's root of the dictation.
 *
 * The desktop does not reimplement the dictation. It asks the runtime to
 * compose it: the runtime owns the recognizer, the consent, the scope and
 * the receipt, and the desktop only brings the machine — the frames the
 * renderer captured, the clipboard and the paste keystroke.
 *
 * The runtime modules are loaded with a runtime `require` on purpose. The
 * desktop's Electron project compiles with a `rootDir` that does not contain
 * the repository runtime, so a static import of it would drag the runtime
 * into the desktop's type check and break its build. The bundler still
 * resolves the literal paths and ships the code inside the application.
 */

import type {
  VoiceDictationOutcomeStatus,
  VoiceDictationPhaseEvent,
} from './IpcContracts.js';
import type {
  VoiceDictationComposer,
  VoiceDictationOutcome,
} from './VoiceDictationHost.js';
import {
  createVoiceDictationAudioPort,
  type VoiceDictationAudioPort,
  type VoiceDictationCapturedChunk,
} from './VoiceDictationAudioPort.js';

/** The clipboard of the machine. */
export type VoiceDictationClipboard = {
  writeText: (text: string) => void | Promise<void>;
};

/** The keystroke that pastes the clipboard into the focused field. */
export type VoiceDictationPaste = {
  pasteIntoFocusedField: () => Promise<void>;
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
  paste?: VoiceDictationPaste;
};

/** The scope of the memory plane, as the desktop sees it. */
export type VoiceDictationMemoryScope = {
  readonly rootPath?: string | null;
};

/** The scope reader the composition expects: the facts of the memory plane. */
export type VoiceDictationScopeReader = {
  scope: () => Promise<VoiceDictationMemoryScope>;
  scopeIdOf: (scope: VoiceDictationMemoryScope) => string;
};

/** The surface the core draws through, as the desktop sees it. */
export type RuntimeSurfacePort = {
  showListening: () => Promise<void>;
  showWaveform: (energy: number) => Promise<void>;
  showTranscript: (text: string) => Promise<void>;
  showResult: (summary: string) => Promise<void>;
};

/** The phases the runtime's surface adapter emits. */
export type RuntimeSurfaceEvent =
  | { phase: 'listening' }
  | { phase: 'waveform'; energy: number }
  | { phase: 'transcript'; text: string }
  | { phase: 'result'; summary: string };

/** The result of one dictation, as the runtime reports it. */
export type RuntimeDictationResult = {
  status: VoiceDictationOutcomeStatus;
  transcript: string | null;
  error: string | null;
  receipt: { consent: { pending: readonly string[] } };
};

/** The PCM audio adapter of the runtime, as the desktop sees it. */
export type RuntimeAudioAdapter = {
  readonly contentType: string;
  start: () => Promise<void>;
  push: (frame: Uint8Array) => void;
  close: () => void;
  stop: () => Promise<void>;
  nextChunk: () => Promise<VoiceDictationCapturedChunk | null>;
};

/** The modules of the runtime the composition needs. */
export type VoiceDictationRuntimeModules = {
  PcmAudioAdapter: new () => RuntimeAudioAdapter;
  SurfaceAdapter: new (options: {
    sink: { emit: (event: RuntimeSurfaceEvent) => void };
  }) => RuntimeSurfacePort;
  OsPasteBridge: new () => VoiceDictationPaste;
  composeVoiceDictation: (options: {
    host: {
      audio: VoiceDictationAudioPort;
      clipboard: { writeText: (text: string) => Promise<void> };
      paste: VoiceDictationPaste;
      surface: RuntimeSurfacePort;
    };
    userId: string;
    scopes?: VoiceDictationScopeReader;
    projectRoot?: string;
  }) => { service: { run: () => Promise<RuntimeDictationResult> } };
  scopeReader: () => VoiceDictationScopeReader;
};

/**
 * Builds the composer that runs the real dictation.
 *
 * Every runtime dependency is resolved inside the factory, so a desktop that
 * cannot reach the runtime fails at the moment the operator asks for a
 * dictation — with an honest message — instead of at boot.
 *
 * The loader of the runtime modules is a **port**: the default loads the real
 * runtime, and a test can hand over its own to prove the wiring of the
 * desktop without booting the recognizer.
 */
export function createRuntimeVoiceDictationComposer(
  options: VoiceDictationRuntimeOptions,
  loadModules: () => VoiceDictationRuntimeModules = loadRuntimeModules,
): VoiceDictationComposer {
  return ({ onPhase }) => {
    const runtime = loadModules();
    const projectRoot = options.resolveProjectRoot?.();

    const audio = new runtime.PcmAudioAdapter();
    // The core closes the audio port when the capture is over — by silence,
    // by the operator or by a failure. That is the moment the machine must
    // release the microphone: the transcription that follows can take
    // seconds, and a microphone that stays open for all of them records a
    // room the operator never asked to dictate.
    const audioPort = createVoiceDictationAudioPort(audio, () => {
      onPhase({ phase: 'capture-ended' });
    });

    const surface = new runtime.SurfaceAdapter({
      sink: {
        emit: (event: RuntimeSurfaceEvent) => {
          // The result of the dictation carries the truth about what
          // happened; the surface only reports that something was drawn.
          if (event.phase === 'result') {
            return;
          }
          onPhase(toPhaseEvent(event));
        },
      },
    });

    const { service } = runtime.composeVoiceDictation({
      host: {
        audio: audioPort,
        clipboard: {
          writeText: async (text: string) => {
            await options.clipboard.writeText(text);
          },
        },
        paste: options.paste ?? new runtime.OsPasteBridge(),
        surface,
      },
      userId: options.operator,
      // The vocabulary of the project is what lets the recognizer hear the
      // names the project uses. Without the scope the dictation still works,
      // but it loses the words that make it worth speaking.
      scopes: runtime.scopeReader(),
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

/** Translates a phase of the runtime's surface into a phase of the desktop. */
const toPhaseEvent = (event: RuntimeSurfaceEvent): VoiceDictationPhaseEvent => {
  if (event.phase === 'listening') {
    return { phase: 'listening' };
  }
  if (event.phase === 'waveform') {
    return { phase: 'waveform', energy: event.energy };
  }
  if (event.phase === 'transcript') {
    return { phase: 'transcript', text: event.text };
  }
  return { phase: 'result', status: 'completed', transcript: null, error: null, pendingConsentScopes: [] };
};

/** Loads the modules of the runtime the composition needs. */
function loadRuntimeModules(): VoiceDictationRuntimeModules {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { VoiceDictationPcmAudioAdapter } = require(
    '../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationPcmAudioAdapter.js',
  ) as { VoiceDictationPcmAudioAdapter: new () => RuntimeAudioAdapter };
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { VoiceDictationSurfaceAdapter } = require(
    '../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationSurfaceAdapter.js',
  ) as {
    VoiceDictationSurfaceAdapter: new (options: {
      sink: { emit: (event: RuntimeSurfaceEvent) => void };
    }) => RuntimeSurfacePort;
  };
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { VoiceOsPasteBridge } = require(
    '../../../../src/domain/channels/infrastructure/adapters/voice/host/VoiceOsPasteBridge.js',
  ) as { VoiceOsPasteBridge: new () => VoiceDictationPaste };
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { composeVoiceDictation } = require(
    '../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationComposition.js',
  ) as {
    composeVoiceDictation: (options: {
      host: {
        audio: VoiceDictationAudioPort;
        clipboard: { writeText: (text: string) => Promise<void> };
        paste: VoiceDictationPaste;
        surface: RuntimeSurfacePort;
      };
      userId: string;
      scopes?: VoiceDictationScopeReader;
      projectRoot?: string;
    }) => { service: { run: () => Promise<RuntimeDictationResult> } };
  };
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { memoryScopeProvider } = require(
    '../../../../src/domain/memory/application/scope/MemoryScopeProvider.js',
  ) as {
    memoryScopeProvider: () => {
      scope: () => Promise<VoiceDictationMemoryScope>;
      scopeIdOf: (scope: VoiceDictationMemoryScope) => string;
    };
  };

  return {
    PcmAudioAdapter: VoiceDictationPcmAudioAdapter,
    SurfaceAdapter: VoiceDictationSurfaceAdapter,
    OsPasteBridge: VoiceOsPasteBridge,
    composeVoiceDictation,
    scopeReader: () => {
      const provider = memoryScopeProvider();
      return {
        scope: () => provider.scope(),
        scopeIdOf: (scope: VoiceDictationMemoryScope) => provider.scopeIdOf(scope),
      };
    },
  };
}
