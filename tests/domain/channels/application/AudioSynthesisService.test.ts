import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';

import { config } from '../../../../src/shared/config/index';
import { AudioSynthesisService, type MsEdgeTTSModule } from '../../../../src/domain/channels/application/AudioSynthesisService.js';
import { CapabilityUnavailableError } from '../../../../src/domain/ecosystem/application/OptionalCapabilityGuard.js';
import { TtsBackendRegistry } from '../../../../src/domain/channels/infrastructure/adapters/speech/tts/TtsBackendRegistry.js';
import { type ISpeechSynthesisAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/tts/SpeechSynthesisContract.js';

type EdgeTtsFake = {
  MsEdgeTTS: MsEdgeTTSModule;
  setMetadata: jest.Mock;
  toStream: jest.Mock;
  close: jest.Mock;
};

function buildEdgeTtsFake(): EdgeTtsFake {
  const setMetadata = jest.fn(async () => undefined);
  const toStream = jest.fn(() => ({
    audioStream: Readable.from([Buffer.from('edge-audio')]),
  }));
  const close = jest.fn();
  class FakeMsEdgeTTS {
    public setMetadata = setMetadata;
    public toStream = toStream;
    public close = close;
  }
  return { MsEdgeTTS: FakeMsEdgeTTS as unknown as MsEdgeTTSModule, setMetadata, toStream, close };
}

function buildVoiceTelemetryFake() {
  return {
    recordSuccess: jest.fn(async () => undefined),
    recordFailure: jest.fn(async () => undefined),
  };
}

function buildGeminiTestAdapter(audio: Buffer = Buffer.from('gemini-audio')): ISpeechSynthesisAdapter {
  return {
    providerId: 'gemini',
    transport: 'http',
    modelId: 'gemini-2.5-flash',
    defaultVoiceId: 'Kore',
    isAvailable: () => true,
    listVoices: () => [{ id: 'Kore', name: 'Kore', language: 'en-US', gender: 'female' }],
    synthesize: jest.fn(async () => ({
      audio,
      format: 'wav',
      contentType: 'audio/wav',
      providerEvidence: { providerId: 'gemini', modelId: 'gemini-2.5-flash', metadata: {} },
    })),
  };
}

function buildTtsRegistry(...adapters: ISpeechSynthesisAdapter[]): TtsBackendRegistry {
  const registry = new TtsBackendRegistry();
  for (const adapter of adapters) {
    registry.registerAdapter(adapter);
  }
  return registry;
}

describe('AudioSynthesisService', () => {
  let tmpDir: string;
  let generatedFiles: string[];

  beforeEach(async () => {
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-audio-synthesis-'));
    generatedFiles = [];
  });

  afterEach(async () => {
    await Promise.all(
      generatedFiles.map((filePath) => fs.promises.rm(filePath, { force: true }).catch(() => undefined)),
    );
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  });

  function track(filePath: string | null): void {
    if (filePath) {
      generatedFiles.push(filePath);
    }
  }

  it('prefers Edge-TTS for short telegram replies when the local voice matches the language', async () => {
    const edge = buildEdgeTtsFake();
    const voiceTelemetryService = buildVoiceTelemetryFake();
    const geminiAdapter = buildGeminiTestAdapter();
    const service = new AudioSynthesisService({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      voiceTelemetryService,
      loadEdgeTts: async () => ({ MsEdgeTTS: edge.MsEdgeTTS }),
      tmpDir,
    });

    const output = await service.synthesize('Short telegram answer.', {
      surface: 'telegram',
      preferredLanguageCode: 'en-US',
      policyHint: 'short_reply',
    });

    track(output);
    expect(output).toMatch(/tts_.*\.mp3$/);
    expect(edge.setMetadata).toHaveBeenCalledWith(config.ttsVoiceEnglish || config.ttsVoice, 'audio-24khz-48kbitrate-mono-mp3');
    expect(geminiAdapter.synthesize).not.toHaveBeenCalled();
    expect(voiceTelemetryService.recordSuccess).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'edge-tts',
      surface: 'telegram',
      requestedBy: 'system',
      mimeType: 'audio/mpeg',
    }));
  });

  it('prefers the registry fallback provider for long replies', async () => {
    const loadEdgeTts = jest.fn(async () => {
      throw new Error('edge should not run for a long reply');
    });
    const geminiAdapter = buildGeminiTestAdapter();
    const service = new AudioSynthesisService({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      loadEdgeTts,
      tmpDir,
    });

    const output = await service.synthesize('A'.repeat(700), {
      preferredLanguageCode: 'en-US',
      policyHint: 'long_reply',
    });

    expect(output).toMatch(/tts_gemini_.*\.wav$/);
    track(output);
    expect(fs.existsSync(output!)).toBe(true);
    expect(fs.readFileSync(output!)).toEqual(Buffer.from('gemini-audio'));
    expect(geminiAdapter.synthesize).toHaveBeenCalledWith(expect.objectContaining({
      text: 'A'.repeat(700),
      language: 'en-US',
    }));
    expect(loadEdgeTts).not.toHaveBeenCalled();
  });

  it('honors forceProvider over the short-reply policy', async () => {
    const loadEdgeTts = jest.fn(async () => {
      throw new Error('edge should not run when a registry provider is forced');
    });
    const geminiAdapter = buildGeminiTestAdapter();
    const service = new AudioSynthesisService({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      loadEdgeTts,
      tmpDir,
    });

    const output = await service.synthesize('Tiny.', { forceProvider: 'gemini' });

    expect(output).toMatch(/tts_gemini_.*\.wav$/);
    track(output);
    expect(loadEdgeTts).not.toHaveBeenCalled();
  });

  it('prefers the registry fallback provider when the requested language has no matching Edge voice', async () => {
    const loadEdgeTts = jest.fn(async () => {
      throw new Error('edge should not run on language mismatch');
    });
    const geminiAdapter = buildGeminiTestAdapter();
    const service = new AudioSynthesisService({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      loadEdgeTts,
      tmpDir,
    });

    const output = await service.synthesize('Puedes escucharme?', {
      surface: 'telegram',
      preferredLanguageCode: 'es',
      voiceId: 'en-US-JennyNeural',
    });

    expect(output).toMatch(/tts_gemini_.*\.wav$/);
    track(output);
    expect(geminiAdapter.synthesize).toHaveBeenCalledWith(expect.objectContaining({
      text: 'Puedes escucharme?',
      language: 'es',
    }));
    expect(loadEdgeTts).not.toHaveBeenCalled();
  });

  it('normalizes a full language name to its language code', async () => {
    const geminiAdapter = buildGeminiTestAdapter();
    const loadEdgeTts = jest.fn(async () => {
      throw new Error('edge should not run when the configured voice language mismatches');
    });
    const service = new AudioSynthesisService({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      loadEdgeTts,
      tmpDir,
    });

    const output = await service.synthesize('Bonjour', {
      surface: 'telegram',
      preferredLanguageCode: 'french',
      policyHint: 'short_reply',
    });

    track(output);
    expect(geminiAdapter.synthesize).toHaveBeenCalledWith(expect.objectContaining({
      text: 'Bonjour',
      language: 'fr',
    }));
  });

  it('selects the configured voice for the requested language', async () => {
    const previousVoices = config.ttsVoicesByLanguage;
    config.ttsVoicesByLanguage = { ja: 'ja-JP-NanamiNeural' };
    try {
      const edge = buildEdgeTtsFake();
      const geminiAdapter = buildGeminiTestAdapter();
      const service = new AudioSynthesisService({
        ttsRegistry: buildTtsRegistry(geminiAdapter),
        loadEdgeTts: async () => ({ MsEdgeTTS: edge.MsEdgeTTS }),
        tmpDir,
      });

      const output = await service.synthesize('こんにちは', {
        surface: 'telegram',
        preferredLanguageCode: 'ja',
        policyHint: 'short_reply',
      });

      track(output);
      expect(output).toMatch(/tts_.*\.mp3$/);
      expect(edge.setMetadata).toHaveBeenCalledWith('ja-JP-NanamiNeural', 'audio-24khz-48kbitrate-mono-mp3');
      expect(geminiAdapter.synthesize).not.toHaveBeenCalled();
    } finally {
      config.ttsVoicesByLanguage = previousVoices;
    }
  });

  it('detects the language from the text script when no language is preferred', async () => {
    const previousVoices = config.ttsVoicesByLanguage;
    config.ttsVoicesByLanguage = { ja: 'ja-JP-NanamiNeural' };
    try {
      const edge = buildEdgeTtsFake();
      const geminiAdapter = buildGeminiTestAdapter();
      const service = new AudioSynthesisService({
        ttsRegistry: buildTtsRegistry(geminiAdapter),
        loadEdgeTts: async () => ({ MsEdgeTTS: edge.MsEdgeTTS }),
        tmpDir,
      });

      const output = await service.synthesize('こんにちは、これはテストです。', {
        surface: 'telegram',
        policyHint: 'short_reply',
      });

      track(output);
      expect(output).toMatch(/tts_.*\.mp3$/);
      expect(edge.setMetadata).toHaveBeenCalledWith('ja-JP-NanamiNeural', 'audio-24khz-48kbitrate-mono-mp3');
      expect(geminiAdapter.synthesize).not.toHaveBeenCalled();
    } finally {
      config.ttsVoicesByLanguage = previousVoices;
    }
  });

  it('serves repeated synthesis from the cache by writing a fresh temp file', async () => {
    const previousCacheEnabled = config.tools.media.audio.ttsCacheEnabled;
    config.tools.media.audio.ttsCacheEnabled = true;
    try {
      const edge = buildEdgeTtsFake();
      const service = new AudioSynthesisService({
        loadEdgeTts: async () => ({ MsEdgeTTS: edge.MsEdgeTTS }),
        tmpDir,
      });

      const first = await service.synthesize('Cache this exact sentence.', { surface: 'telegram' });
      const second = await service.synthesize('Cache this exact sentence.', { surface: 'telegram' });

      track(first);
      track(second);
      expect(first).toMatch(/tts_.*\.mp3$/);
      expect(second).toMatch(/tts_cached_.*\.mp3$/);
      expect(fs.existsSync(second as string)).toBe(true);
      expect(fs.readFileSync(second as string)).toEqual(fs.readFileSync(first as string));
    } finally {
      config.tools.media.audio.ttsCacheEnabled = previousCacheEnabled;
    }
  });

  it('serializes concurrent synthesize calls through the shared queue', async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const startOrder: number[] = [];
    let loaderCalls = 0;
    const loadEdgeTts = jest.fn(async () => {
      loaderCalls += 1;
      startOrder.push(loaderCalls);
      if (loaderCalls === 1) {
        await firstGate;
      }
      return { MsEdgeTTS: buildEdgeTtsFake().MsEdgeTTS };
    });
    const service = new AudioSynthesisService({ loadEdgeTts, tmpDir });

    const first = service.synthesize('Queue first sentence.', { surface: 'telegram' });
    const second = service.synthesize('Queue second sentence.', { surface: 'telegram' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(startOrder).toEqual([1]);

    releaseFirst();
    const [firstPath, secondPath] = await Promise.all([first, second]);

    track(firstPath);
    track(secondPath);
    expect(startOrder).toEqual([1, 2]);
    expect(firstPath).toMatch(/tts_.*\.mp3$/);
    expect(secondPath).toMatch(/tts_.*\.mp3$/);
  });

  it('records registry provider success telemetry with provider payload fields', async () => {
    const voiceTelemetryService = buildVoiceTelemetryFake();
    const geminiAdapter = buildGeminiTestAdapter(Buffer.from('gemini-audio'));
    const service = new AudioSynthesisService({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      voiceTelemetryService,
      tmpDir,
    });

    const output = await service.synthesize('Plain gemini telemetry payload.', {
      forceProvider: 'gemini',
      sessionId: 'session-77',
    });

    expect(output).toMatch(/tts_gemini_.*\.wav$/);
    track(output);
    expect(voiceTelemetryService.recordSuccess).toHaveBeenCalledWith(expect.objectContaining({
      surface: 'unknown',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      voiceName: 'Kore',
      mimeType: 'audio/wav',
      inputChars: 'Plain gemini telemetry payload.'.length,
      fallbackFrom: null,
      requestedBy: 'system',
      sessionId: 'session-77',
      traceId: null,
    }));
  });

  it('propagates CapabilityUnavailableError when edge lacks the capability and no registry provider is configured', async () => {
    const voiceTelemetryService = buildVoiceTelemetryFake();
    const geminiAdapter = buildGeminiTestAdapter();
    const service = new AudioSynthesisService({
      ttsRegistry: buildTtsRegistry(),
      voiceTelemetryService,
      loadEdgeTts: async () => {
        throw new CapabilityUnavailableError({ capabilityId: 'media', reason: 'edge-tts absent' });
      },
      tmpDir,
    });

    await expect(service.synthesize('Capability gap sentence.')).rejects.toBeInstanceOf(CapabilityUnavailableError);

    expect(voiceTelemetryService.recordFailure).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'edge-tts',
      fallbackFrom: 'edge-tts',
    }));
    expect(geminiAdapter.synthesize).not.toHaveBeenCalled();
  });

  it('returns null when both providers fail', async () => {
    const voiceTelemetryService = buildVoiceTelemetryFake();
    const geminiAdapter = buildGeminiTestAdapter();
    geminiAdapter.synthesize = jest.fn(async () => {
      throw new Error('gemini exploded');
    });
    const service = new AudioSynthesisService({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      voiceTelemetryService,
      loadEdgeTts: async () => {
        throw new Error('edge exploded');
      },
      tmpDir,
    });

    const output = await service.synthesize('Everything fails sentence.');

    expect(output).toBeNull();
    expect(voiceTelemetryService.recordFailure).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'gemini',
      error: 'gemini exploded',
    }));
  });

  it('emits tts.policy.selected and tts.provider.completed trace events to the injected tracer', async () => {
    const onTrace = jest.fn();
    const edge = buildEdgeTtsFake();
    const service = new AudioSynthesisService({
      loadEdgeTts: async () => ({ MsEdgeTTS: edge.MsEdgeTTS }),
      onTrace,
      tmpDir,
    });

    const output = await service.synthesize('Traced synthesis sentence.', {
      traceId: 'voice-trace-1',
      surface: 'telegram',
      preferredLanguageCode: 'en-US',
    });

    track(output);
    expect(output).toMatch(/tts_.*\.mp3$/);
    expect(onTrace).toHaveBeenCalledWith('voice-trace-1', 'tts.policy.selected', expect.objectContaining({
      providers: 'edge-tts>gemini',
      policyHint: 'default',
    }));
    expect(onTrace).toHaveBeenCalledWith('voice-trace-1', 'tts.provider.completed', expect.objectContaining({
      provider: 'edge-tts',
    }));
    const events = onTrace.mock.calls.map((call) => call[1]);
    expect(events).toContain('tts.policy.selected');
    expect(events).toContain('tts.provider.completed');
  });

  describe('Universal Surface-Agnostic TTS Plane (Phase 3)', () => {
    function createMockTtsAdapter(providerId: string, audioBytes = Buffer.from('mock-audio-data')): ISpeechSynthesisAdapter {
      return {
        providerId,
        transport: 'http',
        modelId: 'test-model',
        defaultVoiceId: 'voice-alpha',
        isAvailable: () => true,
        listVoices: () => [{ id: 'voice-alpha', name: 'Alpha', language: 'en-US', gender: 'female' }],
        synthesize: jest.fn(async (input) => ({
          audio: audioBytes,
          format: 'wav',
          contentType: 'audio/wav',
          providerEvidence: { providerId, modelId: 'test-model', metadata: { chars: input.text.length } },
        })),
      };
    }

    it('synthesizes via pluggable TtsBackendRegistry adapter across desktop and web surfaces', async () => {
      const customAdapter = createMockTtsAdapter('custom-offline-engine');
      const registry = new TtsBackendRegistry();
      registry.registerAdapter(customAdapter);
      const voiceTelemetryService = buildVoiceTelemetryFake();

      const service = new AudioSynthesisService({
        ttsRegistry: registry,
        voiceTelemetryService,
        tmpDir,
      });

      // Synthesize for desktop surface
      const desktopOutput = await service.synthesize('Welcome to the desktop interface.', {
        forceProvider: 'custom-offline-engine',
        surface: 'desktop',
        voiceId: 'voice-alpha',
      });

      track(desktopOutput);
      expect(desktopOutput).not.toBeNull();
      expect(desktopOutput).toMatch(/tts_custom-offline-engine_.*\.wav$/);
      expect(fs.existsSync(desktopOutput!)).toBe(true);
      expect(fs.readFileSync(desktopOutput!).toString()).toBe('mock-audio-data');

      expect(customAdapter.synthesize).toHaveBeenCalledWith(expect.objectContaining({
        text: 'Welcome to the desktop interface.',
        voiceId: 'voice-alpha',
      }));

      expect(voiceTelemetryService.recordSuccess).toHaveBeenCalledWith(expect.objectContaining({
        provider: 'custom-offline-engine',
        surface: 'desktop',
        model: 'test-model',
      }));

      // Synthesize for web surface
      const webOutput = await service.synthesize('Welcome to the web experience.', {
        forceProvider: 'custom-offline-engine',
        surface: 'web',
      });

      track(webOutput);
      expect(webOutput).not.toBeNull();
      expect(voiceTelemetryService.recordSuccess).toHaveBeenCalledWith(expect.objectContaining({
        provider: 'custom-offline-engine',
        surface: 'web',
      }));
    });

    it('serves cached audio for custom registry provider on subsequent requests', async () => {
      const customAdapter = createMockTtsAdapter('cached-tts-provider');
      const registry = new TtsBackendRegistry();
      registry.registerAdapter(customAdapter);

      const service = new AudioSynthesisService({
        ttsRegistry: registry,
        tmpDir,
      });

      const firstOutput = await service.synthesize('This sentence will be cached.', {
        forceProvider: 'cached-tts-provider',
        surface: 'discord',
      });
      track(firstOutput);

      const secondOutput = await service.synthesize('This sentence will be cached.', {
        forceProvider: 'cached-tts-provider',
        surface: 'discord',
      });
      track(secondOutput);

      expect(firstOutput).not.toBeNull();
      expect(secondOutput).not.toBeNull();
      // Adapter should only be called once; second invocation served from cache
      expect(customAdapter.synthesize).toHaveBeenCalledTimes(1);
    });

    it('gracefully handles missing or failing registry adapters without crashing', async () => {
      const failingAdapter = createMockTtsAdapter('failing-tts');
      failingAdapter.synthesize = jest.fn(async () => {
        throw new Error('remote tts service down');
      });

      const registry = new TtsBackendRegistry();
      registry.registerAdapter(failingAdapter);
      const voiceTelemetryService = buildVoiceTelemetryFake();

      const service = new AudioSynthesisService({
        ttsRegistry: registry,
        voiceTelemetryService,
        tmpDir,
      });

      const output = await service.synthesize('This should fail gracefully.', {
        forceProvider: 'failing-tts',
        surface: 'whatsapp',
      });

      expect(output).toBeNull();
      expect(voiceTelemetryService.recordFailure).toHaveBeenCalledWith(expect.objectContaining({
        provider: 'failing-tts',
        surface: 'whatsapp',
      }));
    });

    it('auto-discovers and registers custom provider packs from ttsProvidersDir', async () => {
      const customPacksDir = path.join(tmpDir, 'custom-packs');
      const testVoiceDir = path.join(customPacksDir, 'piper-custom');
      fs.mkdirSync(testVoiceDir, { recursive: true });
      fs.writeFileSync(
        path.join(testVoiceDir, 'provider.json'),
        JSON.stringify({
          providerId: 'piper-custom',
          transport: 'http',
          synthesizeUrl: 'https://example.com/api/tts',
          requestStyle: 'json-text',
        }),
      );

      const service = new AudioSynthesisService({
        ttsProvidersDir: customPacksDir,
        tmpDir,
      });

      const registry = service.getTtsRegistry();
      expect(registry.has('piper-custom')).toBe(true);
      expect(registry.get('piper-custom')?.providerId).toBe('piper-custom');
    });
  });
});

