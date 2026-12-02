import { describe, expect, it } from '@jest/globals';
import type {
  ISpeechTranscriptionAdapter,
  SttTranscribeInput,
  SttTranscribeOutput,
} from '../../../src/domain/channels/infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';
import type {
  ISpeechSynthesisAdapter,
  TtsSynthesizeInput,
  TtsSynthesizeOutput,
} from '../../../src/domain/channels/infrastructure/adapters/speech/tts/SpeechSynthesisContract.js';
import {
  describeSpeechSynthesisAdapter,
  describeSpeechTranscriptionAdapter,
} from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricAbsorption.js';
import { AdapterFabricRegistry } from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import {
  resolveFabricMeetingSpeechProvider,
  resolveFabricMeetingTranscriptionProvider,
} from '../../../src/domain/meeting/FabricMeetingProviderAdapters.js';
import { wrapMeetingPcm16Wav } from '../../../src/domain/meeting/MeetingPcm16Audio.js';

function transcript(providerId: string, text = 'Fabric transcript'): SttTranscribeOutput {
  return {
    text,
    language: 'en',
    segments: [],
    providerEvidence: { providerId, modelId: 'default-stt', metadata: {} },
  };
}

class FakeSttAdapter implements ISpeechTranscriptionAdapter {
  readonly transport = 'http' as const;
  readonly modelId = 'default-stt';
  readonly inputs: SttTranscribeInput[] = [];
  available = true;
  credentials = true;

  constructor(
    readonly providerId: string,
    readonly meetingCapabilities?: ISpeechTranscriptionAdapter['meetingCapabilities'],
  ) {}

  isAvailable(): boolean {
    return this.available;
  }

  hasCredentials(): boolean {
    return this.credentials;
  }

  async transcribe(input: SttTranscribeInput): Promise<SttTranscribeOutput> {
    this.inputs.push(input);
    return transcript(this.providerId);
  }
}

class FakeTtsAdapter implements ISpeechSynthesisAdapter {
  readonly transport = 'http' as const;
  readonly modelId = 'default-tts';
  readonly defaultVoiceId = 'Kore';
  readonly inputs: TtsSynthesizeInput[] = [];
  available = true;
  credentials = true;
  handler: (input: TtsSynthesizeInput) => Promise<TtsSynthesizeOutput> = async (input) => ({
    audio: wrapMeetingPcm16Wav(Buffer.from([1, 0, 2, 0]), 24_000),
    format: 'wav',
    contentType: 'audio/wav',
    providerEvidence: { providerId: this.providerId, modelId: input.modelId ?? null, metadata: {} },
  });

  constructor(
    readonly providerId: string,
    readonly meetingCapabilities?: ISpeechSynthesisAdapter['meetingCapabilities'],
  ) {}

  isAvailable(): boolean {
    return this.available;
  }

  hasCredentials(): boolean {
    return this.credentials;
  }

  listVoices() {
    return [];
  }

  async synthesize(input: TtsSynthesizeInput): Promise<TtsSynthesizeOutput> {
    this.inputs.push(input);
    return await this.handler(input);
  }
}

function pcmFrame(speech: boolean): Buffer {
  const result = Buffer.alloc(320);
  if (speech) {
    for (let offset = 0; offset < result.byteLength; offset += 2) result.writeInt16LE(10_000, offset);
  }
  return result;
}

async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
}

describe('FabricMeetingProviderAdapters', () => {
  it('resolves an STT alias to its canonical provider and forwards scoped Meeting options', async () => {
    const adapter = new FakeSttAdapter('gemini', { pcm16WavInput: true, aliases: ['google'] });
    const fabric = new AdapterFabricRegistry();
    fabric.register(describeSpeechTranscriptionAdapter(adapter));
    const resolution = resolveFabricMeetingTranscriptionProvider(fabric, 'GOOGLE');

    expect(resolution.error).toBeUndefined();
    expect(resolution.provider?.id).toBe('gemini');
    expect(resolution.provider?.readiness?.({}).ready).toBe(true);
    const session = await resolution.provider?.connect({
      config: {
        inputSampleRate: 8_000,
        preRollMs: 0,
        minSpeechDurationMs: 20,
        silenceDurationMs: 100,
        language: 'en',
        model: 'meeting-stt-model',
      },
      events: { onTranscript: () => {}, onError: () => {}, onClose: () => {} },
    });
    session?.sendInput(Buffer.concat([
      pcmFrame(true),
      ...Array.from({ length: 5 }, () => pcmFrame(false)),
    ]));
    await settle();

    expect(adapter.inputs[0]).toMatchObject({
      contentType: 'audio/wav',
      languageHint: 'en',
      modelId: 'meeting-stt-model',
    });
    await session?.close();
  });

  it('adapts TTS configuration to mono PCM16 audio and propagates cancellation', async () => {
    const adapter = new FakeTtsAdapter('gemini', { pcm16WavOutput: true, aliases: ['google'] });
    const fabric = new AdapterFabricRegistry();
    fabric.register(describeSpeechSynthesisAdapter(adapter));
    const provider = resolveFabricMeetingSpeechProvider(fabric, 'google').provider;

    await expect(provider?.synthesize({
      text: 'Hello',
      config: { modelId: 'meeting-tts-model', voice: 'Puck', speed: 1.25, languageHint: 'en-US' },
    })).resolves.toEqual({ audio: Buffer.from([1, 0, 2, 0]), sampleRate: 24_000 });
    expect(adapter.inputs[0]).toMatchObject({
      text: 'Hello',
      outputFormat: 'wav',
      modelId: 'meeting-tts-model',
      voiceId: 'Puck',
      speed: 1.25,
      language: 'en-US',
    });

    const controller = new AbortController();
    let finish!: (output: TtsSynthesizeOutput) => void;
    adapter.handler = () => new Promise<TtsSynthesizeOutput>((resolve) => {
      finish = resolve;
    });
    const interrupted = provider?.synthesize({ text: 'Interrupted', config: {}, signal: controller.signal });
    await Promise.resolve();
    controller.abort(new Error('Participant interrupted.'));
    finish({
      audio: wrapMeetingPcm16Wav(Buffer.from([3, 0]), 24_000),
      format: 'wav',
      contentType: 'audio/wav',
      providerEvidence: { providerId: 'gemini', modelId: null, metadata: {} },
    });
    await expect(interrupted).rejects.toThrow('Participant interrupted.');
  });

  it('fails closed for missing capabilities, malformed contracts, and ambiguous aliases', () => {
    const fabric = new AdapterFabricRegistry();
    fabric.register(describeSpeechTranscriptionAdapter(new FakeSttAdapter('undeclared')));
    fabric.register(describeSpeechSynthesisAdapter(new FakeTtsAdapter('first', {
      pcm16WavOutput: true,
      aliases: ['shared'],
    })));
    fabric.register(describeSpeechSynthesisAdapter(new FakeTtsAdapter('second', {
      pcm16WavOutput: true,
      aliases: ['shared'],
    })));
    fabric.register({
      adapterId: 'transcription:malformed',
      providerId: 'malformed',
      modality: 'transcription',
      delivery: 'sync',
      inputs: ['audio'],
      adapter: {},
      metadata: { meeting: { pcm16WavInput: true } },
    });

    expect(resolveFabricMeetingTranscriptionProvider(fabric, 'undeclared').error).toContain(
      'does not declare Meeting pcm16WavInput support',
    );
    expect(resolveFabricMeetingTranscriptionProvider(fabric, 'malformed').error).toContain(
      'does not implement the speech transcription contract',
    );
    expect(resolveFabricMeetingSpeechProvider(fabric, 'shared').error).toContain('selection is ambiguous');
    expect(resolveFabricMeetingTranscriptionProvider(fabric, 'missing')).toEqual({});
  });

  it('reports unavailable adapters, missing credentials, and invalid configuration before execution', async () => {
    const stt = new FakeSttAdapter('stt', { pcm16WavInput: true });
    const tts = new FakeTtsAdapter('tts', { pcm16WavOutput: true });
    const fabric = new AdapterFabricRegistry();
    fabric.register(describeSpeechTranscriptionAdapter(stt));
    fabric.register(describeSpeechSynthesisAdapter(tts));
    const sttProvider = resolveFabricMeetingTranscriptionProvider(fabric, 'stt').provider;
    const ttsProvider = resolveFabricMeetingSpeechProvider(fabric, 'tts').provider;

    stt.credentials = false;
    expect(sttProvider?.readiness?.({})).toMatchObject({ ready: false, code: 'realtime_credentials_required' });
    stt.credentials = true;
    stt.available = false;
    expect(sttProvider?.readiness?.({})).toMatchObject({ ready: false, code: 'realtime_unavailable' });
    expect(ttsProvider?.readiness({ speed: 3 })).toMatchObject({
      ready: false,
      code: 'realtime_unavailable',
      message: expect.stringContaining('speed'),
    });
    await expect(ttsProvider?.synthesize({ text: 'no', config: { speed: 3 } })).rejects.toThrow('speed');
    expect(tts.inputs).toEqual([]);
  });

  it('rejects synthesis output that is not mono PCM16 WAV', async () => {
    const adapter = new FakeTtsAdapter('tts', { pcm16WavOutput: true });
    adapter.handler = async () => ({
      audio: wrapMeetingPcm16Wav(Buffer.from([1, 0, 2, 0]), 24_000, 2),
      format: 'wav',
      contentType: 'audio/wav',
      providerEvidence: { providerId: 'tts', modelId: null, metadata: {} },
    });
    const fabric = new AdapterFabricRegistry();
    fabric.register(describeSpeechSynthesisAdapter(adapter));
    const provider = resolveFabricMeetingSpeechProvider(fabric, 'tts').provider;

    await expect(provider?.synthesize({ text: 'invalid', config: {} })).rejects.toThrow('mono PCM16 WAV');
  });
});
