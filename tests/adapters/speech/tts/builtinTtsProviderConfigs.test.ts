import { builtinTtsProviderConfigs } from '../../../../src/domain/channels/infrastructure/adapters/speech/tts/builtinTtsProviderConfigs.js';

describe('builtinTtsProviderConfigs', () => {
  it('registers the builtin providers', () => {
    const configs = builtinTtsProviderConfigs();
    const ids = configs.map((c) => c.providerId);
    expect(ids).toEqual(expect.arrayContaining(['local', 'azure', 'elevenlabs', 'gemini', 'deepgram', 'mlx']));
  });

  it('uses correct Japanese and Chinese Azure voices (honesty fix)', () => {
    const azure = builtinTtsProviderConfigs().find((c) => c.providerId === 'azure')!;
    const voiceIds = azure.voices!.map((v) => v.id);
    expect(voiceIds).toContain('ja-JP-NanamiNeural');
    expect(voiceIds).not.toContain('already-JP-NanamiNeural');
    expect(voiceIds).toContain('zh-CN-XiaoxiaoNeural');
  });

  it('configures Gemini to request real PCM16 audio (honesty fix)', () => {
    const gemini = builtinTtsProviderConfigs().find((c) => c.providerId === 'gemini')!;
    expect(gemini.transport).toBe('http');
    if (gemini.transport !== 'http') throw new Error('Gemini must use the HTTP transport.');
    expect(gemini.audioSource).toBe('pcm16-json');
    expect(gemini.modelId).toBe(process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts');
    expect(gemini.authQueryParam).toBe('key');
    expect(gemini.apiKeyEnvVarAliases).toEqual(['GOOGLE_API_KEY']);
    expect(gemini.synthesizeUrl).toContain('/models/{model}:generateContent');
    expect(gemini.synthesizeUrl).not.toContain('{apiKey}');
    expect(gemini.meeting).toEqual({ pcm16WavOutput: true, aliases: ['google'] });
    expect(String(gemini.payloadTemplate)).toContain('responseModalities');
  });

  it('exposes apiKeyEnvVar for cloud providers and none for local', () => {
    const configs = builtinTtsProviderConfigs();
    const azure = configs.find((c) => c.providerId === 'azure')!;
    const elevenlabs = configs.find((c) => c.providerId === 'elevenlabs')!;
    const local = configs.find((c) => c.providerId === 'local')!;
    expect(azure.apiKeyEnvVar).toBe('AZURE_SPEECH_KEY');
    expect(elevenlabs.apiKeyEnvVar).toBe('ELEVENLABS_API_KEY');
    expect(local.apiKeyEnvVar).toBeUndefined();
  });

  it('limits built-in Meeting synthesis to declared mono PCM16 WAV providers', () => {
    const configs = builtinTtsProviderConfigs();
    const compatible = configs.filter((config) => config.meeting?.pcm16WavOutput === true);

    expect(compatible.map((config) => config.providerId)).toEqual(['local', 'gemini']);
    expect(configs.find((config) => config.providerId === 'local')?.meeting?.aliases).toContain('native-os');
  });
});
