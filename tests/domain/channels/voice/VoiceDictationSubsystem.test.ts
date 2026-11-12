import {
  VoiceDictationSubsystem,
  type VoiceDictationConsentPort,
  type VoiceDictationHotkeyPort,
  type VoiceDictationReadinessPort,
} from '../../../../src/domain/channels/voice/VoiceDictationSubsystem.js';
import { VoiceHotkeyService, type VoiceHotkeyStorage } from '../../../../src/domain/channels/voice/VoiceHotkeyService.js';
import { VoiceConsentService, type ConsentRecord } from '../../../../src/domain/channels/voice/VoiceConsentService.js';
import type { VoiceDictationReadiness } from '../../../../src/contracts/voice/VoiceDictationContract.js';
import type { VoiceHotkeyOverrides } from '../../../../src/contracts/voice/VoiceHotkeyContract.js';

/** The operator the island grants belong to. */
const OPERATOR = 'desktop-operator';

/** A readiness that says the machine can hear, and who granted what. */
function fakeReadiness(operator = OPERATOR): VoiceDictationReadinessPort & { current: VoiceDictationReadiness } {
  const current: VoiceDictationReadiness = {
    operator,
    capabilities: [
      { scope: 'voice-capture-local', status: 'pending', updatedAt: null },
      { scope: 'voice-paste-external', status: 'pending', updatedAt: null },
      { scope: 'voice-mute-other-apps', status: 'pending', updatedAt: null },
    ],
    recognition: {
      configured: true,
      source: 'preference',
      providers: ['local'],
      model: 'base',
      language: 'pt',
      reason: null,
      local: { ready: true, binaryPath: '/usr/bin/whisper', modelPath: '/models/base', reason: null },
    },
    receipts: { path: '/tmp/receipts.json', count: 0 },
    paste: { supported: true, strategy: 'clipboard' },
  };

  return {
    current,
    read: () => current,
  };
}

/** The consent owner, over an in-memory storage. */
function fakeConsent(): VoiceDictationConsentPort & { grants: ConsentRecord[] } {
  const grants: ConsentRecord[] = [];
  const service = new VoiceConsentService({
    load: () => null,
    save: (record) => {
      grants.push(record);
    },
  });

  return {
    grants,
    getStatus: (userId, scope) => service.getStatus(userId, scope),
    accept: (request) => service.accept(request),
  };
}

/** The shortcut owner, over an in-memory storage. */
function fakeHotkeys(
  initial: VoiceHotkeyOverrides = {},
): VoiceDictationHotkeyPort & { overrides: VoiceHotkeyOverrides } {
  const overrides: VoiceHotkeyOverrides = { ...initial };
  const storage: VoiceHotkeyStorage = {
    load: () => ({ ...overrides }),
    save: (next) => {
      for (const key of Object.keys(overrides) as (keyof VoiceHotkeyOverrides)[]) {
        delete overrides[key];
      }
      Object.assign(overrides, next);
    },
  };
  const service = new VoiceHotkeyService(storage);

  return {
    overrides,
    getState: () => service.getState(),
    check: (action, combo) => service.check(action, combo),
    set: (action, combo) => service.set(action, combo),
  };
}

function createSubsystem(overrides?: {
  operator?: string;
  hotkeys?: VoiceHotkeyOverrides;
}): {
  subsystem: VoiceDictationSubsystem;
  readiness: ReturnType<typeof fakeReadiness>;
  consent: ReturnType<typeof fakeConsent>;
  hotkeys: ReturnType<typeof fakeHotkeys>;
} {
  const readiness = fakeReadiness(overrides?.operator);
  const consent = fakeConsent();
  const hotkeys = fakeHotkeys(overrides?.hotkeys);

  return {
    readiness,
    consent,
    hotkeys,
    subsystem: new VoiceDictationSubsystem({ readiness, consent, hotkeys }),
  };
}

describe('VoiceDictationSubsystem (the voice, as a system_config subsystem)', () => {
  it('is the voice-dictation subsystem and is sensitive', () => {
    const { subsystem } = createSubsystem();

    expect(subsystem.id).toBe('voice-dictation');
    expect(subsystem.sensitivity).toBe('sensitive');
  });

  it('describes what the machine can hear and which shortcut opens it', () => {
    const { subsystem } = createSubsystem();

    const description = subsystem.describe();

    expect(description.summary).toContain('Voice dictation');
    expect(description.state?.status).toEqual(
      expect.objectContaining({ operator: OPERATOR }),
    );
    expect(description.state?.hotkey).toEqual(
      expect.objectContaining({
        actions: [expect.objectContaining({ action: 'island.dictate' })],
      }),
    );
  });

  it('declares the changes it understands', () => {
    const { subsystem } = createSubsystem();

    const schema = subsystem.describe().changeSchema as {
      properties: Record<string, { enum: string[] }>;
    };

    expect(schema.properties.action?.enum).toEqual(['set_hotkey', 'grant_consent']);
    expect(schema.properties.scope?.enum).toContain('voice-capture-local');
  });

  it('refuses an action it does not know', () => {
    const { subsystem } = createSubsystem();

    const validation = subsystem.validate({ action: 'toggle_everything' });

    expect(validation.ok).toBe(false);
    expect(validation.errors?.[0]).toContain('action must be one of');
  });

  it('refuses a shortcut change without an action the island owns', () => {
    const { subsystem } = createSubsystem();

    const validation = subsystem.validate({
      action: 'set_hotkey',
      hotkeyAction: 'island.unknown',
      combo: 'F9',
    });

    expect(validation.ok).toBe(false);
    expect(validation.errors?.[0]).toContain('hotkeyAction must be one of');
  });

  it('refuses a shortcut change with a combination that is not an accelerator', () => {
    const { subsystem } = createSubsystem();

    const validation = subsystem.validate({
      action: 'set_hotkey',
      hotkeyAction: 'island.dictate',
      combo: 'Control+Shift',
    });

    expect(validation.ok).toBe(false);
    expect(validation.errors?.[0]).toContain('combo must be a valid accelerator');
  });

  it('accepts a shortcut change the owner allows', () => {
    const { subsystem } = createSubsystem();

    const validation = subsystem.validate({
      action: 'set_hotkey',
      hotkeyAction: 'island.dictate',
      combo: 'F9',
    });

    expect(validation.ok).toBe(true);
  });

  it('refuses a consent grant for a capability it does not know', () => {
    const { subsystem } = createSubsystem();

    const validation = subsystem.validate({ action: 'grant_consent', scope: 'voice-everything' });

    expect(validation.ok).toBe(false);
    expect(validation.errors?.[0]).toContain('scope must be one of');
  });

  it('accepts a consent grant for a capability it knows', () => {
    const { subsystem } = createSubsystem();

    const validation = subsystem.validate({
      action: 'grant_consent',
      scope: 'voice-capture-local',
    });

    expect(validation.ok).toBe(true);
  });

  it('writes the shortcut the operator asked for', () => {
    const { subsystem, hotkeys } = createSubsystem();

    const result = subsystem.apply({
      action: 'set_hotkey',
      hotkeyAction: 'island.dictate',
      combo: 'F9',
    });

    expect(result.status).toBe('success');
    expect(result.combo).toBe('F9');
    expect(hotkeys.overrides).toEqual({ 'island.dictate': 'F9' });
  });

  it('explains a refused shortcut instead of failing silently', () => {
    const { subsystem, hotkeys } = createSubsystem();

    const result = subsystem.apply({
      action: 'set_hotkey',
      hotkeyAction: 'island.dictate',
      combo: 'Control+Shift',
    });

    expect(result.status).toBe('rejected');
    expect(result.error).toBe('invalid_accelerator');
    expect(hotkeys.overrides).toEqual({});
  });

  it('grants the capability to the operator of the read-model', () => {
    const { subsystem, consent } = createSubsystem({ operator: 'desktop-operator' });

    const result = subsystem.apply({
      action: 'grant_consent',
      scope: 'voice-capture-local',
    });

    expect(result.status).toBe('success');
    expect(result.operator).toBe('desktop-operator');
    expect(consent.grants[0]).toEqual(
      expect.objectContaining({
        userId: 'desktop-operator',
        scope: 'voice-capture-local',
        status: 'accepted',
      }),
    );
  });

  it('refuses to apply an action it does not know', () => {
    const { subsystem } = createSubsystem();

    expect(() => subsystem.apply({ action: 'toggle_everything' })).toThrow(
      'Unknown action: toggle_everything',
    );
  });
});
