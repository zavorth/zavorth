import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';

import { config } from '../../../../../../src/shared/config/index';
import { AudioHandler } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/AudioHandler';
import { CapabilityUnavailableError } from '../../../../../../src/domain/ecosystem/application/OptionalCapabilityGuard.js';
import { TtsBackendRegistry } from '../../../../../../src/domain/channels/infrastructure/adapters/speech/tts/TtsBackendRegistry.js';
import { type ISpeechSynthesisAdapter } from '../../../../../../src/domain/channels/infrastructure/adapters/speech/tts/SpeechSynthesisContract.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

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

describe('AudioHandler', () => {
  it('prefere Edge-TTS para respostas curtas quando a voz local combina com o idioma', async () => {
    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-audio-handler-'));
    const setMetadata = jest.fn(async () => undefined);
    const toStream = jest.fn(() => ({
      audioStream: Readable.from([Buffer.from('edge-audio')]),
    }));
    const close = jest.fn();
    const voiceTelemetryService = {
      recordSuccess: jest.fn(async () => undefined),
      recordFailure: jest.fn(async () => undefined),
    };
    const geminiAdapter = buildGeminiTestAdapter();

    class FakeMsEdgeTTS {
      public setMetadata = setMetadata;
      public toStream = toStream;
      public close = close;
    }

    const handler = new AudioHandler({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      voiceTelemetryService,
      loadEdgeTts: async () => ({ MsEdgeTTS: asPartial(FakeMsEdgeTTS) }),
    });

    const output = await handler.synthesize('Resposta curta sobre as ultimas noticias.', {
      preferredLanguageCode: 'en-US',
      policyHint: 'short_reply',
    });

    expect(output).toMatch(/tts_.*\.mp3$/);
    expect(setMetadata).toHaveBeenCalledWith(config.ttsVoice, 'audio-24khz-48kbitrate-mono-mp3');
    expect(toStream).toHaveBeenCalledWith('Resposta curta sobre as ultimas noticias.');
    expect(geminiAdapter.synthesize).not.toHaveBeenCalled();
    expect(voiceTelemetryService.recordSuccess).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'edge-tts',
      voiceName: config.ttsVoice,
      languageCode: 'en-US',
    }));

    if (output) {
      handler.cleanup(output);
      expect(fs.existsSync(output)).toBe(false);
    }
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  it('prefere o provedor do registry para respostas longas', async () => {
    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-audio-handler-'));
    const loadEdgeTts = jest.fn(async () => {
      throw new Error('edge nao deveria ser chamado para resposta longa');
    });
    const voiceTelemetryService = {
      recordSuccess: jest.fn(async () => undefined),
      recordFailure: jest.fn(async () => undefined),
    };
    const geminiAdapter = buildGeminiTestAdapter();

    const handler = new AudioHandler({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      voiceTelemetryService,
      loadEdgeTts,
    });

    const output = await handler.synthesize('A'.repeat(700), {
      preferredLanguageCode: 'en-US',
      policyHint: 'long_reply',
    });

    expect(output).toMatch(/tts_gemini_.*\.wav$/);
    expect(geminiAdapter.synthesize).toHaveBeenCalledWith(expect.objectContaining({
      text: 'A'.repeat(700),
      language: 'en-US',
    }));
    expect(loadEdgeTts).not.toHaveBeenCalled();
    expect(voiceTelemetryService.recordSuccess).toHaveBeenCalledWith(expect.objectContaining({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      voiceName: 'Kore',
      languageCode: 'en-US',
    }));

    if (output) {
      handler.cleanup(output);
      expect(fs.existsSync(output)).toBe(false);
    }
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  it('prefere o provedor do registry quando o idioma pedido nao tem voz Edge configurada', async () => {
    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-audio-handler-'));
    const loadEdgeTts = jest.fn(async () => {
      throw new Error('edge nao deveria ser chamado sem voz compativel');
    });
    const geminiAdapter = buildGeminiTestAdapter();

    const handler = new AudioHandler({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      loadEdgeTts,
    });

    const output = await handler.synthesize('Puedes escucharme claramente?', {
      preferredLanguageCode: 'es',
      policyHint: 'short_reply',
    });

    expect(output).toMatch(/tts_gemini_.*\.wav$/);
    expect(geminiAdapter.synthesize).toHaveBeenCalledWith(expect.objectContaining({
      text: 'Puedes escucharme claramente?',
      language: 'es',
    }));
    expect(loadEdgeTts).not.toHaveBeenCalled();

    if (output) {
      handler.cleanup(output);
      expect(fs.existsSync(output)).toBe(false);
    }
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  it('cai para o provedor do registry quando edge-tts nao esta disponivel', async () => {
    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-audio-handler-'));
    const voiceTelemetryService = {
      recordSuccess: jest.fn(async () => undefined),
      recordFailure: jest.fn(async () => undefined),
    };
    const geminiAdapter = buildGeminiTestAdapter();

    const handler = new AudioHandler({
      ttsRegistry: buildTtsRegistry(geminiAdapter),
      voiceTelemetryService,
      loadEdgeTts: async () => {
        throw new CapabilityUnavailableError({
          capabilityId: 'media',
          reason: 'edge-tts ausente',
        });
      },
    });

    const output = await handler.synthesize('Fale uma resposta curta.');

    expect(output).toMatch(/tts_gemini_.*\.wav$/);
    expect(geminiAdapter.synthesize).toHaveBeenCalledWith(expect.objectContaining({
      text: 'Fale uma resposta curta.',
      language: 'auto',
    }));
    expect(voiceTelemetryService.recordSuccess).toHaveBeenCalledWith(expect.objectContaining({
      surface: 'unknown',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      voiceName: 'Kore',
      fallbackFrom: 'edge-tts',
    }));

    if (output) {
      handler.cleanup(output);
      expect(fs.existsSync(output)).toBe(false);
    }
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });
});
