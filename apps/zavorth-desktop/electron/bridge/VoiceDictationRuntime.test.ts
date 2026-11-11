import { describe, expect, it } from 'vitest';

import type { VoiceDictationPhaseEvent } from './IpcContracts.js';
import {
  createRuntimeVoiceDictationComposer,
  type RuntimeAudioAdapter,
  type RuntimeDictationResult,
  type RuntimeSurfaceEvent,
  type RuntimeSurfacePort,
  type VoiceDictationRuntimeModules,
  type VoiceDictationScopeReader,
} from './VoiceDictationRuntime.js';

/** The audio adapter of the runtime, as a fake. */
class FakePcmAudioAdapter implements RuntimeAudioAdapter {
  public readonly contentType = 'audio/l16;rate=16000;channels=1';
  public readonly pushed: Uint8Array[] = [];
  public closed = 0;
  public started = 0;
  public stopped = 0;

  public async start(): Promise<void> {
    this.started += 1;
  }

  public push(frame: Uint8Array): void {
    this.pushed.push(frame);
  }

  public close(): void {
    this.closed += 1;
  }

  public async stop(): Promise<void> {
    this.stopped += 1;
  }

  public async nextChunk(): Promise<null> {
    return null;
  }
}

/** The surface adapter of the runtime, as a fake that keeps its sink. */
class FakeSurfaceAdapter implements RuntimeSurfacePort {
  public constructor(
    private readonly options: { sink: { emit: (event: RuntimeSurfaceEvent) => void } },
  ) {}

  public async showListening(): Promise<void> {
    this.options.sink.emit({ phase: 'listening' });
  }

  public async showWaveform(energy: number): Promise<void> {
    this.options.sink.emit({ phase: 'waveform', energy });
  }

  public async showTranscript(text: string): Promise<void> {
    this.options.sink.emit({ phase: 'transcript', text });
  }

  public async showResult(summary: string): Promise<void> {
    this.options.sink.emit({ phase: 'result', summary });
  }
}

type ComposedHost = {
  audio: { contentType: string; stop: () => Promise<void> };
  clipboard: { writeText: (text: string) => Promise<void> };
  paste: { pasteIntoFocusedField: () => Promise<void> };
  surface: RuntimeSurfacePort;
};

type FakeRuntime = {
  modules: VoiceDictationRuntimeModules;
  /** The adapter the composition opened. */
  audio: FakePcmAudioAdapter | null;
  /** The surface the composition opened. */
  surface: FakeSurfaceAdapter | null;
  /** What the composition handed to the core. */
  composed: {
    host: ComposedHost;
    userId: string;
    scopes?: VoiceDictationScopeReader;
    projectRoot?: string;
  } | null;
  pasted: number;
};

/**
 * The runtime modules, as fakes.
 *
 * The wiring of the desktop is what is under proof here: the machine the
 * desktop brings reaches the core unchanged, and the core's answer reaches
 * the surface unchanged.
 */
function fakeRuntime(result?: Partial<RuntimeDictationResult>): FakeRuntime {
  const state: FakeRuntime = {
    audio: null,
    surface: null,
    composed: null,
    pasted: 0,
    modules: {
      PcmAudioAdapter: class extends FakePcmAudioAdapter {
        constructor() {
          super();
          state.audio = this;
        }
      } as unknown as VoiceDictationRuntimeModules['PcmAudioAdapter'],
      SurfaceAdapter: class extends FakeSurfaceAdapter {
        constructor(options: { sink: { emit: (event: RuntimeSurfaceEvent) => void } }) {
          super(options);
          state.surface = this;
        }
      } as unknown as VoiceDictationRuntimeModules['SurfaceAdapter'],
      OsPasteBridge: class {
        public async pasteIntoFocusedField(): Promise<void> {
          state.pasted += 1;
        }
      } as unknown as VoiceDictationRuntimeModules['OsPasteBridge'],
      composeVoiceDictation: (options) => {
        state.composed = options;
        return {
          service: {
            run: async () => ({
              status: 'completed',
              transcript: 'hello',
              error: null,
              receipt: { consent: { pending: [] } },
              ...result,
            }),
          },
        };
      },
      scopeReader: () => ({
        scope: async () => ({ rootPath: '/repo' }),
        scopeIdOf: (scope) => `scope:${scope.rootPath ?? 'none'}`,
      }),
    },
  };

  return state;
}

describe('createRuntimeVoiceDictationComposer', () => {
  it('brings the machine of the desktop to the core', () => {
    const runtime = fakeRuntime();
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    composer({ onPhase: () => undefined });

    expect(runtime.composed?.userId).toBe('desktop-operator');
    expect(runtime.composed?.host.audio.contentType).toBe('audio/l16;rate=16000;channels=1');
    expect(runtime.composed?.host.surface).toBeDefined();
    expect(runtime.composed?.host.paste).toBeDefined();
  });

  it('gives the core the scope of the project, so the vocabulary reaches the recognizer', () => {
    const runtime = fakeRuntime();
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    composer({ onPhase: () => undefined });

    expect(runtime.composed?.scopes).toBeDefined();
    expect(runtime.composed?.scopes?.scopeIdOf({ rootPath: '/repo' })).toBe('scope:/repo');
  });

  it('tells the core where the runtime keeps its state', () => {
    const runtime = fakeRuntime();
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        resolveProjectRoot: () => '/runtime/root',
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    composer({ onPhase: () => undefined });

    expect(runtime.composed?.projectRoot).toBe('/runtime/root');
  });

  it('leaves the root to the runtime when the desktop does not know one', () => {
    const runtime = fakeRuntime();
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        resolveProjectRoot: () => undefined,
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    composer({ onPhase: () => undefined });

    expect(runtime.composed?.projectRoot).toBeUndefined();
  });

  it('opens the microphone before the core runs', async () => {
    const runtime = fakeRuntime();
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    await composer({ onPhase: () => undefined }).run();

    expect(runtime.audio?.started).toBe(1);
  });

  it('feeds the frames of the renderer to the adapter of the runtime', async () => {
    const runtime = fakeRuntime();
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    const session = composer({ onPhase: () => undefined });
    await session.run();

    session.pushFrame(new Uint8Array([1, 2, 3]));

    expect(runtime.audio?.pushed).toHaveLength(1);
    expect(runtime.audio?.pushed[0]).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('closes the capture when the operator ends it', async () => {
    const runtime = fakeRuntime();
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    const session = composer({ onPhase: () => undefined });
    await session.run();

    session.endCapture();

    expect(runtime.audio?.closed).toBe(1);
  });

  it('announces the end of the capture when the core closes the audio port', async () => {
    const runtime = fakeRuntime();
    const events: VoiceDictationPhaseEvent[] = [];
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    const session = composer({ onPhase: (event) => events.push(event) });
    await session.run();

    await runtime.composed?.host.audio.stop();

    expect(events).toContainEqual({ phase: 'capture-ended' });
  });

  it('reports what the runtime decided', async () => {
    const runtime = fakeRuntime({
      status: 'consent-denied',
      transcript: null,
      error: 'the operator did not grant it',
      receipt: { consent: { pending: ['voice-paste-external'] } },
    });
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    const outcome = await composer({ onPhase: () => undefined }).run();

    expect(outcome).toEqual({
      status: 'consent-denied',
      transcript: null,
      error: 'the operator did not grant it',
      pendingConsentScopes: ['voice-paste-external'],
    });
  });

  it('translates the phases of the runtime into the phases of the desktop', async () => {
    const runtime = fakeRuntime();
    const events: VoiceDictationPhaseEvent[] = [];
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        clipboard: { writeText: () => undefined },
      },
      () => runtime.modules,
    );

    const session = composer({ onPhase: (event) => events.push(event) });
    await session.run();

    await runtime.surface?.showListening();
    await runtime.surface?.showWaveform(0.7);
    await runtime.surface?.showTranscript('hello');

    expect(events).toContainEqual({ phase: 'listening' });
    expect(events).toContainEqual({ phase: 'waveform', energy: 0.7 });
    expect(events).toContainEqual({ phase: 'transcript', text: 'hello' });
  });

  it('uses the clipboard of the machine to deliver the text', async () => {
    const runtime = fakeRuntime();
    const written: string[] = [];
    const composer = createRuntimeVoiceDictationComposer(
      {
        operator: 'desktop-operator',
        clipboard: {
          writeText: (text: string) => {
            written.push(text);
          },
        },
      },
      () => runtime.modules,
    );

    const session = composer({ onPhase: () => undefined });
    await session.run();

    await runtime.composed?.host.clipboard.writeText('hello');

    expect(written).toEqual(['hello']);
  });
});
