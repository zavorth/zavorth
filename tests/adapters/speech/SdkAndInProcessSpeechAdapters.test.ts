import { describe, expect, it } from '@jest/globals';
import { sttProviderConfigSchema } from '../../../src/domain/channels/infrastructure/adapters/speech/stt/SttProviderConfigSchema.js';
import { ttsProviderConfigSchema } from '../../../src/domain/channels/infrastructure/adapters/speech/tts/TtsProviderConfigSchema.js';
import { SdkTranscriptionAdapter } from '../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/SdkTranscriptionAdapter.js';
import { InProcessTranscriptionAdapter } from '../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/InProcessTranscriptionAdapter.js';
import { SdkSynthesisAdapter } from '../../../src/domain/channels/infrastructure/adapters/speech/tts/transports/SdkSynthesisAdapter.js';
import { InProcessSynthesisAdapter } from '../../../src/domain/channels/infrastructure/adapters/speech/tts/transports/InProcessSynthesisAdapter.js';

const audio = Buffer.from([1, 0, 2, 0]);

describe('SDK and in-process speech transport contracts', () => {
  it('forwards STT model and signal through SDK clients and rejects late output after abort', async () => {
    const controller = new AbortController();
    const calls: Array<Record<string, unknown>> = [];
    const clientOptions: Array<Record<string, unknown>> = [];
    let abortDuringCall = false;
    const client = {
      transcribe: async (input: Record<string, unknown>) => {
        calls.push(input);
        if (abortDuringCall) controller.abort(new Error('SDK STT interrupted.'));
        return 'sdk transcript';
      },
    };
    const config = sttProviderConfigSchema.parse({
      providerId: 'sdk-stt',
      transport: 'sdk',
      sdkModule: 'fake-stt-sdk',
      factoryFunction: 'createClient',
      modelId: 'default-model',
    });
    const adapter = new SdkTranscriptionAdapter(config, {
      loader: () => ({
        createClient: (options: Record<string, unknown>) => {
          clientOptions.push(options);
          return client;
        },
      }),
    });

    const output = await adapter.transcribe({
      audio,
      contentType: 'audio/wav',
      modelId: 'meeting-model',
      signal: controller.signal,
    });
    expect(output.providerEvidence.modelId).toBe('meeting-model');
    expect(clientOptions[0]?.model).toBe('meeting-model');
    expect(calls[0]).toMatchObject({ model: 'meeting-model', signal: controller.signal });

    abortDuringCall = true;
    await expect(adapter.transcribe({
      audio,
      contentType: 'audio/wav',
      signal: controller.signal,
    })).rejects.toThrow('SDK STT interrupted.');
  });

  it('forwards STT model and signal to in-process engines and rejects late output after abort', async () => {
    const controller = new AbortController();
    const calls: Array<Record<string, unknown>> = [];
    let abortDuringCall = false;
    const config = sttProviderConfigSchema.parse({
      providerId: 'in-process-stt',
      transport: 'in-process',
      engineModule: 'fake-stt-engine',
      engineFunction: 'transcribe',
      modelId: 'default-model',
    });
    const adapter = new InProcessTranscriptionAdapter(config, {
      loader: () => ({
        transcribe: async (input: Record<string, unknown>) => {
          calls.push(input);
          if (abortDuringCall) controller.abort(new Error('In-process STT interrupted.'));
          return { text: 'in-process transcript' };
        },
      }),
    });

    const output = await adapter.transcribe({
      audio,
      contentType: 'audio/wav',
      modelId: 'meeting-model',
      signal: controller.signal,
    });
    expect(output.providerEvidence.modelId).toBe('meeting-model');
    expect(calls[0]).toMatchObject({ model: 'meeting-model', signal: controller.signal });

    abortDuringCall = true;
    await expect(adapter.transcribe({
      audio,
      contentType: 'audio/wav',
      signal: controller.signal,
    })).rejects.toThrow('In-process STT interrupted.');
  });

  it('forwards TTS model and signal through SDK clients and rejects late audio after abort', async () => {
    const controller = new AbortController();
    const calls: Array<Record<string, unknown>> = [];
    const clientOptions: Array<Record<string, unknown>> = [];
    let abortDuringCall = false;
    const config = ttsProviderConfigSchema.parse({
      providerId: 'sdk-tts',
      transport: 'sdk',
      sdkModule: 'fake-tts-sdk',
      factoryFunction: 'createClient',
      modelId: 'default-model',
    });
    const adapter = new SdkSynthesisAdapter(config, {
      loader: () => ({
        createClient: (options: Record<string, unknown>) => {
          clientOptions.push(options);
          return {
            synthesize: async (input: Record<string, unknown>) => {
              calls.push(input);
              if (abortDuringCall) controller.abort(new Error('SDK TTS interrupted.'));
              return audio;
            },
          };
        },
      }),
    });

    const output = await adapter.synthesize({
      text: 'hello',
      modelId: 'meeting-model',
      signal: controller.signal,
    });
    expect(output.providerEvidence.modelId).toBe('meeting-model');
    expect(clientOptions[0]?.model).toBe('meeting-model');
    expect(calls[0]).toMatchObject({ model: 'meeting-model', signal: controller.signal });

    abortDuringCall = true;
    await expect(adapter.synthesize({ text: 'late', signal: controller.signal })).rejects.toThrow(
      'SDK TTS interrupted.',
    );
  });

  it('forwards TTS model and signal to in-process engines and rejects late audio after abort', async () => {
    const controller = new AbortController();
    const calls: Array<Record<string, unknown>> = [];
    let abortDuringCall = false;
    const config = ttsProviderConfigSchema.parse({
      providerId: 'in-process-tts',
      transport: 'in-process',
      engineModule: 'fake-tts-engine',
      engineFunction: 'synthesize',
      modelId: 'default-model',
    });
    const adapter = new InProcessSynthesisAdapter(config, {
      loader: () => ({
        synthesize: async (input: Record<string, unknown>) => {
          calls.push(input);
          if (abortDuringCall) controller.abort(new Error('In-process TTS interrupted.'));
          return { audio };
        },
      }),
    });

    const output = await adapter.synthesize({
      text: 'hello',
      modelId: 'meeting-model',
      signal: controller.signal,
    });
    expect(output.providerEvidence.modelId).toBe('meeting-model');
    expect(calls[0]).toMatchObject({ model: 'meeting-model', signal: controller.signal });

    abortDuringCall = true;
    await expect(adapter.synthesize({ text: 'late', signal: controller.signal })).rejects.toThrow(
      'In-process TTS interrupted.',
    );
  });
});
