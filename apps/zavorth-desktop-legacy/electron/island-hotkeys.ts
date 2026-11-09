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
 * Effective combos are EXCLUSIVE: a valid override anulates the defaults
 * (`resolveEffectiveCombos`), because the old override-first + defaults-
 * behind chain kept the default `CommandOrControl+Shift+Space` registered
 * next to the user's custom chord — colliding with Quick Entry no matter
 * what the user picked. The registry still carries the defaults for
 * display and reset (`describeHotkeyActions`), never as live fallbacks
 * while an override owns the action.
 *
 * Persistence follows the desktop's per-feature userData convention (see
 * hud-prefs.json / quick-entry.json / pool-limits.json): a single
 * `island-hotkeys.json` under the app's userData dir holding
 * `{ "island.toggle": "CommandOrControl+Alt+Space" }`. Missing or corrupt
 * files read as "no overrides" — the built-in defaults always apply — and
 * every write is sanitized first, so only known actions with valid
 * accelerators ever reach disk.
 */

/** Persisted override file name (under the Electron userData dir). */
export const ISLAND_HOTKEY_CONFIG_FILENAME = 'island-hotkeys.json';

/** Named island shortcut actions. Handlers live in the window controller;
 * candidates live here — one registry row per action on both sides. */
export type IslandHotkeyAction = 'island.toggle' | 'island.dictate';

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
  // The dictation **alternates**: the first press opens the capture and the
  // second one ends it. `globalShortcut` cannot tell a press from a hold,
  // so a press-and-hold dictation would need a native bridge that does not
  // exist yet — the action is honest about what it can do.
  'island.dictate': [
    'CommandOrControl+Shift+D',
    'CommandOrControl+Alt+D',
    'F9',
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
 * EXCLUSIVE effective combos for one action: a valid override REPLACES the
 * defaults entirely (`override ? [override] : defaults`); an absent or
 * malformed override leaves the built-in defaults as the whole list.
 *
 * This is deliberately not a fallback chain: the historical override-first +
 * defaults-behind behavior kept `CommandOrControl+Shift+Space` registered
 * alongside the user's custom combo, so a user rebinding away from that chord
 * (Quick Entry owns it) stayed colliding anyway. An override now means "this
 * combo and only this combo".
 *
 * An invalid override string is treated as absent — a malformed custom combo
 * must never cost the user the shortcut (the write path sanitizes, so this
 * only guards direct/in-memory callers).
 */
export function resolveEffectiveCombos(
  override: string | undefined,
  defaults: readonly string[]
): string[] {
  const effectiveOverride =
    override && isValidAccelerator(override) ? override : null;

  return effectiveOverride ? [effectiveOverride] : [...defaults];
}

/**
 * Effective combos for one action given the current overrides — the
 * action-scoped convenience over `resolveEffectiveCombos` with the registry
 * defaults. Same exclusive semantics: the override anulates the defaults.
 */
export function resolveHotkeyCombos(
  action: IslandHotkeyAction,
  overrides: IslandHotkeyOverrides
): string[] {
  return resolveEffectiveCombos(overrides[action], ISLAND_HOTKEY_REGISTRY[action]);
}

/** One action row of the `zavorth:island:hotkeys:get` contract. */
export interface IslandHotkeyActionState {
  action: string;
  /** Human label derived from the action id ('island.toggle' → 'Toggle Island'). */
  label: string;
  /** Built-in candidates — kept for display and reset, never registered
   * while an override owns the action. */
  defaults: string[];
  /** The persisted override, or null when the action runs on defaults. */
  override: string | null;
  /** Exclusive effective combos — what the controller tries to register. */
  effective: string[];
  /** Combos currently registered with globalShortcut for this action. */
  registered: string[];
  /** Effective combos another app already owns (register returned false). */
  taken: string[];
}

/** Reply of `zavorth:island:hotkeys:get` — the whole registry's live truth. */
export interface IslandHotkeysState {
  actions: IslandHotkeyActionState[];
}

/** Failure codes of `zavorth:island:hotkeys:set`. */
export type IslandHotkeySetError =
  | 'unknown_action'
  | 'invalid_accelerator'
  | 'registration_failed';

/** Reply of `zavorth:island:hotkeys:set` — the contract result. */
export interface IslandHotkeySetResult {
  ok: boolean;
  error?: IslandHotkeySetError;
  effective?: string[];
  registered?: string[];
  taken?: string[];
}

/** Type guard for untrusted action ids crossing the IPC boundary. */
export function isIslandHotkeyAction(value: unknown): value is IslandHotkeyAction {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(ISLAND_HOTKEY_REGISTRY, value)
  );
}

/**
 * Human label for a registry action id: the segments after the first dot,
 * title-cased and space-joined, with the owner noun appended —
 * 'island.toggle' → 'Toggle Island'.
 */
function labelForIslandHotkeyAction(action: IslandHotkeyAction): string {
  const segments = action.split('.');
  const owner = segments[0] ?? '';
  const label = segments
    .slice(1)
    .join(' ')
    .split(/[ _-]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  if (!label) {
    return owner.charAt(0).toUpperCase() + owner.slice(1);
  }

  return `${label} ${owner.charAt(0).toUpperCase() + owner.slice(1)}`;
}

/**
 * Pure rows of the hotkey contract: one entry per registry action with its
 * label, defaults, persisted override and exclusive effective combos. The
 * controller layers the live `registered`/`taken` state on top for
 * `getHotkeyState()`; this helper owns everything derivable from the
 * overrides alone.
 */
export function describeHotkeyActions(
  overrides: IslandHotkeyOverrides
): Array<Omit<IslandHotkeyActionState, 'registered' | 'taken'>> {
  return (Object.keys(ISLAND_HOTKEY_REGISTRY) as IslandHotkeyAction[]).map(
    (action) => {
      const defaults = [...ISLAND_HOTKEY_REGISTRY[action]];

      return {
        action,
        label: labelForIslandHotkeyAction(action),
        defaults,
        override: overrides[action] ?? null,
        effective: resolveEffectiveCombos(overrides[action], defaults),
      };
    }
  );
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

interface HotkeyWriteDeps {
  writeFileSync?: typeof fs.writeFileSync;
}

/**
 * Persist overrides to `userData/island-hotkeys.json`, mirroring the read
 * side's mold: DI'd `writeFileSync`, best-effort, NEVER throws — a settings
 * write must not take the window down. Only known actions with valid
 * accelerators survive `sanitizeHotkeyOverrides` before the file is touched,
 * so a corrupt registry can never be written (and an already-corrupt file is
 * overwritten with the sanitized truth). Returns false when the write fails
 * for any reason (missing dir, permissions, injected fs throwing).
 */
export function writeIslandHotkeyOverrides(
  userDataDir: string,
  overrides: IslandHotkeyOverrides,
  { writeFileSync = fs.writeFileSync }: HotkeyWriteDeps = {}
): boolean {
  try {
    writeFileSync(
      islandHotkeyConfigPath(userDataDir),
      `${JSON.stringify(sanitizeHotkeyOverrides(overrides), null, 2)}\n`,
      'utf8'
    );
    return true;
  } catch {
    return false;
  }
}
