import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { MeetingProviderRuntimeConfig } from '../../../../../src/domain/meeting/CanonicalMeetingRuntime.js';
import { loadMeetingConfigurationFile } from '../../../../../src/domain/meeting/MeetingConfiguration.js';
import {
  MeetingConfigSubsystem,
  type MeetingConfigSubsystemOptions,
} from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/MeetingConfigSubsystem.js';

describe('MeetingConfigSubsystem', () => {
  let projectRoot: string;
  let persistencePath: string;
  let applied: Array<{ providerId: string; config: MeetingProviderRuntimeConfig }>;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-meeting-subsystem-'));
    persistencePath = path.join(projectRoot, 'data', 'operational-memory', 'selfconfig', 'meeting.json');
    applied = [];
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  function createSubsystem(options: Partial<MeetingConfigSubsystemOptions> = {}): MeetingConfigSubsystem {
    return new MeetingConfigSubsystem({
      projectRoot,
      persistencePath,
      configureRuntime: (providerId, config) => {
        applied.push({ providerId, config });
      },
      ...options,
    });
  }

  it('applies, persists, and projects a provider selection without credentials', async () => {
    const subsystem = createSubsystem();

    const result = await subsystem.apply({
      operation: 'set',
      providerId: 'google-meet',
      mode: 'bidi',
      voiceProvider: 'openai-realtime',
      transcriptionProvider: 'deepgram-stt',
      ttsProvider: 'elevenlabs-tts',
      toolPolicy: 'safe-read-only',
      guestName: 'Zavorth',
      profileDirectory: 'profiles/google-meet',
    });

    expect(result).toMatchObject({
      success: true,
      providerId: 'google-meet',
      operation: 'set',
    });
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({
      providerId: 'google-meet',
      config: {
        profileDirectory: path.resolve(projectRoot, 'profiles', 'google-meet'),
        guestName: 'Zavorth',
        realtime: {
          voiceProvider: 'openai-realtime',
          transcriptionProvider: 'deepgram-stt',
          ttsProvider: 'elevenlabs-tts',
          toolPolicy: 'safe-read-only',
        },
      },
    });
    expect(JSON.stringify(applied[0]?.config)).not.toContain('apiKey');

    const reloaded = createSubsystem();
    expect(reloaded.describe().state).toMatchObject({
      configuredProviders: 1,
      providers: [
        expect.objectContaining({
          providerId: 'google-meet',
          mode: 'bidi',
          voiceProvider: 'openai-realtime',
        }),
      ],
    });
  });

  it('rejects unknown fields, modes, and providers before touching persistence', async () => {
    const subsystem = createSubsystem();

    expect(subsystem.validate({ operation: 'set', providerId: 'google-meet', apiKey: 'secret' }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', providerId: 'google-meet', mode: 'invalid' }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', providerId: 'not-installed' }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'remove', providerId: 'google-meet', mode: 'agent' }).ok).toBe(false);

    await expect(
      subsystem.apply({ operation: 'set', providerId: 'google-meet', apiKey: 'secret' }),
    ).rejects.toThrow('Validation failed');
    expect(applied).toEqual([]);
    expect(fs.existsSync(persistencePath)).toBe(false);
  });

  it('clears the in-memory override and persistence when a provider is removed', async () => {
    const subsystem = createSubsystem();
    await subsystem.apply({ operation: 'set', providerId: 'google-meet', mode: 'agent' });
    expect(applied).toHaveLength(1);

    const removed = await subsystem.apply({ operation: 'remove', providerId: 'google-meet' });

    expect(removed).toMatchObject({ success: true, removed: true, operation: 'remove' });
    expect(applied).toHaveLength(2);
    expect(applied[1]).toEqual({ providerId: 'google-meet', config: {} });
    expect(loadMeetingConfigurationFile(persistencePath).providers).toEqual({});
  });

  it('restores a snapshot and clears providers that were removed from it', async () => {
    const subsystem = createSubsystem();
    await subsystem.apply({
      operation: 'set',
      providerId: 'google-meet',
      mode: 'bidi',
      voiceProvider: 'voice-a',
    });
    const snapshot = subsystem.snapshot();

    await subsystem.apply({
      operation: 'set',
      providerId: 'zoom-meetings',
      mode: 'agent',
      transcriptionProvider: 'stt-a',
    });
    expect(Object.keys(loadMeetingConfigurationFile(persistencePath).providers).sort()).toEqual([
      'google-meet',
      'zoom-meetings',
    ]);

    await subsystem.restore(snapshot);

    expect(loadMeetingConfigurationFile(persistencePath)).toEqual(snapshot);
    expect(applied).toContainEqual({ providerId: 'zoom-meetings', config: {} });
    expect(applied.at(-1)).toMatchObject({
      providerId: 'google-meet',
      config: { realtime: { voiceProvider: 'voice-a' } },
    });
  });

  it('rolls persistence back when runtime reconfiguration fails during restore', async () => {
    await createSubsystem().apply({ operation: 'set', providerId: 'teams-meetings', mode: 'agent' });
    const persisted = loadMeetingConfigurationFile(persistencePath);

    const failing = new MeetingConfigSubsystem({
      projectRoot,
      persistencePath,
      configureRuntime: () => {
        throw new Error('runtime rejected the configuration');
      },
    });

    await expect(
      failing.restore({ version: 1, providers: { 'zoom-meetings': { mode: 'bidi' } } }),
    ).rejects.toThrow('runtime rejected the configuration');

    expect(loadMeetingConfigurationFile(persistencePath)).toEqual(persisted);
  });

  it('reports readiness through describe and healthcheck without persisting state', () => {
    const ready = createSubsystem({
      readiness: () => ({ ready: true, message: 'Provider login detected.' }),
    });
    expect(ready.describe().state).toMatchObject({
      readiness: { ready: true, message: 'Provider login detected.' },
    });
    expect(ready.healthcheck()).toBe(true);

    const blocked = createSubsystem({
      readiness: () => ({ ready: false, message: 'Provider login is required.' }),
    });
    expect(blocked.healthcheck()).toBe(false);
  });
});
