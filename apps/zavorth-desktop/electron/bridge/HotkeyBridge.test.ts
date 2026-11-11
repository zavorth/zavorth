import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  HotkeyBridge,
  readIslandHotkeyOverrides,
  isValidAccelerator,
  resolveEffectiveCombos,
  sanitizeHotkeyOverrides,
  type GlobalShortcutPort,
} from './HotkeyBridge.js';
import type { IslandHotkeyAction } from './IpcContracts.js';

type FakeShortcuts = GlobalShortcutPort & { registered: string[] };

/** A throwaway directory for the overrides of a test. */
function tempUserData(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-hotkey-'));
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

describe('isValidAccelerator', () => {
  it('accepts a modifier and a key', () => {
    expect(isValidAccelerator('CommandOrControl+Shift+D')).toBe(true);
    expect(isValidAccelerator('F9')).toBe(true);
  });

  it('refuses a combo without a key and a malformed one', () => {
    expect(isValidAccelerator('Control+Shift')).toBe(false);
    expect(isValidAccelerator('Control+')).toBe(false);
    expect(isValidAccelerator('Control+NotAKey')).toBe(false);
  });
});

describe('resolveEffectiveCombos', () => {
  it('lets a valid override replace the defaults entirely', () => {
    expect(resolveEffectiveCombos('CommandOrControl+Alt+D', ['CommandOrControl+Shift+D'])).toEqual([
      'CommandOrControl+Alt+D',
    ]);
  });

  it('keeps the defaults when the override is absent or malformed', () => {
    expect(resolveEffectiveCombos(null, ['F9'])).toEqual(['F9']);
    expect(resolveEffectiveCombos('not a combo', ['F9'])).toEqual(['F9']);
  });
});

describe('sanitizeHotkeyOverrides', () => {
  it('keeps only known actions with valid accelerators', () => {
    const overrides = sanitizeHotkeyOverrides({
      'island.dictate': 'CommandOrControl+Alt+D',
      'island.unknown': 'F9',
      'island.toggle': 'not a combo',
    });

    expect(overrides).toEqual({ 'island.dictate': 'CommandOrControl+Alt+D' });
  });

  it('reads a broken file as no overrides', () => {
    expect(sanitizeHotkeyOverrides('not an object')).toEqual({});
  });
});

describe('HotkeyBridge', () => {
  it('registers the actions of the registry', () => {
    const shortcuts = fakeShortcuts();
    const bridge = new HotkeyBridge({ shortcuts, userDataDir: tempUserData() });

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
      userDataDir: tempUserData(),
      onAction: (action) => pressed.push(action),
    });

    bridge.registerAll();
    callbacks.get('CommandOrControl+Shift+D')?.();

    expect(pressed).toEqual(['island.dictate']);
  });

  it('refuses a malformed accelerator', () => {
    const bridge = new HotkeyBridge({ shortcuts: fakeShortcuts(), userDataDir: tempUserData() });

    expect(bridge.set('island.dictate', 'Control+Shift')).toEqual({
      ok: false,
      error: 'invalid_accelerator',
    });
  });

  it('refuses a combo another application already owns', () => {
    const bridge = new HotkeyBridge({
      shortcuts: fakeShortcuts(['CommandOrControl+Alt+D']),
      userDataDir: tempUserData(),
    });

    const result = bridge.set('island.dictate', 'CommandOrControl+Alt+D');

    expect(result.ok).toBe(false);
    expect(result.error).toBe('registration_failed');
  });

  it('keeps the shortcut the operator was using when the new one is taken', () => {
    const shortcuts = fakeShortcuts(['CommandOrControl+Alt+D']);
    const bridge = new HotkeyBridge({ shortcuts, userDataDir: tempUserData() });
    bridge.registerAll();

    bridge.set('island.dictate', 'CommandOrControl+Alt+D');

    expect(shortcuts.registered).toContain('CommandOrControl+Shift+D');
  });

  it('reports what is registered and what another application took', () => {
    const shortcuts = fakeShortcuts(['F9']);
    const bridge = new HotkeyBridge({ shortcuts, userDataDir: tempUserData() });
    bridge.registerAll();

    const state = bridge.getState();
    const action = state.actions[0];

    expect(action?.action).toBe('island.dictate');
    expect(action?.registered).toContain('CommandOrControl+Shift+D');
    expect(action?.taken).toContain('F9');
    expect(action?.label).toBe('Dictate Island');
  });

  it('persists the override and reads it back', () => {
    const userDataDir = tempUserData();
    const shortcuts = fakeShortcuts();
    const bridge = new HotkeyBridge({ shortcuts, userDataDir });

    const result = bridge.set('island.dictate', 'CommandOrControl+Alt+D');

    expect(result.ok).toBe(true);
    expect(readIslandHotkeyOverrides(userDataDir)).toEqual({
      'island.dictate': 'CommandOrControl+Alt+D',
    });
  });

  it('lets the override replace the defaults entirely', () => {
    const userDataDir = tempUserData();
    const shortcuts = fakeShortcuts();
    const bridge = new HotkeyBridge({ shortcuts, userDataDir });
    bridge.registerAll();

    bridge.set('island.dictate', 'CommandOrControl+Alt+D');

    const action = bridge.getState().actions[0];
    expect(action?.effective).toEqual(['CommandOrControl+Alt+D']);
    expect(action?.defaults).toContain('CommandOrControl+Shift+D');
  });

  it('unregisters only the combos it registered', () => {
    const shortcuts = fakeShortcuts();
    const bridge = new HotkeyBridge({ shortcuts, userDataDir: tempUserData() });
    bridge.registerAll();

    bridge.unregisterAll();

    expect(shortcuts.registered).toHaveLength(0);
  });
});
