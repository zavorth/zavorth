import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jest } from '@jest/globals';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ISLAND_HOTKEY_REGISTRY,
  describeHotkeyActions,
  isIslandHotkeyAction,
  islandHotkeyConfigPath,
  isValidAccelerator,
  readIslandHotkeyOverrides,
  resolveEffectiveCombos,
  resolveHotkeyCombos,
  writeIslandHotkeyOverrides,
  type IslandHotkeySetResult,
  type IslandHotkeysState,
} from '../../../apps/zavorth-desktop-legacy/electron/island-hotkeys.js';
import { parseAcceleratorFromKeyboardEvent } from '../../../apps/zavorth-desktop-legacy/src/app/island/domain/hotkey-parser.js';
import type { createIslandWindowController } from '../../../apps/zavorth-desktop-legacy/electron/island-window-controller.js';

/**
 * LANE B hotkeys — write side, exclusive combo resolution, contract rows,
 * the two island hotkey IPC channels, and the DÉBITO 2 persistence flow
 * (capture dialect → IPC → disk → live state) pinned at the pure seams.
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

// The root Jest config maps `electron` to a stub because the Electron runtime
// is not installed. Override it with call-tracking mocks, registered through
// `jest.mock` so the factory runs before `island-ipc.ts` imports electron.
jest.mock('electron', () => {
  const { jest: jestRuntime } = require('@jest/globals') as typeof import('@jest/globals');
  return {
    ipcMain: {
      handle: jestRuntime.fn(),
      on: jestRuntime.fn(),
    },
  };
});

const electronIpcMain = (
  jest.requireMock('electron') as {
    ipcMain: { handle: jest.Mock; on: jest.Mock };
  }
).ipcMain;

import { registerIslandIpc } from '../../../apps/zavorth-desktop-legacy/electron/island-ipc.js';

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
      {
        action: 'island.dictate',
        label: 'Dictate Island',
        defaults: [...ISLAND_HOTKEY_REGISTRY['island.dictate']],
        override: null,
        effective: [...ISLAND_HOTKEY_REGISTRY['island.dictate']],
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
      {
        action: 'island.dictate',
        label: 'Dictate Island',
        defaults: [...ISLAND_HOTKEY_REGISTRY['island.dictate']],
        override: null,
        effective: [...ISLAND_HOTKEY_REGISTRY['island.dictate']],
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

describe('hotkey persistence flow (capture → IPC → disk → live state)', () => {
  const tempDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'island-hotkeys-flow-'));

  // The parser only reads key/ctrlKey/metaKey/altKey/shiftKey; a plain
  // object stands in for KeyboardEvent because this harness runs in node.
  const captureEvent = (init: {
    key: string;
    altKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
    shiftKey?: boolean;
  }): KeyboardEvent =>
    ({
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      ...init,
    }) as unknown as KeyboardEvent;

  it('the capture dialect produces accelerators main accepts', () => {
    const captures: ReadonlyArray<
      readonly [
        { key: string; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean },
        string,
      ]
    > = [
      [{ key: 'p', ctrlKey: true, altKey: true }, 'CommandOrControl+Alt+P'],
      [{ key: 'k', metaKey: true }, 'CommandOrControl+K'],
      [{ key: 'F8' }, 'F8'],
      [{ key: ' ', ctrlKey: true, shiftKey: true }, 'CommandOrControl+Shift+Space'],
    ];

    for (const [init, expected] of captures) {
      expect(parseAcceleratorFromKeyboardEvent(captureEvent(init))).toEqual({
        status: 'ok',
        accelerator: expected,
      });
      // The exact string the renderer sends through IPC must pass main's
      // revalidation — the cross-file dialect contract between
      // hotkey-parser.ts (renderer) and island-hotkeys.ts (main).
      expect(isValidAccelerator(expected)).toBe(true);
    }

    // Non-committing capture outcomes stay local — no accelerator is
    // produced, so no IPC call can fire from them.
    expect(parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'Escape' }))).toEqual({
      status: 'escape_reserved',
    });
    expect(
      parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'Shift', ctrlKey: true }))
    ).toEqual({ status: 'modifier_only' });
  });

  it('a valid set writes the override; the resulting get state is exclusive', () => {
    const dir = tempDir();

    // The controller's setHotkeyOverride persistence step over real disk:
    // merge the current file, set the action, sanitize-write. (The
    // globalShortcut application itself is main-process only — see the file
    // header — so the cycle is pinned at this seam with the real functions.)
    const persisted = readIslandHotkeyOverrides(dir);
    expect(
      writeIslandHotkeyOverrides(dir, {
        ...persisted,
        'island.toggle': 'CommandOrControl+Alt+P',
      })
    ).toBe(true);

    const rows = describeHotkeyActions(readIslandHotkeyOverrides(dir));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      action: 'island.toggle',
      label: 'Toggle Island',
      override: 'CommandOrControl+Alt+P',
      // EXCLUSIVE: the override is the whole effective list — no defaults
      // registered behind it (a rebind away from the Quick Entry chord
      // actually frees it).
      effective: ['CommandOrControl+Alt+P'],
    });
    // Defaults stay in the row: display + the reset affordance.
    expect(rows[0].defaults).toEqual([...ISLAND_HOTKEY_REGISTRY['island.toggle']]);
    expect(rows[1]).toMatchObject({
      action: 'island.dictate',
      override: null,
      effective: [...ISLAND_HOTKEY_REGISTRY['island.dictate']],
    });
  });

  it('a null set resets to defaults on disk and in the resulting state', () => {
    const dir = tempDir();
    writeIslandHotkeyOverrides(dir, { 'island.toggle': 'CommandOrControl+Alt+P' });

    // The controller's reset semantics: drop the action key, persist the rest.
    const next = { ...readIslandHotkeyOverrides(dir) };
    delete next['island.toggle'];
    expect(writeIslandHotkeyOverrides(dir, next)).toBe(true);

    const [row] = describeHotkeyActions(readIslandHotkeyOverrides(dir));
    expect(row.override).toBeNull();
    expect(row.effective).toEqual([...ISLAND_HOTKEY_REGISTRY['island.toggle']]);
  });

  it('get reflects a file written outside this session (spawn reads disk truth)', () => {
    const dir = tempDir();

    // A previous session (or a hand edit) left an unknown action behind —
    // the reader sanitizes it away and the known override stands.
    fs.writeFileSync(
      islandHotkeyConfigPath(dir),
      JSON.stringify({ 'island.toggle': 'F8', 'island.bogus': 'Ctrl+W' })
    );

    const [row] = describeHotkeyActions(readIslandHotkeyOverrides(dir));
    expect(row.override).toBe('F8');
    expect(row.effective).toEqual(['F8']);
  });

  it('main reply rows carry exactly the fields the UI port declares', () => {
    // getHotkeyState() = describeHotkeyActions rows + the live
    // registered/taken layers. The island settings UI (hotkey-bridge-port.ts
    // IslandHotkeyActionState) consumes exactly this shape.
    const row = {
      ...describeHotkeyActions({})[0],
      registered: ['CommandOrControl+Shift+Space'],
      taken: [],
    };

    expect(Object.keys(row).sort()).toEqual([
      'action',
      'defaults',
      'effective',
      'label',
      'override',
      'registered',
      'taken',
    ]);
  });
});
