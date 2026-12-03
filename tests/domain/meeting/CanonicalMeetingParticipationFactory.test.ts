import { describe, expect, it } from '@jest/globals';
import { CanonicalMeetingParticipationFactory } from '../../../src/domain/meeting/CanonicalMeetingParticipationFactory.js';
import type { MeetingBrowserPage } from '../../../src/domain/meeting/MeetingBrowserDriver.js';
import type { MeetingBrowserAudioHealth } from '../../../src/domain/meeting/MeetingBrowserAudioScript.js';
import { meetingProviderProfile } from '../../../src/domain/meeting/MeetingProviderCatalog.js';
import type {
  MeetingRealtimeProvider,
  MeetingRealtimeProviderEvents,
  MeetingRealtimeProviderSession,
} from '../../../src/domain/meeting/MeetingRealtimeProviderContract.js';
import type {
  MeetingAgentConsultRequest,
  MeetingSpeechProvider,
  MeetingTranscriptionProvider,
  MeetingTranscriptionProviderEvents,
} from '../../../src/domain/meeting/MeetingAgentParticipationContract.js';
import type { ZavorthPluginSpecializedBinding } from '../../../src/contracts/core/PluginRuntimeContract.js';
import type {
  ISpeechTranscriptionAdapter,
  SttTranscribeInput,
} from '../../../src/domain/channels/infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';
import type {
  ISpeechSynthesisAdapter,
  TtsSynthesizeInput,
} from '../../../src/domain/channels/infrastructure/adapters/speech/tts/SpeechSynthesisContract.js';
import { AdapterFabricRegistry } from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import {
  describeSpeechSynthesisAdapter,
  describeSpeechTranscriptionAdapter,
} from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricAbsorption.js';
import { wrapMeetingPcm16Wav } from '../../../src/domain/meeting/MeetingPcm16Audio.js';

function audioHealth(overrides: Partial<MeetingBrowserAudioHealth> = {}): MeetingBrowserAudioHealth {
  return {
    contextState: 'running',
    captureSources: 1,
    inputFrames: 0,
    inputBytes: 0,
    outputTrackRequests: 1,
    outputTrackLive: true,
    outputFrames: 0,
    droppedOutputFrames: 0,
    ...overrides,
  };
}

class FakeAudioPage implements MeetingBrowserPage {
  readonly targetId = 'audio-page';
  readonly initScripts: string[] = [];
  readonly outputWrites: Buffer[] = [];
  readonly outputSampleRates: number[] = [];
  readonly functions = new Map<string, (payload: unknown) => void>();
  healthValue = audioHealth();
  clearCalls = 0;
  stopCalls = 0;
  closeCalls = 0;
  private closed = false;

  async addInitScript(source: string): Promise<void> {
    this.initScripts.push(source);
  }

  async exposeFunction(name: string, callback: (payload: unknown) => void): Promise<void> {
    this.functions.set(name, callback);
  }

  async goto(): Promise<void> {}

  async evaluate<T>(source: string): Promise<T> {
    if (source.includes('return await state.start()')) return this.healthValue as T;
    if (source.includes('await state.writeOutput(')) {
      const match = source.match(/await state\.writeOutput\("([A-Za-z0-9+/=]+)", (\d+)\)/u);
      if (!match?.[1] || !match[2]) throw new Error('Output audio was not embedded in the browser call.');
      this.outputWrites.push(Buffer.from(match[1], 'base64'));
      this.outputSampleRates.push(Number(match[2]));
      this.healthValue = { ...this.healthValue, outputFrames: this.healthValue.outputFrames + 1 };
      return this.healthValue as T;
    }
    if (source.includes('?.health?.()')) return this.healthValue as T;
    if (source.includes('?.clearOutput?.()')) {
      this.clearCalls += 1;
      return undefined as T;
    }
    if (source.includes('?.stop?.()')) {
      this.stopCalls += 1;
      this.healthValue = { ...this.healthValue, contextState: 'closed', captureSources: 0, outputTrackLive: false };
      return undefined as T;
    }
    throw new Error('Unexpected audio-browser evaluation.');
  }

  async grantMicrophone(): Promise<void> {}

  emitInput(sequence: number, audio: Buffer): void {
    const sink = [...this.functions.values()][0];
    if (!sink) throw new Error('Audio input sink was not registered.');
    sink({ sessionId: 'google-meet:session', sequence, audio: audio.toString('base64') });
  }

  url(): string {
    return 'https://meet.google.com/abc-defg-hij';
  }

  isClosed(): boolean {
    return this.closed;
  }

  async close(): Promise<void> {
    this.closed = true;
    this.closeCalls += 1;
  }
}

class FakeRealtimeProvider implements MeetingRealtimeProvider {
  events: MeetingRealtimeProviderEvents | undefined;
  connectCalls = 0;
  closeCalls = 0;
  sentInput: Buffer[] = [];
  connected = true;

  constructor(readonly id = 'fake') {}

  hasCredentials(config: Readonly<Record<string, unknown>>): boolean {
    return config.apiKey === 'configured';
  }

  async connect(request: Parameters<MeetingRealtimeProvider['connect']>[0]): Promise<MeetingRealtimeProviderSession> {
    this.connectCalls += 1;
    this.events = request.events;
    this.connected = true;
    return {
      isConnected: () => this.connected,
      sendInput: (audio) => {
        if (!this.connected) throw new Error('Fake provider is closed.');
        this.sentInput.push(audio);
      },
      close: async () => {
        this.closeCalls += 1;
        this.connected = false;
      },
    };
  }
}

function requestFor(
  page: MeetingBrowserPage,
  appendTranscript: (line: {
    readonly at?: string;
    readonly speaker?: string;
    readonly text: string;
  }) => void = () => {},
  overrides: {
    mode?: 'agent' | 'bidi';
    config?: Readonly<Record<string, unknown>>;
  } = {},
) {
  return {
    sessionId: 'google-meet:session',
    mode: overrides.mode || ('bidi' as const),
    agentId: 'main',
    page,
    profile: meetingProviderProfile('google-meet'),
    meetingUrl: 'https://meet.google.com/abc-defg-hij',
    config: overrides.config || { voiceProvider: 'fake', apiKey: 'configured' },
    appendTranscript,
  };
}

class FakeTranscriptionProvider implements MeetingTranscriptionProvider {
  readonly id = 'stt';
  events: MeetingTranscriptionProviderEvents | undefined;
  sentInput: Buffer[] = [];
  closeCalls = 0;
  connected = true;

  hasCredentials(): boolean {
    return true;
  }

  async connect(request: Parameters<MeetingTranscriptionProvider['connect']>[0]) {
    this.events = request.events;
    this.connected = true;
    return {
      isConnected: () => this.connected,
      sendInput: (audio: Buffer) => this.sentInput.push(audio),
      close: async () => {
        this.closeCalls += 1;
        this.connected = false;
      },
    };
  }
}

class FakeSpeechProvider implements MeetingSpeechProvider {
  readonly id = 'tts';
  readonly texts: string[] = [];
  readonly signals: Array<AbortSignal | undefined> = [];

  constructor(private readonly sampleRate = 24_000) {}

  readiness() {
    return { ready: true as const, message: 'Fake TTS is configured.' };
  }

  async synthesize(request: { text: string; signal?: AbortSignal }) {
    this.texts.push(request.text);
    this.signals.push(request.signal);
    return { audio: Buffer.from([3, 0, 4, 0]), sampleRate: this.sampleRate };
  }
}

describe('CanonicalMeetingParticipationFactory', () => {
  it('composes isolated browser audio with realtime input, output, transcripts, and cleanup', async () => {
    const provider = new FakeRealtimeProvider();
    const factory = new CanonicalMeetingParticipationFactory({ providers: [provider] });
    const page = new FakeAudioPage();
    const transcript: Array<{ speaker?: string; text: string }> = [];
    await factory.prepare(requestFor(page));
    const participation = await factory.start(requestFor(page, (line) => transcript.push(line)));

    expect(participation.health()).toMatchObject({
      providerConnected: true,
      realtimeReady: true,
      audioInputActive: true,
      audioOutputActive: true,
    });
    expect(page.initScripts).toHaveLength(1);
    const input = Buffer.from([1, 0, 2, 0]);
    page.emitInput(1, input);
    page.emitInput(1, Buffer.from([9, 9]));
    expect(provider.sentInput).toEqual([input]);

    const output = Buffer.from([3, 0, 4, 0]);
    provider.events?.onOutputAudio(output);
    await flushPromises();
    expect(page.outputWrites).toEqual([output]);
    provider.events?.onTranscript({ role: 'participant', text: 'Participant turn' });
    provider.events?.onTranscript({ role: 'assistant', text: 'Agent response' });
    expect(transcript).toEqual([
      { speaker: 'Meeting audio', text: 'Participant turn' },
      { speaker: 'Zavorth', text: 'Agent response' },
    ]);
    provider.events?.onClearOutput();
    await flushPromises();
    expect(page.clearCalls).toBe(1);

    await participation.stop();
    await participation.stop();
    expect(provider.closeCalls).toBe(1);
    expect(page.stopCalls).toBe(1);
  });

  it('fails closed before provider connection when isolated audio is unavailable', async () => {
    const provider = new FakeRealtimeProvider();
    const factory = new CanonicalMeetingParticipationFactory({ providers: [provider] });
    const page = new FakeAudioPage();
    page.healthValue = audioHealth({ contextState: 'closed', captureSources: 0, outputTrackLive: false });
    await factory.prepare(requestFor(page));

    await expect(factory.start(requestFor(page))).rejects.toMatchObject({ code: 'audio_bridge_required' });
    expect(provider.connectCalls).toBe(0);
    expect(page.stopCalls).toBe(1);
  });

  it('requires preparation, supported providers, and explicit credentials', async () => {
    const provider = new FakeRealtimeProvider();
    const factory = new CanonicalMeetingParticipationFactory({ providers: [provider] });
    expect(factory.readiness({ provider: 'fake', apiKey: 'configured' }).ready).toBe(true);
    expect(factory.readiness({ provider: 'fake' })).toMatchObject({
      ready: false,
      code: 'realtime_credentials_required',
    });
    expect(factory.readiness({ provider: 'missing', apiKey: 'configured' })).toMatchObject({
      ready: false,
      code: 'realtime_unavailable',
    });
    await expect(factory.start(requestFor(new FakeAudioPage()))).rejects.toMatchObject({
      code: 'audio_bridge_required',
    });
  });

  it('does not implicitly select OpenAI or route agent mode through a realtime voice provider', () => {
    const voice = new FakeRealtimeProvider('openai');
    const factory = new CanonicalMeetingParticipationFactory({ providers: [voice] });

    expect(factory.readiness({ apiKey: 'configured' }, 'bidi')).toMatchObject({
      ready: false,
      code: 'realtime_unavailable',
    });
    expect(factory.readiness({ voiceProvider: 'openai', apiKey: 'configured' }, 'agent')).toMatchObject({
      ready: false,
      code: 'realtime_unavailable',
    });
    expect(voice.connectCalls).toBe(0);
  });

  it('discovers realtime voice providers lazily through Plugin OS bindings', async () => {
    const provider = new FakeRealtimeProvider('dynamic-voice');
    const bindings: Array<ZavorthPluginSpecializedBinding & { pluginId: string }> = [];
    const factory = new CanonicalMeetingParticipationFactory({
      bindings: () => ({
        realtimeVoiceProviders: bindings,
        transcriptionProviders: [],
        ttsProviders: [],
      }),
    });
    const config = { voiceProvider: 'dynamic-voice', apiKey: 'configured' };
    expect(factory.readiness(config, 'bidi').ready).toBe(false);

    bindings.push({
      pluginId: 'voice-plugin',
      kind: 'realtime_voice',
      id: 'dynamic-voice',
      capabilityId: 'voice.dynamic',
      handler: (input) => {
        if (input.action === 'readiness') {
          return provider.hasCredentials(input.config as Readonly<Record<string, unknown>>)
            ? { ready: true, message: 'Dynamic voice is configured.' }
            : { ready: false, code: 'realtime_credentials_required', message: 'Credentials required.' };
        }
        if (input.action === 'connect') {
          return provider.connect({
            mode: 'bidi',
            agentId: 'main',
            config,
            events: input.events as MeetingRealtimeProviderEvents,
          });
        }
        throw new Error('Unexpected dynamic voice action.');
      },
    });

    expect(factory.readiness(config, 'bidi').ready).toBe(true);
    const page = new FakeAudioPage();
    await factory.prepare(requestFor(page, () => {}, { config }));
    const participation = await factory.start(requestFor(page, () => {}, { config }));
    expect(provider.connectCalls).toBe(1);
    await participation.stop();
  });

  it('routes agent audio through STT, canonical agent consultation, and configured TTS', async () => {
    const transcription = new FakeTranscriptionProvider();
    const speech = new FakeSpeechProvider(16_000);
    const consultations: MeetingAgentConsultRequest[] = [];
    let markConsulted!: () => void;
    const consulted = new Promise<void>((resolve) => {
      markConsulted = resolve;
    });
    const factory = new CanonicalMeetingParticipationFactory({
      transcriptionProviders: [transcription],
      speechProviders: [speech],
      consultAgent: async (request) => {
        consultations.push(request);
        markConsulted();
        return { text: 'Canonical agent answer' };
      },
    });
    const page = new FakeAudioPage();
    const transcript: Array<{ speaker?: string; text: string }> = [];
    const config = { transcriptionProvider: 'stt', ttsProvider: 'tts', turnDebounceMs: 0 };
    const request = requestFor(page, (line) => transcript.push(line), { mode: 'agent', config });
    await factory.prepare(request);
    const participation = await factory.start(request);

    const input = Buffer.from([1, 0, 2, 0]);
    page.emitInput(1, input);
    transcription.events?.onTranscript('Participant question');
    await consulted;
    await flushPromises();

    expect(transcription.sentInput).toEqual([input]);
    expect(consultations).toHaveLength(1);
    expect(consultations[0]).toMatchObject({
      sessionId: 'google-meet:session',
      agentId: 'main',
      question: 'Participant question',
      toolPolicy: 'safe-read-only',
    });
    expect(speech.texts).toEqual(['Canonical agent answer']);
    expect(page.outputWrites.length).toBeGreaterThan(0);
    expect(page.outputSampleRates).toEqual([16_000]);
    expect(transcript).toEqual([
      { speaker: 'Meeting audio', text: 'Participant question' },
      { speaker: 'Zavorth', text: 'Canonical agent answer' },
    ]);
    await participation.stop();
    expect(transcription.closeCalls).toBe(1);
  });

  it('aborts agent consultation on participant speech and suppresses its late reply', async () => {
    const transcription = new FakeTranscriptionProvider();
    const speech = new FakeSpeechProvider();
    let signal: AbortSignal | undefined;
    let consulted!: () => void;
    const started = new Promise<void>((resolve) => {
      consulted = resolve;
    });
    let resolveAnswer!: (answer: { text: string }) => void;
    const answer = new Promise<{ text: string }>((resolve) => {
      resolveAnswer = resolve;
    });
    const factory = new CanonicalMeetingParticipationFactory({
      transcriptionProviders: [transcription],
      speechProviders: [speech],
      consultAgent: async (request) => {
        signal = request.signal;
        consulted();
        return await answer;
      },
    });
    const page = new FakeAudioPage();
    const transcript: Array<{ speaker?: string; text: string }> = [];
    const config = { transcriptionProvider: 'stt', ttsProvider: 'tts', turnDebounceMs: 0 };
    const request = requestFor(page, (line) => transcript.push(line), { mode: 'agent', config });
    await factory.prepare(request);
    const participation = await factory.start(request);
    transcription.events?.onTranscript('Interrupt this question');
    await started;

    transcription.events?.onSpeechStart?.();
    expect(signal?.aborted).toBe(true);
    resolveAnswer({ text: 'Late interrupted answer' });
    await flushPromises();
    expect(speech.texts).toEqual([]);
    expect(page.outputWrites).toEqual([]);
    expect(page.clearCalls).toBe(1);
    expect(transcript).toEqual([{ speaker: 'Meeting audio', text: 'Interrupt this question' }]);
    await participation.stop();
  });

  it('aborts active TTS on participant speech and fences late audio', async () => {
    const transcription = new FakeTranscriptionProvider();
    let signal: AbortSignal | undefined;
    let synthesizing!: () => void;
    const started = new Promise<void>((resolve) => {
      synthesizing = resolve;
    });
    let resolveAudio!: (result: { audio: Buffer; sampleRate: number }) => void;
    const audio = new Promise<{ audio: Buffer; sampleRate: number }>((resolve) => {
      resolveAudio = resolve;
    });
    const speech: MeetingSpeechProvider = {
      id: 'tts',
      readiness: () => ({ ready: true, message: 'Deferred TTS is configured.' }),
      synthesize: async (request) => {
        signal = request.signal;
        synthesizing();
        return await audio;
      },
    };
    const factory = new CanonicalMeetingParticipationFactory({
      transcriptionProviders: [transcription],
      speechProviders: [speech],
      consultAgent: async () => ({ text: 'Answer being synthesized' }),
    });
    const page = new FakeAudioPage();
    const config = { transcriptionProvider: 'stt', ttsProvider: 'tts', turnDebounceMs: 0 };
    const request = requestFor(page, () => {}, { mode: 'agent', config });
    await factory.prepare(request);
    const participation = await factory.start(request);
    transcription.events?.onTranscript('Start the answer');
    await started;

    transcription.events?.onSpeechStart?.();
    expect(signal?.aborted).toBe(true);
    resolveAudio({ audio: Buffer.from([3, 0, 4, 0]), sampleRate: 24_000 });
    await flushPromises();
    expect(page.outputWrites).toEqual([]);
    expect(page.clearCalls).toBe(1);
    await participation.stop();
  });

  it('aborts the active canonical agent consultation and cleans up on stop', async () => {
    const transcription = new FakeTranscriptionProvider();
    const speech = new FakeSpeechProvider();
    let signal: AbortSignal | undefined;
    let consulted!: () => void;
    const started = new Promise<void>((resolve) => {
      consulted = resolve;
    });
    const factory = new CanonicalMeetingParticipationFactory({
      transcriptionProviders: [transcription],
      speechProviders: [speech],
      consultAgent: async (request) => {
        signal = request.signal;
        consulted();
        return await new Promise<{ text: string }>((_resolve, reject) => {
          request.signal.addEventListener('abort', () => reject(request.signal.reason), { once: true });
        });
      },
    });
    const page = new FakeAudioPage();
    const config = { transcriptionProvider: 'stt', ttsProvider: 'tts', turnDebounceMs: 0 };
    const request = requestFor(page, () => {}, { mode: 'agent', config });
    await factory.prepare(request);
    const participation = await factory.start(request);
    transcription.events?.onTranscript('Cancel this turn');
    await started;

    await participation.stop();
    await flushPromises();
    expect(signal?.aborted).toBe(true);
    expect(transcription.closeCalls).toBe(1);
    expect(page.stopCalls).toBe(1);
    expect(speech.texts).toEqual([]);
  });

  it('keeps recoverable voice errors open but closes terminally and preserves long output', async () => {
    const provider = new FakeRealtimeProvider();
    const factory = new CanonicalMeetingParticipationFactory({ providers: [provider] });
    const page = new FakeAudioPage();
    await factory.prepare(requestFor(page));
    const participation = await factory.start(requestFor(page));

    provider.events?.onError(new Error('Recoverable provider warning'));
    expect(participation.health()).toMatchObject({ providerConnected: true, lastError: 'Recoverable provider warning' });
    expect(provider.closeCalls).toBe(0);

    const fourSeconds = Buffer.alloc(4 * 24_000 * 2, 1);
    provider.events?.onOutputAudio(fourSeconds);
    await flushPromises();
    expect(Buffer.concat(page.outputWrites)).toEqual(fourSeconds);
    expect(participation.health().realtimeReady).toBe(true);

    provider.events?.onClose('Terminal provider closure');
    await flushPromises();
    expect(participation.health()).toMatchObject({ providerConnected: false, realtimeReady: false });
    expect(provider.closeCalls).toBe(1);
    expect(page.stopCalls).toBe(1);
  });
  it('runs the complete agent audio path through Fabric STT and TTS with canonical aliases', async () => {
    const sttInputs: SttTranscribeInput[] = [];
    const ttsInputs: TtsSynthesizeInput[] = [];
    const stt: ISpeechTranscriptionAdapter = {
      providerId: 'fabric-stt',
      transport: 'http',
      modelId: 'default-stt',
      meetingCapabilities: { pcm16WavInput: true, aliases: ['meeting-stt'] },
      isAvailable: () => true,
      hasCredentials: () => true,
      transcribe: async (input) => {
        sttInputs.push(input);
        return {
          text: 'Question through Fabric',
          language: 'en',
          segments: [],
          providerEvidence: { providerId: 'fabric-stt', modelId: input.modelId ?? null, metadata: {} },
        };
      },
    };
    const tts: ISpeechSynthesisAdapter = {
      providerId: 'fabric-tts',
      transport: 'http',
      modelId: 'default-tts',
      defaultVoiceId: 'Kore',
      meetingCapabilities: { pcm16WavOutput: true, aliases: ['meeting-tts'] },
      isAvailable: () => true,
      hasCredentials: () => true,
      listVoices: () => [],
      synthesize: async (input) => {
        ttsInputs.push(input);
        return {
          audio: wrapMeetingPcm16Wav(Buffer.from([3, 0, 4, 0]), 16_000),
          format: 'wav',
          contentType: 'audio/wav',
          providerEvidence: { providerId: 'fabric-tts', modelId: input.modelId ?? null, metadata: {} },
        };
      },
    };
    const fabric = new AdapterFabricRegistry();
    fabric.register(describeSpeechTranscriptionAdapter(stt));
    fabric.register(describeSpeechSynthesisAdapter(tts));
    let consulted!: () => void;
    const consultationStarted = new Promise<void>((resolve) => {
      consulted = resolve;
    });
    const factory = new CanonicalMeetingParticipationFactory({
      fabric,
      consultAgent: async (request) => {
        expect(request.question).toBe('Question through Fabric');
        consulted();
        return { text: 'Answer through Fabric' };
      },
    });
    const page = new FakeAudioPage();
    const transcript: Array<{ speaker?: string; text: string }> = [];
    const config = {
      transcriptionProvider: 'meeting-stt',
      ttsProvider: 'meeting-tts',
      turnDebounceMs: 0,
      providers: {
        'fabric-stt': {
          inputSampleRate: 8_000,
          preRollMs: 0,
          minSpeechDurationMs: 20,
          silenceDurationMs: 100,
          language: 'en',
          model: 'scoped-stt-model',
        },
        'fabric-tts': { model: 'scoped-tts-model', voice: 'Puck', speed: 1.25 },
      },
    };
    const request = requestFor(page, (line) => transcript.push(line), { mode: 'agent', config });
    await factory.prepare(request);
    const participation = await factory.start(request);
    const speechFrame = Buffer.alloc(320);
    for (let offset = 0; offset < speechFrame.byteLength; offset += 2) speechFrame.writeInt16LE(10_000, offset);
    page.emitInput(1, Buffer.concat([speechFrame, Buffer.alloc(5 * 320)]));
    await consultationStarted;
    await flushPromises();
    await flushPromises();

    expect(sttInputs[0]).toMatchObject({
      contentType: 'audio/wav',
      languageHint: 'en',
      modelId: 'scoped-stt-model',
    });
    expect(ttsInputs[0]).toMatchObject({
      text: 'Answer through Fabric',
      outputFormat: 'wav',
      modelId: 'scoped-tts-model',
      voiceId: 'Puck',
      speed: 1.25,
    });
    expect(page.outputSampleRates).toEqual([16_000]);
    expect(transcript).toEqual([
      { speaker: 'Meeting audio', text: 'Question through Fabric' },
      { speaker: 'Zavorth', text: 'Answer through Fabric' },
    ]);
    await participation.stop();
  });

  it('scopes configuration by canonical provider id and removes every nested provider map', () => {
    const sttConfigs: Array<Readonly<Record<string, unknown>>> = [];
    const ttsConfigs: Array<Readonly<Record<string, unknown>>> = [];
    const transcription: MeetingTranscriptionProvider = {
      id: 'canonical-stt',
      aliases: ['stt-alias'],
      readiness: (config) => {
        sttConfigs.push(config);
        return { ready: true, message: 'STT ready.' };
      },
      hasCredentials: () => true,
      connect: async () => {
        throw new Error('Not used by this readiness test.');
      },
    };
    const speech: MeetingSpeechProvider = {
      id: 'canonical-tts',
      aliases: ['tts-alias'],
      readiness: (config) => {
        ttsConfigs.push(config);
        return { ready: true, message: 'TTS ready.' };
      },
      synthesize: async () => {
        throw new Error('Not used by this readiness test.');
      },
    };
    const factory = new CanonicalMeetingParticipationFactory({
      transcriptionProviders: [transcription],
      speechProviders: [speech],
      consultAgent: async () => ({ text: 'unused' }),
    });
    const config = {
      transcriptionProvider: 'stt-alias',
      ttsProvider: 'tts-alias',
      shared: 'preserved',
      providers: {
        'canonical-stt': { model: 'stt-model', sttOnly: true },
        'canonical-tts': { model: 'tts-model', ttsOnly: true },
        unrelated: { apiKey: 'must-not-cross-provider-boundaries' },
      },
    };

    expect(factory.readiness(config, 'agent').ready).toBe(true);
    expect(sttConfigs).toEqual([{
      transcriptionProvider: 'stt-alias',
      ttsProvider: 'tts-alias',
      shared: 'preserved',
      model: 'stt-model',
      sttOnly: true,
    }]);
    expect(ttsConfigs).toEqual([{
      transcriptionProvider: 'stt-alias',
      ttsProvider: 'tts-alias',
      shared: 'preserved',
      model: 'tts-model',
      ttsOnly: true,
    }]);
    expect(sttConfigs[0]).not.toHaveProperty('providers');
    expect(sttConfigs[0]).not.toHaveProperty('ttsOnly');
    expect(ttsConfigs[0]).not.toHaveProperty('sttOnly');
  });
});

async function flushPromises(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
}
