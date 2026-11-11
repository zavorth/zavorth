/**
 * Hotkey bridge — the global shortcuts of the island.
 *
 * The island owns named actions, and every action it owns has default
 * candidate combos the operator can override. The override is **exclusive**:
 * a valid override replaces the defaults entirely, so a user who rebinds
 * away from a chord stops owning it — the historical override-plus-defaults
 * chain kept the default registered next to the custom combo and collided
 * no matter what the user picked.
 *
 * The registry of the actions lives in the shared contract, so the renderer
 * and the main process offer the same shortcuts. The operating system is a
 * **port** here, so the validation, the resolution and the persistence are
 * provable without booting Electron.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  ISLAND_HOTKEY_REGISTRY,
  type IslandHotkeyAction,
  type IslandHotkeyActionState,
  type IslandHotkeysState,
  type IslandHotkeySetResult,
} from './IpcContracts.js';

export type {
  IslandHotkeyAction,
  IslandHotkeyActionState,
  IslandHotkeysState,
  IslandHotkeySetResult,
};

export { ISLAND_HOTKEY_REGISTRY };

/** Persisted override file name (under the Electron userData dir). */
const ISLAND_HOTKEY_CONFIG_FILENAME = 'island-hotkeys.json';

/** Persisted/injected overrides: action → user's chosen accelerator. */
export type IslandHotkeyOverrides = Partial<Record<IslandHotkeyAction, string>>;

/** The global shortcuts of the operating system, as the bridge uses them. */
export type GlobalShortcutPort = {
  register: (accelerator: string, callback: () => void) => boolean;
  unregister: (accelerator: string) => void;
  isRegistered: (accelerator: string) => boolean;
};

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
  ...Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index)),
]);

/**
 * Validates an Electron accelerator: one or more `+`-joined tokens, every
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

/** Type guard for untrusted action ids crossing the IPC boundary. */
function isIslandHotkeyAction(value: unknown): value is IslandHotkeyAction {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(ISLAND_HOTKEY_REGISTRY, value)
  );
}

/**
 * Coerces an untrusted JSON value into overrides: only known actions with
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
 * An invalid override string is treated as absent — a malformed custom combo
 * must never cost the user the shortcut.
 */
export function resolveEffectiveCombos(
  override: string | null | undefined,
  defaults: readonly string[],
): string[] {
  const effectiveOverride =
    override && isValidAccelerator(override) ? override : null;

  return effectiveOverride ? [effectiveOverride] : [...defaults];
}

/**
 * Effective combos for one action given the current overrides — the
 * action-scoped convenience over `resolveEffectiveCombos` with the registry
 * defaults.
 */
function resolveHotkeyCombos(
  action: IslandHotkeyAction,
  overrides: IslandHotkeyOverrides,
): string[] {
  return resolveEffectiveCombos(overrides[action], ISLAND_HOTKEY_REGISTRY[action]);
}

/** Path of the override file under a userData dir. */
function islandHotkeyConfigPath(userDataDir: string): string {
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
  { readFileSync = fs.readFileSync }: HotkeyReadDeps = {},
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
 * Persist overrides to `userData/island-hotkeys.json`. Best-effort, NEVER
 * throws — a settings write must not take the window down. Only known
 * actions with valid accelerators survive `sanitizeHotkeyOverrides` before
 * the file is touched, so a corrupt registry can never be written.
 */
function writeIslandHotkeyOverrides(
  userDataDir: string,
  overrides: IslandHotkeyOverrides,
  { writeFileSync = fs.writeFileSync }: HotkeyWriteDeps = {},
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

export type HotkeyBridgeOptions = {
  /** The global shortcuts of the operating system. */
  shortcuts: GlobalShortcutPort;
  /** Where the overrides live. */
  userDataDir: string;
  /** What each action does when the operator presses it. */
  onAction?: (action: IslandHotkeyAction) => void;
};

/**
 * The live controller of the island shortcuts.
 *
 * It owns the registration, the overrides and the truth about what the
 * operating system accepted — and it only ever unregisters the combos it
 * registered itself, so a shortcut owned by another part of the app is never
 * taken away by a cleanup.
 */
export class HotkeyBridge {
  private readonly shortcuts: GlobalShortcutPort;
  private readonly userDataDir: string;
  private readonly onAction: (action: IslandHotkeyAction) => void;
  private overrides: IslandHotkeyOverrides;
  private readonly registered = new Map<IslandHotkeyAction, string[]>();

  constructor(options: HotkeyBridgeOptions) {
    this.shortcuts = options.shortcuts;
    this.userDataDir = options.userDataDir;
    this.onAction = options.onAction ?? (() => undefined);
    this.overrides = readIslandHotkeyOverrides(options.userDataDir);
  }

  /** Registers every action with the operating system. */
  public registerAll(): void {
    for (const action of Object.keys(ISLAND_HOTKEY_REGISTRY) as IslandHotkeyAction[]) {
      const combos = resolveHotkeyCombos(action, this.overrides);
      const accepted: string[] = [];
      for (const combo of combos) {
        const ok = this.shortcuts.register(combo, () => {
          this.onAction(action);
        });
        if (ok) {
          accepted.push(combo);
        }
      }
      this.registered.set(action, accepted);
    }
  }

  /** Unregisters only the combos this bridge registered. */
  public unregisterAll(): void {
    for (const combos of this.registered.values()) {
      for (const combo of combos) {
        this.shortcuts.unregister(combo);
      }
    }
    this.registered.clear();
  }

  /**
   * Sets a new override for an action.
   *
   * The new combo is registered **before** the old one is released: a combo
   * another application already owns must not cost the operator the shortcut
   * they were using.
   */
  public set(action: IslandHotkeyAction, combo: string): IslandHotkeySetResult {
    if (!isIslandHotkeyAction(action)) {
      return { ok: false, error: 'unknown_action' };
    }

    if (!isValidAccelerator(combo)) {
      return { ok: false, error: 'invalid_accelerator' };
    }

    for (const other of Object.keys(ISLAND_HOTKEY_REGISTRY) as IslandHotkeyAction[]) {
      if (other !== action && resolveHotkeyCombos(other, this.overrides).includes(combo)) {
        return { ok: false, error: 'registration_failed', taken: [combo] };
      }
    }

    const accepted = this.shortcuts.register(combo, () => {
      this.onAction(action);
    });
    if (!accepted) {
      return { ok: false, error: 'registration_failed', taken: [combo] };
    }

    for (const previous of this.registered.get(action) ?? []) {
      this.shortcuts.unregister(previous);
    }

    this.overrides = { ...this.overrides, [action]: combo };
    this.registered.set(action, [combo]);
    writeIslandHotkeyOverrides(this.userDataDir, this.overrides);

    return {
      ok: true,
      effective: [combo],
      registered: [combo],
      taken: [],
    };
  }

  /** The live truth of the registry: what is set, what is registered, what is taken. */
  public getState(): IslandHotkeysState {
    return {
      actions: (Object.keys(ISLAND_HOTKEY_REGISTRY) as IslandHotkeyAction[]).map(
        (action): IslandHotkeyActionState => {
          const defaults = [...ISLAND_HOTKEY_REGISTRY[action]];
          const override = this.overrides[action] ?? null;
          const effective = resolveEffectiveCombos(override, defaults);

          return {
            action,
            label: labelForIslandHotkeyAction(action),
            defaults,
            override,
            effective,
            registered: effective.filter((combo) => this.shortcuts.isRegistered(combo)),
            taken: effective.filter((combo) => !this.shortcuts.isRegistered(combo)),
          };
        },
      ),
    };
  }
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
