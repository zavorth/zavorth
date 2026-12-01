import fs from 'node:fs';
import path from 'node:path';

export const ISLAND_HOTKEY_CONFIG_FILENAME = 'island-hotkeys.json';

export type IslandHotkeyAction = 'island.toggle' | 'island.dictate';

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
  'island.dictate': [
    'CommandOrControl+Shift+D',
    'CommandOrControl+Alt+D',
    'F9',
  ],
};

export type IslandHotkeyOverrides = Partial<Record<IslandHotkeyAction, string>>;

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

export function isValidAccelerator(combo: string): boolean {
  const tokens = combo.split('+').map((token) => token.trim());
  if (tokens.some((token) => !token)) return false;
  const key = tokens[tokens.length - 1];
  if (!key || !ACCELERATOR_KEYS.has(key)) return false;
  return tokens.slice(0, -1).every((token) => ACCELERATOR_MODIFIERS.has(token));
}

export function sanitizeHotkeyOverrides(raw: unknown): IslandHotkeyOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const overrides: IslandHotkeyOverrides = {};
  for (const action of Object.keys(ISLAND_HOTKEY_REGISTRY) as IslandHotkeyAction[]) {
    const value = (raw as Record<string, unknown>)[action];
    if (typeof value === 'string' && isValidAccelerator(value)) {
      overrides[action] = value;
    }
  }
  return overrides;
}

export function resolveEffectiveCombos(
  override: string | undefined,
  defaults: readonly string[],
): string[] {
  const effectiveOverride = override && isValidAccelerator(override) ? override : null;
  return effectiveOverride ? [effectiveOverride] : [...defaults];
}

export function resolveHotkeyCombos(
  action: IslandHotkeyAction,
  overrides: IslandHotkeyOverrides,
): string[] {
  return resolveEffectiveCombos(overrides[action], ISLAND_HOTKEY_REGISTRY[action]);
}

export interface IslandHotkeyActionState {
  action: string;
  label: string;
  defaults: string[];
  override: string | null;
  effective: string[];
  registered: string[];
  taken: string[];
}

export interface IslandHotkeysState {
  actions: IslandHotkeyActionState[];
}

export type IslandHotkeySetError =
  | 'unknown_action'
  | 'invalid_accelerator'
  | 'registration_failed';

export interface IslandHotkeySetResult {
  ok: boolean;
  error?: IslandHotkeySetError;
  effective?: string[];
  registered?: string[];
  taken?: string[];
}

const HOTKEY_ACTION_LABELS: Record<IslandHotkeyAction, string> = {
  'island.toggle': 'Toggle Island',
  'island.dictate': 'Voice Dictation',
};

export function isIslandHotkeyAction(value: unknown): value is IslandHotkeyAction {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(ISLAND_HOTKEY_REGISTRY, value)
  );
}

export function describeHotkeyActions(
  overrides: IslandHotkeyOverrides,
  registeredByAction: Partial<Record<IslandHotkeyAction, readonly string[]>>,
): IslandHotkeysState {
  const actions: IslandHotkeyActionState[] = [];

  for (const action of Object.keys(ISLAND_HOTKEY_REGISTRY) as IslandHotkeyAction[]) {
    const defaults = [...ISLAND_HOTKEY_REGISTRY[action]];
    const override = overrides[action] ?? null;
    const effective = resolveHotkeyCombos(action, overrides);
    const registered = [...(registeredByAction[action] ?? [])];
    const registeredSet = new Set(registered);
    const taken = effective.filter((combo) => !registeredSet.has(combo));

    actions.push({
      action,
      label: HOTKEY_ACTION_LABELS[action],
      defaults,
      override,
      effective,
      registered,
      taken,
    });
  }

  return { actions };
}

export function readHotkeyOverrides(userDataDir: string): IslandHotkeyOverrides {
  try {
    const raw = fs.readFileSync(path.join(userDataDir, ISLAND_HOTKEY_CONFIG_FILENAME), 'utf8');
    return sanitizeHotkeyOverrides(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function writeHotkeyOverrides(
  userDataDir: string,
  overrides: IslandHotkeyOverrides,
): IslandHotkeyOverrides {
  const clean = sanitizeHotkeyOverrides(overrides);
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(
    path.join(userDataDir, ISLAND_HOTKEY_CONFIG_FILENAME),
    `${JSON.stringify(clean, null, 2)}\n`,
    'utf8',
  );
  return clean;
}
