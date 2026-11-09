export interface GlobalShortcutLike {
  isRegistered(accelerator: string): boolean;
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
}

export type CompanionShortcutError = 'invalid' | 'taken';

export interface CompanionShortcutRegistration {
  readonly registered: boolean;
  readonly chord: string;
  readonly error: CompanionShortcutError | null;
}

export interface CompanionShortcutController {
  current(): CompanionShortcutRegistration;
  apply(chord: string, enabled?: boolean): CompanionShortcutRegistration;
  dispose(): void;
}

export const DEFAULT_COMPANION_SHORTCUT = 'Alt+Space';

const VALID_MODIFIERS = new Set([
  'alt',
  'option',
  'ctrl',
  'control',
  'commandorcontrol',
  'cmdorctrl',
  'shift',
  'cmd',
  'command',
  'super',
]);

const VALID_KEYS = new Set([
  'space',
  'enter',
  'tab',
  'escape',
  'esc',
  'f1',
  'f2',
  'f3',
  'f4',
  'f5',
  'f6',
  'f7',
  'f8',
  'f9',
  'f10',
  'f11',
  'f12',
]);

/**
 * Validates and formats an accelerator string for Electron globalShortcut.
 */
export function normalizeAcceleratorChord(rawChord: string): string | null {
  const trimmed = String(rawChord || '').trim();
  if (!trimmed) {
    return null;
  }

  const parts = trimmed.split('+').map((p) => p.trim());
  if (parts.length === 0) {
    return null;
  }

  const keyPart = parts[parts.length - 1].toLowerCase();
  if (!isValidKey(keyPart)) {
    return null;
  }

  const modifierParts = parts.slice(0, -1).map((m) => m.toLowerCase());
  if (modifierParts.length === 0 || !modifierParts.every((m) => VALID_MODIFIERS.has(m))) {
    return null;
  }

  return formatNormalizedChord(modifierParts, keyPart);
}

function isValidKey(key: string): boolean {
  return /^[a-z0-9]$/i.test(key) || VALID_KEYS.has(key);
}

function formatNormalizedChord(modifiers: string[], key: string): string {
  const formattedMods = modifiers.map((mod) => {
    if (mod === 'commandorcontrol' || mod === 'cmdorctrl') return 'CommandOrControl';
    if (mod === 'ctrl' || mod === 'control') return 'Ctrl';
    if (mod === 'alt' || mod === 'option') return 'Alt';
    if (mod === 'shift') return 'Shift';
    if (mod === 'cmd' || mod === 'command') return 'Cmd';
    return mod.charAt(0).toUpperCase() + mod.slice(1);
  });

  const formattedKey = key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1);
  return [...formattedMods, formattedKey].join('+');
}

/**
 * Creates a lifecycle-managed controller for registering the companion global shortcut.
 */
export function createCompanionShortcutController(
  globalShortcut: GlobalShortcutLike,
  onTrigger: () => void
): CompanionShortcutController {
  let activeAccelerator: string | null = null;
  let state: CompanionShortcutRegistration = {
    registered: false,
    chord: DEFAULT_COMPANION_SHORTCUT,
    error: null,
  };

  const release = (): void => {
    if (!activeAccelerator) return;
    try {
      globalShortcut.unregister(activeAccelerator);
    } catch {
      // Best effort recovery on unregister failures.
    }
    activeAccelerator = null;
  };

  return {
    current: () => state,

    dispose: () => {
      release();
      state = { registered: false, chord: state.chord, error: null };
    },

    apply: (rawChord: string, enabled = true): CompanionShortcutRegistration => {
      release();

      const normalized = normalizeAcceleratorChord(rawChord);
      const chord = normalized ?? rawChord;

      if (!enabled) {
        state = { registered: false, chord, error: null };
        return state;
      }

      if (!normalized) {
        state = { registered: false, chord, error: 'invalid' };
        return state;
      }

      const success = attemptRegister(globalShortcut, normalized, onTrigger);
      if (success) {
        activeAccelerator = normalized;
        state = { registered: true, chord: normalized, error: null };
      } else {
        state = { registered: false, chord: normalized, error: 'taken' };
      }

      return state;
    },
  };
}

function attemptRegister(
  globalShortcut: GlobalShortcutLike,
  accelerator: string,
  callback: () => void
): boolean {
  try {
    if (globalShortcut.isRegistered(accelerator)) {
      return false;
    }
    return globalShortcut.register(accelerator, callback);
  } catch {
    return false;
  }
}
