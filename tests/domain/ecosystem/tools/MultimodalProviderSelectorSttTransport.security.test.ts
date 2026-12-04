import fs from 'fs';
import path from 'path';
import { builtinSttProviderConfigs } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/builtinSttProviderConfigs.js';
import { HttpTranscriptionAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/HttpTranscriptionAdapter.js';
import type { HttpSttProviderConfig } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/SttProviderConfigSchema.js';

/**
 * Transport security regression for the Gemini STT path: the transcription
 * request must send the API key in the `x-goog-api-key` header (exactly like
 * the vision path) and never in the URL query (`?key=...`), where it leaks
 * into logs, proxies and shell history.
 *
 * The suite exercises the canonical HTTP adapter with a fake fetch, so the
 * assertion covers the real request construction. No network IO happens here.
 * The key value below is a test fake, never a live secret.
 */

const FAKE_KEY = 'fake-key-for-test';
const CONFIG_SOURCE = path.resolve(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  'src',
  'domain',
  'channels',
  'infrastructure',
  'adapters',
  'speech',
  'stt',
  'builtinSttProviderConfigs.ts',
);

function geminiConfig(): HttpSttProviderConfig {
  const config = builtinSttProviderConfigs().find((entry) => entry.providerId === 'gemini');
  expect(config?.transport).toBe('http');
  return config as HttpSttProviderConfig;
}

describe('Gemini STT transport (secret out of the URL)', () => {
  it('declares header auth and no key placeholder in the builtin URL', () => {
    const config = geminiConfig();

    expect(config.transcribeUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    );
    expect(config.transcribeUrl).not.toContain('key=');
    expect(config.transcribeUrl).not.toContain('{apiKey}');
    expect(config.authHeaderName).toBe('x-goog-api-key');
    expect(config.authScheme).toBeNull();
  });

  it('sends the key in the header and never in the URL or body', async () => {
    const originalKey = process.env.GEMINI_API_KEY;
    const originalModel = process.env.GEMINI_STT_MODEL;
    process.env.GEMINI_API_KEY = FAKE_KEY;
    delete process.env.GEMINI_STT_MODEL;
    try {
      let observedUrl = '';
      let observedInit: RequestInit | undefined;
      const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
        observedUrl = String(url);
        observedInit = init;
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'transcribed audio' }] } }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }) as typeof fetch;

      const config = geminiConfig();
      const adapter = new HttpTranscriptionAdapter(config, { fetch: fakeFetch });
      const result = await adapter.transcribe({
        audio: Buffer.from('fake audio bytes'),
        contentType: 'audio/wav',
      });

      expect(result.text).toBe('transcribed audio');
      // The template placeholder is expanded at request time with the
      // configured (or builtin default) model: the wire URL is concrete.
      expect(observedUrl).not.toContain('{model}');
      expect(observedUrl).toContain('/models/gemini-2.5-flash:generateContent');
      expect(observedUrl).not.toContain('key=');
      expect(observedUrl).not.toContain(FAKE_KEY);

      const headers = (observedInit?.headers ?? {}) as Record<string, string>;
      expect(headers['x-goog-api-key']).toBe(FAKE_KEY);

      // The key value travels exactly once: inside the header.
      const argsCarryingTheKey = Object.entries(headers)
        .filter(([, value]) => value.includes(FAKE_KEY))
        .map(([name]) => name);
      expect(argsCarryingTheKey).toEqual(['x-goog-api-key']);
      expect(String(observedInit?.body ?? '')).not.toContain(FAKE_KEY);
    } finally {
      if (originalKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = originalKey;
      }
      if (originalModel === undefined) {
        delete process.env.GEMINI_STT_MODEL;
      } else {
        process.env.GEMINI_STT_MODEL = originalModel;
      }
    }
  });

  it('keeps the regression locked at source level: no key in any Gemini URL', () => {
    const source = fs.readFileSync(CONFIG_SOURCE, 'utf8');

    expect(source).not.toContain(':generateContent?key=');
    expect(source).toContain("authHeaderName: 'x-goog-api-key'");
  });
});
