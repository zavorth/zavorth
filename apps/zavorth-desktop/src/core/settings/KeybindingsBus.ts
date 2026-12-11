import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

export type KeybindingAction =
  | 'commandPalette'
  | 'newSession'
  | 'toggleRightPanel'
  | 'openSettings';

export interface KeybindingCombo {
  readonly key: string;
  readonly ctrlOrMeta: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
}

export type KeybindingsMap = Readonly<Record<KeybindingAction, KeybindingCombo>>;

export const KEYBINDINGS_STORAGE_KEY = 'zavorth.keybindings.v1';

export const KEYBINDING_ACTIONS: readonly KeybindingAction[] = [
  'commandPalette',
  'newSession',
  'toggleRightPanel',
  'openSettings',
];

export const DEFAULT_KEYBINDINGS: KeybindingsMap = {
  commandPalette: { key: 'k', ctrlOrMeta: true, shift: false, alt: false },
  newSession: { key: 'n', ctrlOrMeta: true, shift: false, alt: false },
  toggleRightPanel: { key: 'b', ctrlOrMeta: true, shift: true, alt: false },
  openSettings: { key: ',', ctrlOrMeta: true, shift: false, alt: false },
};

const MODIFIER_ONLY_KEYS = new Set([
  'control',
  'shift',
  'alt',
  'meta',
  'capslock',
  'numlock',
  'scrolllock',
  'escape',
  'tab',
]);

function isKeybindingCombo(value: unknown): value is KeybindingCombo {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.key === 'string' &&
    record.key.trim().length > 0 &&
    typeof record.ctrlOrMeta === 'boolean' &&
    typeof record.shift === 'boolean' &&
    typeof record.alt === 'boolean'
  );
}

export function readStoredKeybindings(): KeybindingsMap {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return DEFAULT_KEYBINDINGS;
  }

  try {
    const raw = window.localStorage.getItem(KEYBINDINGS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_KEYBINDINGS;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_KEYBINDINGS;
    }
    const record = parsed as Record<string, unknown>;
    return {
      commandPalette: isKeybindingCombo(record.commandPalette)
        ? { ...record.commandPalette, key: record.commandPalette.key.toLowerCase() }
        : DEFAULT_KEYBINDINGS.commandPalette,
      newSession: isKeybindingCombo(record.newSession)
        ? { ...record.newSession, key: record.newSession.key.toLowerCase() }
        : DEFAULT_KEYBINDINGS.newSession,
      toggleRightPanel: isKeybindingCombo(record.toggleRightPanel)
        ? { ...record.toggleRightPanel, key: record.toggleRightPanel.key.toLowerCase() }
        : DEFAULT_KEYBINDINGS.toggleRightPanel,
      openSettings: isKeybindingCombo(record.openSettings)
        ? { ...record.openSettings, key: record.openSettings.key.toLowerCase() }
        : DEFAULT_KEYBINDINGS.openSettings,
    };
  } catch (error) {
    rendererLogger.warn('[KeybindingsBus] Failed to read stored keybindings:', error);
    return DEFAULT_KEYBINDINGS;
  }
}

function persistKeybindings(map: KeybindingsMap): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(KEYBINDINGS_STORAGE_KEY, JSON.stringify(map));
  } catch (error) {
    rendererLogger.warn('[KeybindingsBus] Failed to persist keybindings:', error);
  }
}

export function serializeKeybinding(combo: KeybindingCombo): string {
  const parts: string[] = [];
  if (combo.ctrlOrMeta) parts.push('mod');
  if (combo.alt) parts.push('alt');
  if (combo.shift) parts.push('shift');
  parts.push(combo.key.toLowerCase());
  return parts.join('+');
}

export function findKeybindingConflicts(
  map: KeybindingsMap,
): Readonly<Record<KeybindingAction, KeybindingAction | null>> {
  const seen = new Map<string, KeybindingAction[]>();
  for (const action of KEYBINDING_ACTIONS) {
    const signature = serializeKeybinding(map[action]);
    const list = seen.get(signature);
    if (list) {
      list.push(action);
    } else {
      seen.set(signature, [action]);
    }
  }

  const conflicts: Record<KeybindingAction, KeybindingAction | null> = {
    commandPalette: null,
    newSession: null,
    toggleRightPanel: null,
    openSettings: null,
  };

  for (const action of KEYBINDING_ACTIONS) {
    const signature = serializeKeybinding(map[action]);
    const group = seen.get(signature) ?? [];
    const peer = group.find((candidate) => candidate !== action) ?? null;
    conflicts[action] = peer;
  }

  return conflicts;
}

export interface KeyboardEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

export function matchesKeybinding(
  event: KeyboardEventLike,
  combo: KeybindingCombo,
): boolean {
  const hasCtrlOrMeta = event.ctrlKey || event.metaKey;
  if (hasCtrlOrMeta !== combo.ctrlOrMeta) {
    return false;
  }
  if (event.shiftKey !== combo.shift) {
    return false;
  }
  if (event.altKey !== combo.alt) {
    return false;
  }
  return event.key.toLowerCase() === combo.key.toLowerCase();
}

export function extractKeybindingFromEvent(
  event: KeyboardEventLike,
): KeybindingCombo | null {
  const normalizedKey = event.key.toLowerCase();
  if (!normalizedKey || MODIFIER_ONLY_KEYS.has(normalizedKey)) {
    return null;
  }
  const ctrlOrMeta = event.ctrlKey || event.metaKey;
  const isFunctionKey = /^f\d{1,2}$/i.test(event.key);
  if (!ctrlOrMeta && !event.altKey && !isFunctionKey) {
    return null;
  }
  return {
    key: normalizedKey,
    ctrlOrMeta,
    shift: event.shiftKey,
    alt: event.altKey,
  };
}

function formatKeyLabel(key: string): string {
  if (key === ' ') return 'Space';
  if (key.length === 1) return key.toUpperCase();
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function formatKeybinding(combo: KeybindingCombo, isMac = false): string {
  const keyLabel = formatKeyLabel(combo.key);
  if (isMac) {
    const parts: string[] = [];
    if (combo.ctrlOrMeta) parts.push('⌘');
    if (combo.alt) parts.push('⌥');
    if (combo.shift) parts.push('⇧');
    parts.push(keyLabel);
    return parts.join('');
  }
  const parts: string[] = [];
  if (combo.ctrlOrMeta) parts.push('Ctrl');
  if (combo.alt) parts.push('Alt');
  if (combo.shift) parts.push('Shift');
  parts.push(keyLabel);
  return parts.join('+');
}

export const keybindingsStore = atom<KeybindingsMap>(readStoredKeybindings());

export function updateKeybinding(
  action: KeybindingAction,
  combo: KeybindingCombo,
): KeybindingsMap {
  const current = keybindingsStore.get();
  const next: KeybindingsMap = {
    ...current,
    [action]: {
      ...combo,
      key: combo.key.toLowerCase(),
    },
  };
  keybindingsStore.set(next);
  persistKeybindings(next);
  return next;
}

export function resetKeybinding(action: KeybindingAction): KeybindingsMap {
  const current = keybindingsStore.get();
  const next: KeybindingsMap = {
    ...current,
    [action]: DEFAULT_KEYBINDINGS[action],
  };
  keybindingsStore.set(next);
  persistKeybindings(next);
  return next;
}

export function resetAllKeybindings(): KeybindingsMap {
  keybindingsStore.set(DEFAULT_KEYBINDINGS);
  persistKeybindings(DEFAULT_KEYBINDINGS);
  return DEFAULT_KEYBINDINGS;
}
