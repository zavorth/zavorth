import { describe, expect, it } from '@jest/globals';
import { builtinSttProviderConfigs } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/builtinSttProviderConfigs.js';

describe('builtinSttProviderConfigs', () => {
  it('declares PCM16 WAV Meeting input only through provider capability metadata', () => {
    const configs = builtinSttProviderConfigs();

    expect(configs.map((config) => config.providerId)).toEqual([
      'openai',
      'deepgram',
      'gemini',
      'azure',
      'whisper.cpp',
    ]);
    for (const config of configs) {
      expect(config.meeting?.pcm16WavInput).toBe(true);
    }
  });

  it('keeps Gemini STT declarative with effective model placement and canonical aliases', () => {
    const gemini = builtinSttProviderConfigs().find((config) => config.providerId === 'gemini');

    expect(gemini).toMatchObject({
      transport: 'http',
      transcribeUrl: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
      requestStyle: 'template',
      authHeaderName: 'x-goog-api-key',
      authScheme: null,
      apiKeyEnvVar: 'GEMINI_API_KEY',
      apiKeyEnvVarAliases: ['GOOGLE_API_KEY'],
      modelId: process.env.GEMINI_STT_MODEL || 'gemini-2.5-flash',
      meeting: { pcm16WavInput: true, aliases: ['google'] },
    });
    expect(gemini && 'transcribeUrl' in gemini ? gemini.transcribeUrl : '').not.toContain('{apiKey}');
    expect(String(gemini && 'payloadTemplate' in gemini ? gemini.payloadTemplate : '')).toContain('inline_data');
  });

  it('keeps the local engine compatible and the OpenAI-compatible alias explicit', () => {
    const configs = builtinSttProviderConfigs();

    expect(configs.find((config) => config.providerId === 'openai')?.meeting?.aliases).toContain(
      'openai-compatible-whisper',
    );
    expect(configs.find((config) => config.providerId === 'whisper.cpp')?.meeting?.pcm16WavInput).toBe(true);
  });
});
