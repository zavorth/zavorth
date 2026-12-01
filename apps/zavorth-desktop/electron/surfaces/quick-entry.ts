const DEFAULT_QUICK_ENTRY_SHORTCUT = 'CommandOrControl+Shift+Space';

const QUICK_ENTRY_WINDOW_WIDTH = 640;
const QUICK_ENTRY_WINDOW_HEIGHT = 168;
const QUICK_ENTRY_TOP_FRACTION = 0.22;

const ACCELERATOR_MODIFIERS = new Set([
  'alt',
  'altgr',
  'cmd',
  'cmdorctrl',
  'command',
  'commandorcontrol',
  'control',
  'ctrl',
  'meta',
  'option',
  'shift',
  'super',
]);

const ACCELERATOR_KEYS = new Set([
  'backspace',
  'delete',
  'down',
  'end',
  'enter',
  'escape',
  'home',
  'insert',
  'left',
  'medianexttrack',
  'mediaplaypause',
  'mediaprevioustrack',
  'mediastop',
  'pagedown',
  'pageup',
  'plus',
  'printscreen',
  'return',
  'right',
  'space',
  'tab',
  'up',
  'volumedown',
  'volumemute',
  'volumeup',
]);

const ACCELERATOR_PUNCTUATION = new Set([
  '!', '"', '#', '$', '%', '&', "'", '(', ')', '*', '+', ',', '-', '.', '/',
  ':', ';', '<', '=', '>', '?', '@', '[', '\\', ']', '^', '_', '`', '{', '|',
  '}', '~',
]);

export type QuickEntryShortcutError =
  | 'empty'
  | 'invalid-key'
  | 'invalid-modifier'
  | 'no-key'
  | 'no-modifier'
  | 'reserved';

export type QuickEntryShortcutParse =
  | { ok: false; reason: QuickEntryShortcutError }
  | { accelerator: string; ok: true };

function isAcceleratorKey(token: string): boolean {
  if (ACCELERATOR_KEYS.has(token)) {
    return true;
  }

  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(token)) {
    return true;
  }

  if (/^num(?:[0-9]|lock|dec|add|sub|mult|div)$/.test(token)) {
    return true;
  }

  return token.length === 1 && (/^[a-z0-9]$/.test(token) || ACCELERATOR_PUNCTUATION.has(token));
}

export function parseQuickEntryShortcut(raw: unknown): QuickEntryShortcutParse {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, reason: 'empty' };
  }

  const parts = raw
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return { ok: false, reason: 'empty' };
  }

  const modifiers: string[] = [];
  let key: null | string = null;

  for (const part of parts) {
    const lower = part.toLowerCase();

    if (ACCELERATOR_MODIFIERS.has(lower)) {
      if (key) {
        return { ok: false, reason: 'invalid-modifier' };
      }

      modifiers.push(lower);
      continue;
    }

    if (key) {
      return { ok: false, reason: 'invalid-key' };
    }

    if (!isAcceleratorKey(lower)) {
      return { ok: false, reason: 'invalid-key' };
    }

    key = lower;
  }

  if (!key) {
    return { ok: false, reason: 'no-key' };
  }

  if (modifiers.length === 0) {
    return { ok: false, reason: 'no-modifier' };
  }

  if (key === 'escape') {
    return { ok: false, reason: 'reserved' };
  }

  const seen = new Set<string>();

  const normalizedModifiers = modifiers
    .map((modifier) => CANONICAL_MODIFIER[modifier] ?? modifier)
    .filter((modifier) => (seen.has(modifier) ? false : (seen.add(modifier), true)))
    .sort((left, right) => MODIFIER_ORDER.indexOf(left) - MODIFIER_ORDER.indexOf(right));

  return { accelerator: [...normalizedModifiers, canonicalKey(key)].join('+'), ok: true };
}

const CANONICAL_MODIFIER: Record<string, string> = {
  alt: 'Alt',
  altgr: 'AltGr',
  cmd: 'Command',
  cmdorctrl: 'CommandOrControl',
  command: 'Command',
  commandorcontrol: 'CommandOrControl',
  control: 'Control',
  ctrl: 'Control',
  meta: 'Super',
  option: 'Option',
  shift: 'Shift',
  super: 'Super',
};

const MODIFIER_ORDER = [
  'CommandOrControl',
  'Command',
  'Control',
  'Super',
  'Alt',
  'Option',
  'AltGr',
  'Shift',
];

const CANONICAL_KEY: Record<string, string> = {
  backspace: 'Backspace',
  delete: 'Delete',
  down: 'Down',
  end: 'End',
  enter: 'Enter',
  escape: 'Escape',
  home: 'Home',
  insert: 'Insert',
  left: 'Left',
  medianexttrack: 'MediaNextTrack',
  mediaplaypause: 'MediaPlayPause',
  mediaprevioustrack: 'MediaPreviousTrack',
  mediastop: 'MediaStop',
  pagedown: 'PageDown',
  pageup: 'PageUp',
  plus: 'Plus',
  printscreen: 'PrintScreen',
  return: 'Return',
  right: 'Right',
  space: 'Space',
  tab: 'Tab',
  up: 'Up',
  volumedown: 'VolumeDown',
  volumemute: 'VolumeMute',
  volumeup: 'VolumeUp',
};

function canonicalKey(key: string): string {
  if (CANONICAL_KEY[key]) {
    return CANONICAL_KEY[key];
  }

  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(key)) {
    return key.toUpperCase();
  }

  if (key.length === 1 && /^[a-z]$/.test(key)) {
    return key.toUpperCase();
  }

  return key;
}

export interface QuickEntrySettings {
  enabled: boolean;
  shortcut: string;
}

export function sanitizeQuickEntrySettings(raw: unknown): QuickEntrySettings {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const parsed = parseQuickEntryShortcut(record.shortcut);

  return {
    enabled: record.enabled === undefined ? true : record.enabled === true,
    shortcut: parsed.ok ? parsed.accelerator : DEFAULT_QUICK_ENTRY_SHORTCUT,
  };
}

export interface GlobalShortcutLike {
  isRegistered(accelerator: string): boolean;
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
}

export type QuickEntryRegistrationError = 'invalid' | 'taken';

export interface QuickEntryRegistration {
  error: null | QuickEntryRegistrationError;
  registered: boolean;
  shortcut: string;
}

export interface QuickEntryShortcutController {
  current(): QuickEntryRegistration;
  dispose(): void;
  apply(settings: QuickEntrySettings): QuickEntryRegistration;
}

export function createQuickEntryShortcut(
  globalShortcut: GlobalShortcutLike,
  onTrigger: () => void,
): QuickEntryShortcutController {
  let active: null | string = null;
  let state: QuickEntryRegistration = {
    error: null,
    registered: false,
    shortcut: DEFAULT_QUICK_ENTRY_SHORTCUT,
  };

  const release = () => {
    if (active) {
      try {
        globalShortcut.unregister(active);
      } catch {
        // Ignore stale shortcut release failure.
      }
      active = null;
    }
  };

  return {
    apply(settings) {
      const parsed = parseQuickEntryShortcut(settings.shortcut);
      const shortcut = parsed.ok ? parsed.accelerator : settings.shortcut;

      release();

      if (!settings.enabled) {
        state = { error: null, registered: false, shortcut };
        return state;
      }

      if (!parsed.ok) {
        state = { error: 'invalid', registered: false, shortcut };
        return state;
      }

      let ok = false;

      try {
        ok = globalShortcut.isRegistered(parsed.accelerator)
          ? false
          : globalShortcut.register(parsed.accelerator, onTrigger);
      } catch {
        ok = false;
      }

      active = ok ? parsed.accelerator : null;
      state = { error: ok ? null : 'taken', registered: ok, shortcut: parsed.accelerator };

      return state;
    },
    current() {
      return state;
    },
    dispose() {
      release();
      state = { ...state, error: null, registered: false };
    },
  };
}

export function quickEntryWindowBounds(workArea?: {
  height: number;
  width: number;
  x: number;
  y: number;
}): {
  height: number;
  width: number;
  x: number;
  y: number;
} {
  const width = Math.min(QUICK_ENTRY_WINDOW_WIDTH, workArea?.width ?? QUICK_ENTRY_WINDOW_WIDTH);
  const height = Math.min(QUICK_ENTRY_WINDOW_HEIGHT, workArea?.height ?? QUICK_ENTRY_WINDOW_HEIGHT);

  if (!workArea) {
    return { height, width, x: 0, y: 0 };
  }

  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const maxY = workArea.y + workArea.height - height;
  const y = Math.round(
    Math.min(Math.max(workArea.y, workArea.y + workArea.height * QUICK_ENTRY_TOP_FRACTION), maxY),
  );

  return { height, width, x, y };
}

export {
  DEFAULT_QUICK_ENTRY_SHORTCUT,
  QUICK_ENTRY_TOP_FRACTION,
  QUICK_ENTRY_WINDOW_HEIGHT,
  QUICK_ENTRY_WINDOW_WIDTH,
};
