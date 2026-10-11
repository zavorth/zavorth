import fs from 'node:fs';
import path from 'node:path';

/**
 * ISLAND HOTKEY REGISTRY — the named global-shortcut actions the island
 * window controller registers, their default candidate combinations, and
 * the persisted user overrides for them.
 *
 * Pure node (no electron imports) so the combo validation and override
 * resolution are provable in the alias-less root test harness; the electron
 * controller only orchestrates `globalShortcut` around these helpers.
 *
 * Persistence follows the desktop's per-feature userData convention (see
 * hud-prefs.json / quick-entry.json / pool-limits.json): a single
 * `island-hotkeys.json` under the app's userData dir holding
 * `{ "island.toggle": "CommandOrControl+Alt+Space" }`. Missing or corrupt
 * files read as "no overrides" — the built-in defaults always apply.
 */

/** Persisted override file name (under the Electron userData dir). */
export const ISLAND_HOTKEY_CONFIG_FILENAME = 'island-hotkeys.json';

/** Named island shortcut actions. Handlers live in the window controller;
 * candidates live here — one registry row per action on both sides. */
export type IslandHotkeyAction = 'island.toggle';

/**
 * Default candidate combos per action, in registration order. The first
 * entry is the platform default; the rest are fallbacks that keep the
 * shortcut reachable when the primary is taken by another app.
 */
export const ISLAND_HOTKEY_REGISTRY: Record<
  IslandHotkeyAction,
  readonly string[]
> = {
  'island.toggle': [
    'CommandOrControl+Shift+Space',
    'CommandOrControl+Alt+Space',
    'CommandOrControl+Alt+I',
    'F8',
  ],
};

/** Persisted/injected overrides: action → user's chosen accelerator. */
export type IslandHotkeyOverrides = Partial<Record<IslandHotkeyAction, string>>;

/** Electron accelerator modifiers (all but the final token of a combo). */
const ACCELERATOR_MODIFIERS: ReadonlySet<string> = new Set([
  'Alt',
  'AltGr',
  'Cmd',
  'Command',
  'CommandOrControl',
  'Control',
  'Ctrl',
  'Meta',
  'Option',
  'Shift',
  'Super',
]);

/** Non-modifier keys a combo may end with (Electron's documented key set). */
const ACCELERATOR_KEYS: ReadonlySet<string> = new Set([
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  'Backquote', 'Backspace', 'Capslock', 'Comma', 'Delete', 'Down', 'End',
  'Enter', 'Equal', 'Escape', 'Esc', 'F1', 'F10', 'F11', 'F12', 'F13', 'F14',
  'F15', 'F16', 'F17', 'F18', 'F19', 'F2', 'F20', 'F21', 'F22', 'F23', 'F24',
  'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'Home', 'Insert', 'Left', 'Minus',
  'Numlock', 'Pagedown', 'Pageup', 'Period', 'Plus', 'Printscreen',
  'Return', 'Right', 'Scrolllock', 'Semicolon', 'Slash', 'Space', 'Tab', 'Up',
  ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)),
]);

/**
 * Validate an Electron accelerator: one or more `+`-joined tokens, every
 * token except the last must be a known modifier, and the last must be a
 * known key (a modifier alone, like `Ctrl+Shift`, is not a combo). Empty or
 * malformed tokens reject.
 */
export function isValidAccelerator(combo: string): boolean {
  const tokens = combo.split('+').map((token) => token.trim());

  if (tokens.some((token) => !token)) {
    return false;
  }

  const key = tokens[tokens.length - 1];
  if (!key || !ACCELERATOR_KEYS.has(key)) {
    return false;
  }

  return tokens.slice(0, -1).every((token) => ACCELERATOR_MODIFIERS.has(token));
}

/**
 * Coerce an untrusted JSON value into overrides: only known actions with
 * valid accelerator strings survive; everything else is dropped (an invalid
 * custom combo falls back to the default rather than breaking the shortcut).
 */
export function sanitizeHotkeyOverrides(raw: unknown): IslandHotkeyOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const overrides: IslandHotkeyOverrides = {};

  for (const action of Object.keys(ISLAND_HOTKEY_REGISTRY) as IslandHotkeyAction[]) {
    const value = (raw as Record<string, unknown>)[action];
    if (typeof value === 'string' && isValidAccelerator(value)) {
      overrides[action] = value;
    }
  }

  return overrides;
}

/**
 * Candidate combos for one action, in registration order: the user's
 * override first when it is a VALID accelerator, then the built-in
 * defaults, deduped preserving first occurrence. An invalid or absent
 * override leaves the default order exactly as-is — a malformed custom
 * combo must never cost the user the shortcut.
 */
export function resolveHotkeyCombos(
  action: IslandHotkeyAction,
  overrides: IslandHotkeyOverrides
): string[] {
  const override = overrides[action];
  const candidates = [
    ...(override && isValidAccelerator(override) ? [override] : []),
    ...ISLAND_HOTKEY_REGISTRY[action],
  ];

  return [...new Set(candidates)];
}

/** Path of the override file under a userData dir. */
export function islandHotkeyConfigPath(userDataDir: string): string {
  return path.join(String(userDataDir || ''), ISLAND_HOTKEY_CONFIG_FILENAME);
}

interface HotkeyReadDeps {
  readFileSync?: typeof fs.readFileSync;
}

/**
 * Read persisted overrides from `userData/island-hotkeys.json`. Tolerant by
 * contract: a missing file, unreadable path, or corrupt JSON reads as no
 * overrides — hotkeys must never fail to register because a settings file
 * is broken.
 */
export function readIslandHotkeyOverrides(
  userDataDir: string,
  { readFileSync = fs.readFileSync }: HotkeyReadDeps = {}
): IslandHotkeyOverrides {
  try {
    const raw = readFileSync(islandHotkeyConfigPath(userDataDir), 'utf8');
    return sanitizeHotkeyOverrides(JSON.parse(raw));
  } catch {
    return {};
  }
}
