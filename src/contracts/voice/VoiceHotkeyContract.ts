/**
 * Voice island hotkey contract — the shortcuts the dictation owns.
 *
 * The registry is the truth: a shortcut that is not here is never offered and
 * never registered, and a shortcut that is here is always registered with the
 * operating system by the host that owns it.
 *
 * The validation, the resolution and the conflict rule live beside the
 * registry so that every surface that speaks voice decides the same way. The
 * runtime owns the configuration; the desktop binds to it. An agent that
 * changes a shortcut and the window that registers it can therefore never
 * disagree about what the shortcut is.
 */

import { CONTRACTS } from '../registry.js';

/** The version of the persisted hotkey configuration. */
export const VOICE_HOTKEY_CONTRACT_VERSION = CONTRACTS.VOICE_HOTKEY;

/**
 * The global shortcuts the voice island owns, with the combos it ships.
 *
 * The dictation **alternates**: the first press opens the capture and the
 * second one ends it. A global shortcut cannot tell a press from a hold, so
 * the action is honest about what it can do.
 */
export const VOICE_ISLAND_HOTKEY_REGISTRY = {
  'island.dictate': [
    'CommandOrControl+Shift+D',
    'CommandOrControl+Alt+D',
    'F9',
  ],
} as const;

/** The named global shortcuts the voice island owns. */
export type VoiceIslandHotkeyAction = keyof typeof VOICE_ISLAND_HOTKEY_REGISTRY;

/**
 * The island action that opens the dictation.
 *
 * The type is the registry's own union, so a registry that drops or renames
 * the action breaks this line at compile time instead of leaving a caller
 * pointing at a shortcut that no longer exists.
 */
export const VOICE_DICTATION_HOTKEY_ACTION: VoiceIslandHotkeyAction = 'island.dictate';

/** Persisted overrides: action to the operator's chosen accelerator. */
export type VoiceHotkeyOverrides = Partial<Record<VoiceIslandHotkeyAction, string>>;

/** One action row of the hotkey contract. */
export type VoiceHotkeyActionState = {
  /** The action the row describes. */
  readonly action: VoiceIslandHotkeyAction;
  /** The human label of the action. */
  readonly label: string;
  /** The built-in candidates, kept for display and reset. */
  readonly defaults: readonly string[];
  /** The persisted override, or null when the action runs on the defaults. */
  readonly override: string | null;
  /** The exclusive effective combos the host tries to register. */
  readonly effective: readonly string[];
};

/** The truth of the hotkey registry. */
export type VoiceHotkeyState = {
  readonly actions: readonly VoiceHotkeyActionState[];
};

/** Why a hotkey could not be set. */
export type VoiceHotkeySetError =
  | 'unknown_action'
  | 'invalid_accelerator'
  | 'conflict';

/** The answer of a hotkey change. */
export type VoiceHotkeySetResult =
  | {
      readonly ok: true;
      readonly action: VoiceIslandHotkeyAction;
      readonly combo: string;
      readonly effective: readonly string[];
    }
  | {
      readonly ok: false;
      readonly action: VoiceIslandHotkeyAction | null;
      readonly error: VoiceHotkeySetError;
      /** The combos that already own the requested chord. */
      readonly taken: readonly string[];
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
  'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9',
  'Home', 'Insert', 'Left', 'Minus',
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
export function isValidVoiceAccelerator(combo: string): boolean {
  const tokens = String(combo || '').split('+').map((token) => token.trim());

  if (tokens.some((token) => !token)) {
    return false;
  }

  const key = tokens[tokens.length - 1];
  if (!key || !ACCELERATOR_KEYS.has(key)) {
    return false;
  }

  return tokens.slice(0, -1).every((token) => ACCELERATOR_MODIFIERS.has(token));
}

/** Type guard for untrusted action ids crossing a boundary. */
export function isVoiceIslandHotkeyAction(value: unknown): value is VoiceIslandHotkeyAction {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(VOICE_ISLAND_HOTKEY_REGISTRY, value)
  );
}

/**
 * Coerces an untrusted JSON value into overrides: only known actions with
 * valid accelerator strings survive; everything else is dropped (an invalid
 * custom combo falls back to the default rather than breaking the shortcut).
 */
export function sanitizeVoiceHotkeyOverrides(raw: unknown): VoiceHotkeyOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const overrides: VoiceHotkeyOverrides = {};

  for (const action of Object.keys(VOICE_ISLAND_HOTKEY_REGISTRY) as VoiceIslandHotkeyAction[]) {
    const value = (raw as Record<string, unknown>)[action];
    if (typeof value === 'string' && isValidVoiceAccelerator(value)) {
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
 * must never cost the operator the shortcut.
 */
export function resolveVoiceHotkeyCombos(
  action: VoiceIslandHotkeyAction,
  overrides: VoiceHotkeyOverrides,
): readonly string[] {
  const override = overrides[action];
  const effectiveOverride = override && isValidVoiceAccelerator(override) ? override : null;

  return effectiveOverride ? [effectiveOverride] : [...VOICE_ISLAND_HOTKEY_REGISTRY[action]];
}

/**
 * The combo that another action already owns, or null when the chord is free.
 *
 * The conflict is a domain fact: two island actions cannot share one chord,
 * and the check never touches the operating system.
 */
export function findVoiceHotkeyConflict(
  action: VoiceIslandHotkeyAction,
  combo: string,
  overrides: VoiceHotkeyOverrides,
): string | null {
  for (const other of Object.keys(VOICE_ISLAND_HOTKEY_REGISTRY) as VoiceIslandHotkeyAction[]) {
    if (other === action) {
      continue;
    }
    if (resolveVoiceHotkeyCombos(other, overrides).includes(combo)) {
      return combo;
    }
  }
  return null;
}

/**
 * Human label for a registry action id: the segments after the first dot,
 * title-cased and space-joined, with the owner noun appended —
 * 'island.dictate' to 'Dictate Island'.
 */
export function labelForVoiceHotkeyAction(action: VoiceIslandHotkeyAction): string {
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
