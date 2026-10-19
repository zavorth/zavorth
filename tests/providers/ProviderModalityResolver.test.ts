import { describe, it, expect } from '@jest/globals';
import type {
  ProviderModalityBinding,
  ProviderPluginMetadata,
} from '../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import { ProviderPluginSeam } from '../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import { resolveProviderModalities } from '../../src/domain/providers/infrastructure/plugin/ProviderModalityResolver.js';

const baseMetadata: ProviderPluginMetadata = {
  id: 'test-provider',
  label: 'Test Provider',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.example.com/v1',
  credentialEnv: 'TEST_API_KEY',
  defaultModel: 'test-model',
};

describe('ProviderModalityResolver', () => {
  it('derives a chat binding for plugins without modality declarations', () => {
    const bindings = resolveProviderModalities(baseMetadata);

    expect(bindings).toHaveLength(1);
    expect(bindings[0]).toMatchObject({
      modality: 'chat',
      protocol: 'openai_compatible',
      baseUrl: 'https://api.example.com/v1',
      defaultModel: 'test-model',
      inputs: ['text'],
      delivery: 'stream',
      streaming: true,
    });
  });

  it('adds image input to the derived chat binding when vision is supported', () => {
    const bindings = resolveProviderModalities({
      ...baseMetadata,
      capabilities: { vision: true },
    });

    expect(bindings[0].inputs).toEqual(['text', 'image']);
  });

  it('derives a synchronous chat binding when streaming is unsupported', () => {
    const bindings = resolveProviderModalities({
      ...baseMetadata,
      capabilities: { streaming: false },
    });

    expect(bindings[0].delivery).toBe('sync');
    expect(bindings[0].streaming).toBe(false);
  });

  it('inherits endpoint and model for declared extra modalities', () => {
    const bindings = resolveProviderModalities({
      ...baseMetadata,
      modalities: [{ modality: 'image', protocol: 'openai_compatible' }],
    });

    expect(bindings.map((binding) => binding.modality)).toEqual(['chat', 'image']);
    expect(bindings[1]).toMatchObject({
      baseUrl: 'https://api.example.com/v1',
      defaultModel: 'test-model',
      inputs: ['text'],
      delivery: 'sync',
      streaming: false,
    });
  });

  it('defaults video to asynchronous jobs', () => {
    const bindings = resolveProviderModalities({
      ...baseMetadata,
      modalities: [{ modality: 'video', protocol: 'openai_compatible' }],
    });

    expect(bindings[1]).toMatchObject({
      modality: 'video',
      inputs: ['text', 'image'],
      delivery: 'job',
      streaming: false,
    });
  });

  it('keeps explicit inputs and delivery overrides', () => {
    const bindings = resolveProviderModalities({
      ...baseMetadata,
      capabilities: { vision: true },
      modalities: [
        {
          modality: 'chat',
          protocol: 'openai_compatible',
          inputs: ['text', 'audio'],
          delivery: 'sync',
        },
      ],
    });

    expect(bindings).toHaveLength(1);
    expect(bindings[0].inputs).toEqual(['text', 'audio']);
    expect(bindings[0].delivery).toBe('sync');
    expect(bindings[0].streaming).toBe(false);
  });

  it('defaults transcription to audio/file inputs', () => {
    const bindings = resolveProviderModalities({
      ...baseMetadata,
      modalities: [{ modality: 'transcription', protocol: 'openai_compatible' }],
    });

    expect(bindings[1].inputs).toEqual(['audio', 'file']);
  });

  it('rejects unknown modalities at registration time', () => {
    const metadata = {
      ...baseMetadata,
      modalities: [{ modality: 'hologram', protocol: 'openai_compatible' }],
    } as unknown as ProviderPluginMetadata;

    expect(() => resolveProviderModalities(metadata)).toThrow(/unknown modality "hologram"/);
    expect(() =>
      ProviderPluginSeam.register({
        metadata,
        createProvider: () => ({} as never),
      }),
    ).toThrow(/unknown modality "hologram"/);
  });

  it('rejects a binding without a protocol', () => {
    const bindings = [
      { modality: 'image' },
    ] as unknown as ProviderModalityBinding[];

    expect(() =>
      resolveProviderModalities({ ...baseMetadata, modalities: bindings }),
    ).toThrow(/requires a protocol/);
  });
});
