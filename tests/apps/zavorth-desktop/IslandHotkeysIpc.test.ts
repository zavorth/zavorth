import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ISLAND_HOTKEY_REGISTRY,
  describeHotkeyActions,
  isIslandHotkeyAction,
  islandHotkeyConfigPath,
  readIslandHotkeyOverrides,
  resolveEffectiveCombos,
  resolveHotkeyCombos,
  writeIslandHotkeyOverrides,
  type IslandHotkeySetResult,
  type IslandHotkeysState,
} from '../../../apps/zavorth-desktop/electron/island-hotkeys.js';
import type { createIslandWindowController } from '../../../apps/zavorth-desktop/electron/island-window-controller.js';

/**
 * LANE B hotkeys — write side, exclusive combo resolution, contract rows,
 * and the two island hotkey IPC channels.
 *
 * Node-pure by design: `island-hotkeys.ts` has zero electron imports, and
 * `island-ipc.ts` only type-imports the window controller, so the electron
 * module is vi.mock'ed (by its concrete file — see below) and the registered
 * invoke handlers are captured and driven directly.
 *
 * NOT covered here: the controller's live re-registration (`applyHotkeys`
 * over `globalShortcut`, per-action registered/taken bookkeeping) —
 * `island-window-controller.ts` imports electron directly
 * (BrowserWindow/globalShortcut/app) and only runs inside a real main
 * process. Its logic is pinned through the pure resolution layer this file
 * exercises; the live behavior is exercised manually in the packaged app.
 */

type IslandHandleFn = (
  channel: string,
  handler: (event: unknown, params?: unknown) => unknown
) => void;

// 'electron' is only resolvable from apps/zavorth-desktop/node_modules, so a
// bare vi.mock('electron') registered under the TEST importer's (unresolving)
// key never matches the id `island-ipc.ts` actually imports. Mocking the
// concrete file both sides resolve to keeps one id; the mocks are minted in
// a hoisted block so this file never imports electron itself.
const electronIpcMain = vi.hoisted(() => ({
  handle: vi.fn<
    (channel: string, handler: (event: unknown, params?: unknown) => unknown) => void
  >(),
  on: vi.fn(),
}));

vi.mock('../../../apps/zavorth-desktop/node_modules/electron/index.js', () => ({
  ipcMain: electronIpcMain,
}));

import { registerIslandIpc } from '../../../apps/zavorth-desktop/electron/island-ipc.js';

type IslandController = ReturnType<typeof createIslandWindowController>;

const getHotkeyState = vi.fn<() => IslandHotkeysState>();
const setHotkeyOverride = vi.fn<
  (action: string, accelerator: string | null) => IslandHotkeySetResult
>();
const controllerMock = {
  getHotkeyState,
  setHotkeyOverride,
} as unknown as IslandController;

const handleMock = electronIpcMain.handle;

/** The invoke handler a channel was registered with, or fail loudly. */
const handlerFor = (channel: string): ((event: unknown, params?: unknown) => unknown) => {
  const call = handleMock.mock.calls.find(([registered]) => registered === channel);
  if (!call) {
    throw new Error(`no ipcMain.handle registration for '${channel}'`);
  }
  return call[1];
};

beforeEach(() => {
  vi.clearAllMocks();
  registerIslandIpc({
    getMainWindow: () => null,
    getIslandController: () => controllerMock,
  });
});

describe('island hotkey write side (persisted overrides)', () => {
  const tempDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'island-hotkeys-'));

  it('persists overrides as pretty JSON and round-trips them through the reader', () => {
    const dir = tempDir();

    expect(writeIslandHotkeyOverrides(dir, { 'island.toggle': 'Ctrl+Alt+P' })).toBe(true);

    expect(fs.readFileSync(islandHotkeyConfigPath(dir), 'utf8')).toBe(
      `${JSON.stringify({ 'island.toggle': 'Ctrl+Alt+P' }, null, 2)}\n`
    );
    expect(readIslandHotkeyOverrides(dir)).toEqual({ 'island.toggle': 'Ctrl+Alt+P' });
  });

  it('sanitizes before touching disk: invalid entries never persist', () => {
    const dir = tempDir();

    // 'Ctrl++' is a string, so it type-checks as an override value — the
    // write path must still refuse it (accelerator validation, not types).
    expect(writeIslandHotkeyOverrides(dir, { 'island.toggle': 'Ctrl++' })).toBe(true);

    expect(JSON.parse(fs.readFileSync(islandHotkeyConfigPath(dir), 'utf8'))).toEqual({});
    expect(readIslandHotkeyOverrides(dir)).toEqual({});
  });

  it('overwrites an already-corrupt file with the sanitized truth', () => {
    const dir = tempDir();
    fs.writeFileSync(islandHotkeyConfigPath(dir), '{corrupt');

    expect(writeIslandHotkeyOverrides(dir, { 'island.toggle': 'Ctrl+Alt+P' })).toBe(true);

    expect(readIslandHotkeyOverrides(dir)).toEqual({ 'island.toggle': 'Ctrl+Alt+P' });
  });

  it('targets the userData config path via the injected fs', () => {
    const targets: string[] = [];

    expect(
      writeIslandHotkeyOverrides('C:/userData', { 'island.toggle': 'F8' }, {
        writeFileSync: filePath => {
          targets.push(String(filePath));
        },
      })
    ).toBe(true);

    expect(targets).toEqual([path.join('C:/userData', 'island-hotkeys.json')]);
  });

  it('returns false and never throws when the injected fs write fails', () => {
    expect(
      writeIslandHotkeyOverrides('C:/missing', { 'island.toggle': 'Ctrl+Alt+P' }, {
        writeFileSync: () => {
          throw new Error('read-only userData');
        },
      })
    ).toBe(false);
  });
});

describe('island hotkey exclusive resolution', () => {
  it('a valid override replaces the defaults entirely', () => {
    expect(resolveEffectiveCombos('Ctrl+Alt+P', ISLAND_HOTKEY_REGISTRY['island.toggle'])).toEqual([
      'Ctrl+Alt+P',
    ]);
    expect(resolveHotkeyCombos('island.toggle', { 'island.toggle': 'Ctrl+Alt+P' })).toEqual([
      'Ctrl+Alt+P',
    ]);
  });

  it('no override — or a malformed one — keeps the defaults as the whole list', () => {
    const defaults = [...ISLAND_HOTKEY_REGISTRY['island.toggle']];

    expect(resolveEffectiveCombos(undefined, defaults)).toEqual(defaults);
    expect(resolveEffectiveCombos('Ctrl++', defaults)).toEqual(defaults);
    expect(resolveHotkeyCombos('island.toggle', {})).toEqual(defaults);
    expect(resolveHotkeyCombos('island.toggle', { 'island.toggle': 'Ctrl+Shift' })).toEqual(
      defaults
    );
  });

  it('guards untrusted action ids crossing the IPC boundary', () => {
    expect(isIslandHotkeyAction('island.toggle')).toBe(true);
    expect(isIslandHotkeyAction('island.other')).toBe(false);
    expect(isIslandHotkeyAction('')).toBe(false);
    expect(isIslandHotkeyAction(7)).toBe(false);
    expect(isIslandHotkeyAction(null)).toBe(false);
    expect(isIslandHotkeyAction({})).toBe(false);
  });
});

describe('island hotkey contract rows (describeHotkeyActions)', () => {
  it('describes every registry action with label, defaults, override and exclusive effective combos', () => {
    expect(describeHotkeyActions({})).toEqual([
      {
        action: 'island.toggle',
        label: 'Toggle Island',
        defaults: [...ISLAND_HOTKEY_REGISTRY['island.toggle']],
        override: null,
        effective: [...ISLAND_HOTKEY_REGISTRY['island.toggle']],
      },
    ]);
  });

  it('carries the persisted override with its exclusive effective list', () => {
    expect(describeHotkeyActions({ 'island.toggle': 'Ctrl+Alt+P' })).toEqual([
      {
        action: 'island.toggle',
        label: 'Toggle Island',
        defaults: [...ISLAND_HOTKEY_REGISTRY['island.toggle']],
        override: 'Ctrl+Alt+P',
        effective: ['Ctrl+Alt+P'],
      },
    ]);
  });
});

describe('island hotkey IPC channels', () => {
  it('delegates hotkeys:get to the controller live truth', () => {
    const state: IslandHotkeysState = {
      actions: [
        {
          action: 'island.toggle',
          label: 'Toggle Island',
          defaults: [...ISLAND_HOTKEY_REGISTRY['island.toggle']],
          override: null,
          effective: [...ISLAND_HOTKEY_REGISTRY['island.toggle']],
          registered: ['CommandOrControl+Shift+Space'],
          taken: [],
        },
      ],
    };
    getHotkeyState.mockReturnValue(state);

    expect(handlerFor('zavorth:island:hotkeys:get')(undefined)).toEqual(state);
    expect(getHotkeyState).toHaveBeenCalledTimes(1);
  });

  it('revalidates hotkeys:set in main: an unknown action never reaches the controller', () => {
    const result = handlerFor('zavorth:island:hotkeys:set')(undefined, {
      action: 'island.unknown',
      accelerator: 'Ctrl+Q',
    }) as IslandHotkeySetResult;

    expect(result).toEqual({ ok: false, error: 'unknown_action' });
    expect(setHotkeyOverride).not.toHaveBeenCalled();
  });

  it('revalidates hotkeys:set in main: malformed accelerators are rejected before the controller', () => {
    for (const accelerator of ['Ctrl++', 'Ctrl+Shift', '', 7, undefined]) {
      const result = handlerFor('zavorth:island:hotkeys:set')(undefined, {
        action: 'island.toggle',
        accelerator,
      }) as IslandHotkeySetResult;

      expect(result).toEqual({ ok: false, error: 'invalid_accelerator' });
    }

    expect(setHotkeyOverride).not.toHaveBeenCalled();
  });

  it('treats missing set params as an unknown action', () => {
    expect(handlerFor('zavorth:island:hotkeys:set')(undefined)).toEqual({
      ok: false,
      error: 'unknown_action',
    });
    expect(setHotkeyOverride).not.toHaveBeenCalled();
  });

  it('delegates a valid rebind with the exact contract params and result', () => {
    setHotkeyOverride.mockReturnValue({
      ok: true,
      effective: ['Ctrl+Alt+P'],
      registered: ['Ctrl+Alt+P'],
      taken: [],
    });

    const result = handlerFor('zavorth:island:hotkeys:set')(undefined, {
      action: 'island.toggle',
      accelerator: 'Ctrl+Alt+P',
    }) as IslandHotkeySetResult;

    expect(setHotkeyOverride).toHaveBeenCalledWith('island.toggle', 'Ctrl+Alt+P');
    expect(result).toEqual({ ok: true, effective: ['Ctrl+Alt+P'], registered: ['Ctrl+Alt+P'], taken: [] });
  });

  it('passes a null accelerator through as the reset verb', () => {
    setHotkeyOverride.mockReturnValue({
      ok: true,
      effective: [...ISLAND_HOTKEY_REGISTRY['island.toggle']],
      registered: [],
      taken: [],
    });

    handlerFor('zavorth:island:hotkeys:set')(undefined, {
      action: 'island.toggle',
      accelerator: null,
    });

    expect(setHotkeyOverride).toHaveBeenCalledWith('island.toggle', null);
  });
});
