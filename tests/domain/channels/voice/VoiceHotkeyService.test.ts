import {
  VoiceHotkeyService,
  type VoiceHotkeyStorage,
} from '../../../../src/domain/channels/voice/VoiceHotkeyService.js';
import type { VoiceHotkeyOverrides } from '../../../../src/contracts/voice/VoiceHotkeyContract.js';

function createStorage(initial: VoiceHotkeyOverrides = {}): {
  storage: VoiceHotkeyStorage;
  overrides: VoiceHotkeyOverrides;
} {
  const overrides: VoiceHotkeyOverrides = { ...initial };
  return {
    overrides,
    storage: {
      load: () => ({ ...overrides }),
      save: (next) => {
        for (const key of Object.keys(overrides) as (keyof VoiceHotkeyOverrides)[]) {
          delete overrides[key];
        }
        Object.assign(overrides, next);
      },
    },
  };
}

describe('VoiceHotkeyService (the shortcut the operator chose)', () => {
  it('answers the actions the island owns and the combos they ship', () => {
    const service = new VoiceHotkeyService(createStorage().storage);

    const state = service.getState();

    expect(state.actions).toHaveLength(1);
    expect(state.actions[0]?.action).toBe('island.dictate');
    expect(state.actions[0]?.label).toBe('Dictate Island');
    expect(state.actions[0]?.defaults).toContain('CommandOrControl+Shift+D');
    expect(state.actions[0]?.override).toBeNull();
  });

  it('lets an override replace the defaults entirely', () => {
    const service = new VoiceHotkeyService(createStorage().storage);

    service.set('island.dictate', 'CommandOrControl+Alt+D');

    const action = service.getState().actions[0];
    expect(action?.override).toBe('CommandOrControl+Alt+D');
    expect(action?.effective).toEqual(['CommandOrControl+Alt+D']);
    expect(action?.defaults).toContain('CommandOrControl+Shift+D');
  });

  it('refuses an action it does not know', () => {
    const service = new VoiceHotkeyService(createStorage().storage);

    expect(service.set('island.unknown', 'F9')).toEqual({
      ok: false,
      action: null,
      error: 'unknown_action',
      taken: [],
    });
  });

  it('refuses a combination that is not an accelerator', () => {
    const service = new VoiceHotkeyService(createStorage().storage);

    expect(service.set('island.dictate', 'Control+Shift')).toEqual({
      ok: false,
      action: 'island.dictate',
      error: 'invalid_accelerator',
      taken: [],
    });
  });

  it('does not refuse the chord the action itself runs on', () => {
    const service = new VoiceHotkeyService(createStorage().storage);

    expect(service.check('island.dictate', 'CommandOrControl+Shift+D')).toBeNull();
  });

  it('writes nothing when the check refuses', () => {
    const { storage, overrides } = createStorage();
    const service = new VoiceHotkeyService(storage);

    service.check('island.dictate', 'Control+Shift');

    expect(overrides).toEqual({});
  });

  it('persists the choice the operator made', () => {
    const { storage, overrides } = createStorage();
    const service = new VoiceHotkeyService(storage);

    const result = service.set('island.dictate', 'F9');

    expect(result.ok).toBe(true);
    expect(overrides).toEqual({ 'island.dictate': 'F9' });
  });

  it('keeps the override of the other actions when one changes', () => {
    const { storage, overrides } = createStorage({ 'island.dictate': 'F9' });
    const service = new VoiceHotkeyService(storage);

    service.set('island.dictate', 'CommandOrControl+Alt+D');

    expect(overrides).toEqual({ 'island.dictate': 'CommandOrControl+Alt+D' });
  });
});
