import { describe, expect, it } from '@jest/globals';
import type {
  ISpeechTranscriptionAdapter,
  SttTranscribeInput,
  SttTranscribeOutput,
} from '../../../src/domain/channels/infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';
import type { MeetingTranscriptionProviderEvents } from '../../../src/domain/meeting/MeetingAgentParticipationContract.js';
import { readMeetingPcm16Wav } from '../../../src/domain/meeting/MeetingPcm16Audio.js';
import {
  MeetingPcm16TranscriptionSession,
  type MeetingPcm16TranscriptionOptions,
} from '../../../src/domain/meeting/MeetingPcm16TranscriptionSession.js';

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
}

function transcript(text: string): SttTranscribeOutput {
  return {
    text,
    language: 'en',
    segments: [],
    providerEvidence: { providerId: 'fake-stt', modelId: 'fake-model', metadata: {} },
  };
}

class FakeSttAdapter implements ISpeechTranscriptionAdapter {
  readonly providerId = 'fake-stt';
  readonly transport = 'http' as const;
  readonly modelId = 'fake-model';
  readonly inputs: SttTranscribeInput[] = [];
  handler: (input: SttTranscribeInput) => Promise<SttTranscribeOutput> = async () => transcript('transcribed');

  isAvailable(): boolean {
    return true;
  }

  async transcribe(input: SttTranscribeInput): Promise<SttTranscribeOutput> {
    this.inputs.push(input);
    return await this.handler(input);
  }
}

function options(
  overrides: Partial<MeetingPcm16TranscriptionOptions> = {},
): MeetingPcm16TranscriptionOptions {
  return {
    sampleRate: 8_000,
    vadThreshold: 0.012,
    preRollMs: 40,
    minSpeechDurationMs: 40,
    silenceDurationMs: 40,
    maxUtteranceDurationMs: 1_000,
    languageHint: 'en',
    modelId: 'meeting-model',
    prompt: 'Meeting terms',
    ...overrides,
  };
}

function events(target: {
  transcripts?: string[];
  speechStarts?: number[];
  errors?: Error[];
} = {}): MeetingTranscriptionProviderEvents {
  return {
    onTranscript: (text) => target.transcripts?.push(text),
    onSpeechStart: () => target.speechStarts?.push(1),
    onError: (error) => target.errors?.push(error),
    onClose: () => {},
  };
}

function frame(speech: boolean): Buffer {
  const value = speech ? 10_000 : 0;
  const result = Buffer.alloc(320);
  for (let offset = 0; offset < result.byteLength; offset += 2) {
    result.writeInt16LE(value, offset);
  }
  return result;
}

async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
}

describe('MeetingPcm16TranscriptionSession', () => {
  it('segments across chunk boundaries with bounded pre-roll and normalized WAV input', async () => {
    const adapter = new FakeSttAdapter();
    const transcripts: string[] = [];
    const speechStarts: number[] = [];
    const session = new MeetingPcm16TranscriptionSession(
      adapter,
      options(),
      events({ transcripts, speechStarts }),
    );
    const firstSpeech = frame(true);

    session.sendInput(Buffer.concat([frame(false), frame(false), frame(false), firstSpeech.subarray(0, 100)]));
    session.sendInput(Buffer.concat([
      firstSpeech.subarray(100),
      frame(true),
      frame(false),
      frame(false),
    ]));
    await settle();

    expect(speechStarts).toHaveLength(1);
    expect(transcripts).toEqual(['transcribed']);
    expect(adapter.inputs).toHaveLength(1);
    const input = adapter.inputs[0];
    expect(input).toMatchObject({
      contentType: 'audio/wav',
      languageHint: 'en',
      modelId: 'meeting-model',
      prompt: 'Meeting terms',
    });
    const wav = readMeetingPcm16Wav(input?.audio ?? Buffer.alloc(0));
    expect(wav.sampleRate).toBe(8_000);
    expect(wav.audio.byteLength).toBe(6 * 320);
    expect(wav.audio.subarray(0, 640).equals(Buffer.alloc(640))).toBe(true);
    expect(wav.audio.subarray(640, 1_280).equals(Buffer.concat([frame(true), frame(true)]))).toBe(true);
    await session.close();
  });

  it('flushes continuous speech at the maximum utterance duration', async () => {
    const adapter = new FakeSttAdapter();
    const session = new MeetingPcm16TranscriptionSession(
      adapter,
      options({ preRollMs: 0, minSpeechDurationMs: 20, maxUtteranceDurationMs: 60 }),
      events(),
    );

    session.sendInput(Buffer.concat(Array.from({ length: 7 }, () => frame(true))));
    await settle();

    expect(adapter.inputs).toHaveLength(2);
    for (const input of adapter.inputs) {
      expect(readMeetingPcm16Wav(input.audio).audio.byteLength).toBe(3 * 320);
    }
    await session.close();
  });

  it('discards speech bursts shorter than the configured minimum', async () => {
    const adapter = new FakeSttAdapter();
    const session = new MeetingPcm16TranscriptionSession(
      adapter,
      options({ preRollMs: 0 }),
      events(),
    );

    session.sendInput(Buffer.concat([frame(true), frame(false), frame(false)]));
    await settle();

    expect(adapter.inputs).toEqual([]);
    await session.close();
  });

  it('aborts provider work on close and suppresses a late transcript', async () => {
    const adapter = new FakeSttAdapter();
    const pending = deferred<SttTranscribeOutput>();
    adapter.handler = () => pending.promise;
    const transcripts: string[] = [];
    const session = new MeetingPcm16TranscriptionSession(
      adapter,
      options({ preRollMs: 0, minSpeechDurationMs: 20 }),
      events({ transcripts }),
    );
    session.sendInput(Buffer.concat([frame(true), frame(false), frame(false)]));
    await settle();

    const closing = session.close();
    expect(adapter.inputs[0]?.signal?.aborted).toBe(true);
    pending.resolve(transcript('late transcript'));
    await closing;

    expect(transcripts).toEqual([]);
    expect(session.isConnected()).toBe(false);
  });

  it('fails closed once on provider errors and invalid input', async () => {
    const adapter = new FakeSttAdapter();
    adapter.handler = async () => {
      throw new Error('provider failed');
    };
    const errors: Error[] = [];
    const session = new MeetingPcm16TranscriptionSession(
      adapter,
      options({ preRollMs: 0, minSpeechDurationMs: 20 }),
      events({ errors }),
    );
    session.sendInput(Buffer.concat([frame(true), frame(false), frame(false)]));
    await settle();

    expect(session.isConnected()).toBe(false);
    expect(errors.map((error) => error.message)).toEqual(['provider failed']);
    session.sendInput(frame(true));
    expect(errors).toHaveLength(1);
    await session.close();

    const invalidErrors: Error[] = [];
    const invalid = new MeetingPcm16TranscriptionSession(adapter, options(), events({ errors: invalidErrors }));
    invalid.sendInput(Buffer.alloc(3));
    invalid.sendInput(Buffer.alloc(512_002));
    expect(invalidErrors).toHaveLength(1);
    expect(invalidErrors[0]?.message).toContain('invalid or oversized PCM16');
    await invalid.close();
  });

  it('bounds queued audio while a provider transcript is pending', async () => {
    const adapter = new FakeSttAdapter();
    const pending = deferred<SttTranscribeOutput>();
    adapter.handler = () => pending.promise;
    const errors: Error[] = [];
    const session = new MeetingPcm16TranscriptionSession(
      adapter,
      options({ preRollMs: 0, minSpeechDurationMs: 20, silenceDurationMs: 5_000 }),
      events({ errors }),
    );
    const maximumChunk = Buffer.alloc(512_000, 0x11);

    for (let index = 0; index < 23 && session.isConnected(); index += 1) {
      session.sendInput(maximumChunk);
    }

    expect(errors.map((error) => error.message)).toEqual([
      'Meeting STT backpressure limit exceeded while waiting for provider transcripts.',
    ]);
    expect(session.isConnected()).toBe(false);
    pending.resolve(transcript('discarded'));
    await session.close();
  });
});
