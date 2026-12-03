import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ProvidersConfigSubsystem } from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/ProvidersConfigSubsystem.js';

type ProviderState = {
  providers: Array<{
    providerId: string;
    defaultModel: string;
    enabled: boolean;
    roles: string[];
    capabilities: string[];
    models: Array<{ id: string; roles?: string[]; capabilities?: string[]; default?: boolean }>;
  }>;
};

function stateOf(subsystem: ProvidersConfigSubsystem): ProviderState {
  return subsystem.describe().state as ProviderState;
}

describe('ProvidersConfigSubsystem (capability-driven providers)', () => {
  let tempDir: string;
  let persistencePath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-providers-'));
    persistencePath = path.join(tempDir, 'providers.json');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('describes built-in providers with the llm role', () => {
    const subsystem = new ProvidersConfigSubsystem({ persistencePath });
    const state = stateOf(subsystem);
    const gemini = state.providers.find((provider) => provider.providerId === 'gemini');

    expect(gemini).toMatchObject({ roles: ['llm'], enabled: true });
    expect(JSON.stringify(subsystem.describe())).not.toContain('sk-');
  });

  it('stores speech roles, capabilities, and models for any provider', () => {
    const subsystem = new ProvidersConfigSubsystem({ persistencePath });
    subsystem.apply({
      operation: 'set',
      providerId: 'gemini-speech',
      defaultModel: 'gemini-2.5-flash',
      enabled: true,
      roles: ['stt', 'tts'],
      capabilities: ['meeting.pcm16WavInput', 'meeting.pcm16WavOutput'],
      models: [
        {
          id: 'gemini-2.5-flash',
          roles: ['stt', 'tts'],
          capabilities: ['meeting.pcm16WavInput', 'meeting.pcm16WavOutput'],
          default: true,
        },
      ],
    });

    const speech = stateOf(subsystem).providers.find((provider) => provider.providerId === 'gemini-speech');
    expect(speech).toMatchObject({
      roles: ['stt', 'tts'],
      capabilities: ['meeting.pcm16WavInput', 'meeting.pcm16WavOutput'],
      models: [
        {
          id: 'gemini-2.5-flash',
          roles: ['stt', 'tts'],
          capabilities: ['meeting.pcm16WavInput', 'meeting.pcm16WavOutput'],
          default: true,
        },
      ],
    });

    const reloaded = new ProvidersConfigSubsystem({ persistencePath });
    const persisted = stateOf(reloaded).providers.find((provider) => provider.providerId === 'gemini-speech');
    expect(persisted?.roles).toEqual(['stt', 'tts']);
    expect(persisted?.capabilities).toEqual(['meeting.pcm16WavInput', 'meeting.pcm16WavOutput']);
    expect(persisted?.models).toEqual([
      {
        id: 'gemini-2.5-flash',
        roles: ['stt', 'tts'],
        capabilities: ['meeting.pcm16WavInput', 'meeting.pcm16WavOutput'],
        default: true,
      },
    ]);
  });

  it('replaces arrays when provided and preserves omitted fields', () => {
    const subsystem = new ProvidersConfigSubsystem({ persistencePath });
    subsystem.apply({
      operation: 'set',
      providerId: 'voice-provider',
      defaultModel: 'voice-v1',
      roles: ['tts'],
      capabilities: ['meeting.pcm16WavOutput'],
    });
    subsystem.apply({
      operation: 'set',
      providerId: 'voice-provider',
      roles: ['tts', 'realtime'],
    });

    const provider = stateOf(subsystem).providers.find((entry) => entry.providerId === 'voice-provider');
    expect(provider?.defaultModel).toBe('voice-v1');
    expect(provider?.roles).toEqual(['tts', 'realtime']);
    expect(provider?.capabilities).toEqual(['meeting.pcm16WavOutput']);
  });

  it('rejects malformed roles, models, metadata, and unknown fields', () => {
    const subsystem = new ProvidersConfigSubsystem({ persistencePath });

    expect(subsystem.validate({ operation: 'set', providerId: 'x', roles: ['llm', 'llm'] }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', providerId: 'x', roles: [''] }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', providerId: 'x', models: [{ roles: ['llm'] }] }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', providerId: 'x', models: [{ id: 'm', default: 'yes' }] }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', providerId: 'x', metadata: [] }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', providerId: 'x', unknown: true }).ok).toBe(false);

    expect(() => subsystem.apply({ operation: 'set', providerId: 'x', roles: ['llm', 'llm'] })).toThrow(
      'Validation failed',
    );
  });

  it('preserves capability records through snapshot and restore', () => {
    const subsystem = new ProvidersConfigSubsystem({ persistencePath });
    subsystem.apply({
      operation: 'set',
      providerId: 'speech-provider',
      roles: ['stt'],
      capabilities: ['meeting.pcm16WavInput'],
      models: [{ id: 'stt-v1', capabilities: ['meeting.pcm16WavInput'], default: true }],
    });

    const snapshot = subsystem.snapshot();
    subsystem.apply({ operation: 'remove', providerId: 'speech-provider' });
    subsystem.restore(snapshot);

    const restored = stateOf(subsystem).providers.find((entry) => entry.providerId === 'speech-provider');
    expect(restored).toMatchObject({
      roles: ['stt'],
      capabilities: ['meeting.pcm16WavInput'],
      models: [{ id: 'stt-v1', capabilities: ['meeting.pcm16WavInput'], default: true }],
    });
  });

  it('loads legacy records and lets them gain roles without losing fields', () => {
    fs.writeFileSync(
      persistencePath,
      JSON.stringify([
        {
          providerId: 'legacy-provider',
          defaultModel: 'legacy-model',
          enabled: true,
          apiKeyConfigured: false,
        },
      ]),
      'utf8',
    );

    const subsystem = new ProvidersConfigSubsystem({ persistencePath });
    const legacy = stateOf(subsystem).providers.find((entry) => entry.providerId === 'legacy-provider');
    expect(legacy?.roles).toEqual([]);

    subsystem.apply({ operation: 'set', providerId: 'legacy-provider', roles: ['embedding'] });
    const upgraded = stateOf(subsystem).providers.find((entry) => entry.providerId === 'legacy-provider');
    expect(upgraded).toMatchObject({ defaultModel: 'legacy-model', roles: ['embedding'] });
  });
});
