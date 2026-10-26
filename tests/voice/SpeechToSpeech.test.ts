import { LocalSpeechToSpeechAdapter } from '../../src/domain/channels/voice/LocalSpeechToSpeechAdapter.js';
import { createDuplexSpeechToSpeechHandler } from '../../src/domain/channels/voice/DuplexSpeechToSpeechHandler.js';

describe('LocalSpeechToSpeechAdapter', () => {
  it('stays unconfigured without an explicit endpoint', () => {
    const adapter = new LocalSpeechToSpeechAdapter({ env: {} });
    expect(adapter.isConfigured()).toBe(false);
  });

  it('sends multipart audio to an operator-configured endpoint', async () => {
    const fetchImpl = jest.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe('POST');
      expect(init?.body).toBeInstanceOf(FormData);
      return new Response(Buffer.from('reply-audio'), {
        status: 200,
        headers: {
          'content-type': 'audio/wav',
          'x-reply-transcript': 'hello from s2s',
        },
      });
    });
    const adapter = new LocalSpeechToSpeechAdapter({
      config: { endpoint: 'http://127.0.0.1:9090/s2s', model: 'local-model' },
      fetchImpl,
    });

    const result = await adapter.synthesizeReply({
      audio: Buffer.from('input-audio'),
      mimeType: 'audio/wav',
      sessionId: 'session-1',
      language: 'pt',
    });

    expect(result.ok).toBe(true);
    expect(result.replyAudio?.toString()).toBe('reply-audio');
    expect(result.replyTranscript).toBe('hello from s2s');
    expect(result.replyMimeType).toBe('audio/wav');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('returns an honest failure for a non-2xx endpoint response', async () => {
    const adapter = new LocalSpeechToSpeechAdapter({
      config: { endpoint: 'http://127.0.0.1:9090/s2s' },
      fetchImpl: async () => new Response('bad gateway', { status: 502 }),
    });

    const result = await adapter.synthesizeReply({
      audio: Buffer.from('input-audio'),
      mimeType: 'audio/wav',
      sessionId: 'session-1',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('502');
    expect(result.replyAudio).toBeNull();
  });
});

describe('createDuplexSpeechToSpeechHandler', () => {
  it('returns direct audio and transcripts from a configured provider', async () => {
    const handler = createDuplexSpeechToSpeechHandler({
      provider: {
        id: 'fake-s2s',
        label: 'Fake',
        isConfigured: () => true,
        synthesizeReply: async () => ({
          ok: true,
          replyAudio: Buffer.from('reply'),
          replyMimeType: 'audio/wav',
          replyTranscript: 'reply text',
          inputTranscript: 'input text',
          provider: 'fake-s2s',
          model: 'fake',
          latencyMs: 4,
          error: null,
        }),
      },
    });

    const result = await handler({
      sessionId: 'session-1',
      surface: 'test',
      audio: Buffer.from('input'),
      mimeType: 'audio/wav',
    });

    expect(result.ok).toBe(true);
    expect(result.fallback).toBe('handled');
    expect(result.replyAudioBase64).toBe(Buffer.from('reply').toString('base64'));
    expect(result.replyTranscript).toBe('reply text');
  });

  it('falls back when the provider is unavailable', async () => {
    const handler = createDuplexSpeechToSpeechHandler({
      provider: {
        id: 'missing-s2s',
        label: 'Missing',
        isConfigured: () => false,
        synthesizeReply: jest.fn(),
      },
    });

    const result = await handler({
      sessionId: 'session-1',
      surface: 'test',
      audio: Buffer.from('input'),
      mimeType: 'audio/wav',
    });

    expect(result.ok).toBe(false);
    expect(result.fallback).toBe('classic');
    expect(result.error).toBe('s2s_not_configured');
  });
});
