import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  applyMeetingProviderChange,
  defaultMeetingConfigurationState,
  loadMeetingConfiguration,
  meetingConfigurationPath,
  mergeMeetingRuntimeConfigs,
  normalizeMeetingConfigurationState,
  saveMeetingConfiguration,
  toMeetingRuntimeConfig,
} from '../../../src/domain/meeting/MeetingConfiguration.js';

function tempProject(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-meeting-config-'));
}

describe('MeetingConfiguration', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = tempProject();
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('starts from an empty valid state', () => {
    const state = defaultMeetingConfigurationState();
    expect(state).toEqual({ version: 1, providers: {} });
    expect(normalizeMeetingConfigurationState(state)).toEqual({ ok: true, state });
  });

  it('rejects unknown providers, fields, and modes', () => {
    expect(normalizeMeetingConfigurationState({
      version: 1,
      providers: { 'not-a-provider': { mode: 'agent' } },
    }).ok).toBe(false);

    expect(normalizeMeetingConfigurationState({
      version: 1,
      providers: { 'google-meet': { mode: 'agent', apiKey: 'secret' } },
    }).ok).toBe(false);

    expect(normalizeMeetingConfigurationState({
      version: 1,
      providers: { 'google-meet': { mode: 'invalid' } },
    }).ok).toBe(false);
  });

  it('merges a provider change and clears optional fields with null or an empty string', () => {
    const initial = defaultMeetingConfigurationState();
    const set = applyMeetingProviderChange(initial, {
      operation: 'set',
      providerId: 'google-meet',
      mode: 'bidi',
      voiceProvider: 'openai-realtime',
      transcriptionProvider: 'deepgram-stt',
      ttsProvider: 'elevenlabs-tts',
      guestName: 'Zavorth',
      autoJoin: false,
      headless: true,
      profileDirectory: 'profiles/google-meet',
      navigationTimeoutMs: 30_000,
    });

    expect(set.ok).toBe(true);
    if (!set.ok) return;
    expect(set.config).toMatchObject({
      providerId: 'google-meet',
      mode: 'bidi',
      voiceProvider: 'openai-realtime',
      transcriptionProvider: 'deepgram-stt',
      ttsProvider: 'elevenlabs-tts',
      guestName: 'Zavorth',
      autoJoin: false,
      headless: true,
      profileDirectory: 'profiles/google-meet',
    });

    const cleared = applyMeetingProviderChange(set.state, {
      operation: 'set',
      providerId: 'google-meet',
      voiceProvider: '',
      ttsProvider: null,
      guestName: '',
    });

    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.config?.voiceProvider).toBeUndefined();
    expect(cleared.config?.ttsProvider).toBeUndefined();
    expect(cleared.config?.guestName).toBeUndefined();
    expect(cleared.config?.transcriptionProvider).toBe('deepgram-stt');
  });

  it('removes a provider entry and reports whether it existed', () => {
    const set = applyMeetingProviderChange(defaultMeetingConfigurationState(), {
      operation: 'set',
      providerId: 'zoom-meetings',
    });
    expect(set.ok).toBe(true);
    if (!set.ok) return;

    const removed = applyMeetingProviderChange(set.state, {
      operation: 'remove',
      providerId: 'zoom-meetings',
    });
    expect(removed).toMatchObject({ ok: true, removed: true, operation: 'remove' });

    const missing = applyMeetingProviderChange(set.state, {
      operation: 'remove',
      providerId: 'google-meet',
    });
    expect(missing).toMatchObject({ ok: true, removed: false });
  });

  it('persists and reloads through the canonical project path', () => {
    const set = applyMeetingProviderChange(defaultMeetingConfigurationState(), {
      operation: 'set',
      providerId: 'teams-meetings',
      mode: 'agent',
      transcriptionProvider: 'deepgram-stt',
      ttsProvider: 'elevenlabs-tts',
    });
    expect(set.ok).toBe(true);
    if (!set.ok) return;

    saveMeetingConfiguration(projectRoot, set.state);
    expect(fs.existsSync(meetingConfigurationPath(projectRoot))).toBe(true);
    expect(loadMeetingConfiguration(projectRoot)).toEqual(set.state);
  });

  it('projects governed selections onto the runtime without credentials', () => {
    const runtime = toMeetingRuntimeConfig({
      providerId: 'google-meet',
      mode: 'bidi',
      voiceProvider: 'openai-realtime',
      transcriptionProvider: 'deepgram-stt',
      ttsProvider: 'elevenlabs-tts',
      toolPolicy: 'safe-read-only',
      guestName: 'Zavorth',
      autoJoin: true,
      headless: false,
      profileDirectory: 'profiles/google-meet',
      navigationTimeoutMs: 20_000,
      joinTimeoutMs: 60_000,
    }, projectRoot);

    expect(runtime.profileDirectory).toBe(path.join(projectRoot, 'profiles', 'google-meet'));
    expect(runtime.realtime).toEqual({
      voiceProvider: 'openai-realtime',
      transcriptionProvider: 'deepgram-stt',
      ttsProvider: 'elevenlabs-tts',
      toolPolicy: 'safe-read-only',
    });
    expect(runtime).not.toHaveProperty('apiKey');
    expect(JSON.stringify(runtime)).not.toContain('secret');
  });

  it('merges governed realtime selections over plugin defaults', () => {
    const merged = mergeMeetingRuntimeConfigs(
      {
        guestName: 'Plugin Guest',
        realtime: {
          voiceProvider: 'plugin-voice',
          toolPolicy: 'owner',
        },
      },
      {
        guestName: 'Governed Guest',
        realtime: {
          voiceProvider: 'governed-voice',
          ttsProvider: 'governed-tts',
        },
      },
    );

    expect(merged).toEqual({
      guestName: 'Governed Guest',
      realtime: {
        voiceProvider: 'governed-voice',
        toolPolicy: 'owner',
        ttsProvider: 'governed-tts',
      },
    });
  });
});
