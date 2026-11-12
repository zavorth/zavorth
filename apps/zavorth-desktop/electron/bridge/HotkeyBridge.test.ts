import { describe, expect, it } from 'vitest';

import { HotkeyBridge, type GlobalShortcutPort } from './HotkeyBridge.js';
import type { IslandHotkeyAction } from './IpcContracts.js';
import {
  VoiceHotkeyService,
  type VoiceHotkeyStorage,
} from '../../../../src/domain/channels/voice/VoiceHotkeyService.js';

type FakeShortcuts = GlobalShortcutPort & { registered: string[] };

/** The storage of the overrides, in memory. */
function memoryStorage(initial: Record<string, string> = {}): VoiceHotkeyStorage & {
  readonly saved: Record<string, string>;
} {
  const overrides = { ...initial };
  return {
    saved: overrides,
    load: () => ({ ...overrides }),
    save: (next) => {
      for (const key of Object.keys(overrides)) {
        delete overrides[key];
      }
      Object.assign(overrides, next);
    },
  };
}

/** The real owner of the shortcuts, over an in-memory storage. */
function owner(storage = memoryStorage()) {
  const service = new VoiceHotkeyService(storage);
  return {
    storage,
    service,
    port: {
      actions: () => service.getState().actions.map((action) => action.action),
      readState: () => service.getState().actions,
      check: (action: string, combo: string) => service.check(action, combo),
      write: (action: string, combo: string) => service.set(action, combo).ok,
      getFilePath: () => '/tmp/zavorth-hotkeys.json',
    },
  };
}

function fakeShortcuts(taken: readonly string[] = []): FakeShortcuts {
  const registered: string[] = [];
  return {
    registered,
    register: (accelerator: string) => {
      if (taken.includes(accelerator)) {
        return false;
      }
      registered.push(accelerator);
      return true;
    },
    unregister: (accelerator: string) => {
      const index = registered.indexOf(accelerator);
      if (index >= 0) {
        registered.splice(index, 1);
      }
    },
    isRegistered: (accelerator: string) => registered.includes(accelerator),
  };
}

describe('HotkeyBridge', () => {
  it('registers the actions of the registry', () => {
    const shortcuts = fakeShortcuts();
    const bridge = new HotkeyBridge({ shortcuts, owner: owner().port });

    bridge.registerAll();

    expect(shortcuts.registered).toContain('CommandOrControl+Shift+D');
  });

  it('runs the action of the shortcut that was pressed', () => {
    const pressed: IslandHotkeyAction[] = [];
    const callbacks = new Map<string, () => void>();
    const bridge = new HotkeyBridge({
      shortcuts: {
        register: (accelerator, callback) => {
          callbacks.set(accelerator, callback);
          return true;
        },
        unregister: () => undefined,
        isRegistered: () => true,
      },
      owner: owner().port,
      onAction: (action) => pressed.push(action),
    });

    bridge.registerAll();
    callbacks.get('CommandOrControl+Shift+D')?.();

    expect(pressed).toEqual(['island.dictate']);
  });

  it('refuses a malformed accelerator', () => {
    const bridge = new HotkeyBridge({ shortcuts: fakeShortcuts(), owner: owner().port });

    expect(bridge.set('island.dictate', 'Control+Shift')).toEqual({
      ok: false,
      error: 'invalid_accelerator',
    });
  });

  it('refuses an action the runtime does not know', () => {
    const bridge = new HotkeyBridge({ shortcuts: fakeShortcuts(), owner: owner().port });

    const result = bridge.set('island.unknown' as IslandHotkeyAction, 'F9');

    expect(result.ok).toBe(false);
    expect(result.error).toBe('unknown_action');
  });

  it('refuses a combo another application already owns', () => {
    const bridge = new HotkeyBridge({
      shortcuts: fakeShortcuts(['CommandOrControl+Alt+D']),
      owner: owner().port,
    });

    const result = bridge.set('island.dictate', 'CommandOrControl+Alt+D');

    expect(result.ok).toBe(false);
    expect(result.error).toBe('registration_failed');
  });

  it('keeps the shortcut the operator was using when the new one is taken', () => {
    const shortcuts = fakeShortcuts(['CommandOrControl+Alt+D']);
    const bridge = new HotkeyBridge({ shortcuts, owner: owner().port });
    bridge.registerAll();

    bridge.set('island.dictate', 'CommandOrControl+Alt+D');

    expect(shortcuts.registered).toContain('CommandOrControl+Shift+D');
  });

  it('reports what is registered and what another application took', () => {
    const shortcuts = fakeShortcuts(['F9']);
    const bridge = new HotkeyBridge({ shortcuts, owner: owner().port });
    bridge.registerAll();

    const state = bridge.getState();
    const action = state.actions[0];

    expect(action?.action).toBe('island.dictate');
    expect(action?.registered).toContain('CommandOrControl+Shift+D');
    expect(action?.taken).toContain('F9');
    expect(action?.label).toBe('Dictate Island');
  });

  it('persists the override in the runtime and reads it back', () => {
    const source = owner();
    const bridge = new HotkeyBridge({ shortcuts: fakeShortcuts(), owner: source.port });

    const result = bridge.set('island.dictate', 'CommandOrControl+Alt+D');

    expect(result.ok).toBe(true);
    expect(source.storage.saved).toEqual({ 'island.dictate': 'CommandOrControl+Alt+D' });
  });

  it('lets the override replace the defaults entirely', () => {
    const bridge = new HotkeyBridge({ shortcuts: fakeShortcuts(), owner: owner().port });
    bridge.registerAll();

    bridge.set('island.dictate', 'CommandOrControl+Alt+D');

    const action = bridge.getState().actions[0];
    expect(action?.effective).toEqual(['CommandOrControl+Alt+D']);
    expect(action?.defaults).toContain('CommandOrControl+Shift+D');
  });

  it('unregisters only the combos it registered', () => {
    const shortcuts = fakeShortcuts();
    const bridge = new HotkeyBridge({ shortcuts, owner: owner().port });
    bridge.registerAll();

    bridge.unregisterAll();

    expect(shortcuts.registered).toHaveLength(0);
  });

  it('re-applies a shortcut the runtime changed elsewhere', () => {
    const shortcuts = fakeShortcuts();
    const source = owner();
    const bridge = new HotkeyBridge({ shortcuts, owner: source.port });
    bridge.registerAll();

    source.storage.save({ 'island.dictate': 'F9' });
    bridge.refresh();

    expect(shortcuts.registered).toContain('F9');
    expect(shortcuts.registered).not.toContain('CommandOrControl+Shift+D');
    expect(bridge.getState().actions[0]?.effective).toEqual(['F9']);
  });

  it('keeps the shortcut it had when the refreshed one is taken', () => {
    const shortcuts = fakeShortcuts(['F9']);
    const source = owner();
    const bridge = new HotkeyBridge({ shortcuts, owner: source.port });
    bridge.registerAll();

    source.storage.save({ 'island.dictate': 'F9' });
    bridge.refresh();

    expect(shortcuts.registered).toContain('CommandOrControl+Shift+D');
  });
});
