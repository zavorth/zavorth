import { describe, it, expect, beforeEach } from '@jest/globals';
import { AudioTranscriptionService } from '../../../../src/domain/channels/application/AudioTranscriptionService.js';
import { SttBackendRegistry } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/SttBackendRegistry.js';
import { type ISpeechTranscriptionAdapter, type SttTranscribeInput, type SttTranscribeOutput } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';

class MockSttAdapter implements ISpeechTranscriptionAdapter {
  constructor(
    public readonly providerId: string,
    public readonly transport = 'http' as const,
    private readonly shouldFail = false,
    private readonly outputText = 'Hello world transcription',
    private readonly outputLanguage: string | null = 'en'
  ) {}

  async transcribe(_input: SttTranscribeInput): Promise<SttTranscribeOutput> {
    if (this.shouldFail) {
      throw new Error(`Provider ${this.providerId} rate limit exceeded`);
    }
    return {
      text: this.outputText,
      language: this.outputLanguage,
      durationSeconds: 2.5,
      words: [],
      segments: [],
    };
  }
}

/** A two kilobyte mono wav that the preflight accepts as audible speech. */
function audibleWav(): Buffer {
  const buf = Buffer.alloc(2048);
  buf.write('RIFF', 0);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt16LE(16000, 24); // 16kHz
  buf.writeUInt32LE(32000, 28);
  buf.writeUInt32LE(2, 32);
  buf.writeUInt16LE(16, 34); // 16 bits
  buf.write('data', 36);
  buf.writeUInt32LE(2000, 40);
  for (let i = 44; i < 2048; i += 2) {
    buf.writeInt16LE(10000, i); // non-silent sample
  }
  return buf;
}

describe('AudioTranscriptionService (Vendor-Agnostic)', () => {
  let registry: SttBackendRegistry;
  let service: AudioTranscriptionService;

  beforeEach(() => {
    registry = new SttBackendRegistry();
    service = new AudioTranscriptionService({ registry });
  });

  it('should fail cleanly when audio buffer is empty or too small', async () => {
    const res = await service.transcribe({
      audio: Buffer.alloc(0),
      mimeType: 'audio/wav',
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('empty');
  });

  it('should delegate to registered custom STT adapter without vendor bias', async () => {
    const mockAdapter = new MockSttAdapter('assemblyai', 'http', false, 'Clean agnostic transcript text');
    registry.registerAdapter(mockAdapter);

    const res = await service.transcribe({
      audio: audibleWav(),
      mimeType: 'audio/wav',
      allowLegacyCascade: true,
    });

    expect(res.ok).toBe(true);
    expect(res.text).toBe('Clean agnostic transcript text');
    expect(res.provider).toBe('assemblyai');
  });

  it('should gracefully fallback across multiple registered providers', async () => {
    const failingAdapter = new MockSttAdapter('primary-stt', 'http', true);
    const fallbackAdapter = new MockSttAdapter('fallback-stt', 'http', false, 'Fallback transcript succeeded');
    registry.registerAdapter(failingAdapter);
    registry.registerAdapter(fallbackAdapter);

    const res = await service.transcribe({
      audio: audibleWav(),
      mimeType: 'audio/wav',
      allowLegacyCascade: true,
    });

    expect(res.ok).toBe(true);
    expect(res.text).toBe('Fallback transcript succeeded');
    expect(res.provider).toBe('fallback-stt');
    expect(res.attempts.length).toBe(2);
    expect(res.attempts[0].status).toBe('failed');
    expect(res.attempts[1].status).toBe('succeeded');
  });

  it('carries the language the provider detected', async () => {
    registry.registerAdapter(
      new MockSttAdapter('assemblyai', 'http', false, 'Clean agnostic transcript text', 'pt-BR'),
    );

    const res = await service.transcribe({
      audio: audibleWav(),
      mimeType: 'audio/wav',
      allowLegacyCascade: true,
    });

    expect(res.ok).toBe(true);
    expect(res.language).toBe('pt-BR');
  });

  it('falls back to the requested language when the provider reports none', async () => {
    registry.registerAdapter(
      new MockSttAdapter('assemblyai', 'http', false, 'Texto transcrito', null),
    );

    const res = await service.transcribe({
      audio: audibleWav(),
      mimeType: 'audio/wav',
      language: 'pt',
      allowLegacyCascade: true,
    });

    expect(res.ok).toBe(true);
    expect(res.language).toBe('pt');
  });

  it('reports no language when neither the provider nor the caller knows one', async () => {
    registry.registerAdapter(
      new MockSttAdapter('assemblyai', 'http', false, 'Texto transcrito', null),
    );

    const res = await service.transcribe({
      audio: audibleWav(),
      mimeType: 'audio/wav',
      allowLegacyCascade: true,
    });

    expect(res.ok).toBe(true);
    expect(res.language).toBeNull();
  });

  it('reports no language when the transcription fails', async () => {
    registry.registerAdapter(new MockSttAdapter('assemblyai', 'http', true));

    const res = await service.transcribe({
      audio: audibleWav(),
      mimeType: 'audio/wav',
      allowLegacyCascade: true,
    });

    expect(res.ok).toBe(false);
    expect(res.language).toBeNull();
  });
});
