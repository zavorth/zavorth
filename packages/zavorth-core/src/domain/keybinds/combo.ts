/**
 * Hotkey combo normalization, parsing, and formatting.
 *
 * Implements deterministic canonicalization, Mac/standard modifier mappings,
 * input-focus guards, and two-stroke chord support without DOM dependencies.
 */

interface NavigatorLike {
  readonly platform?: string | undefined;
  readonly userAgent?: string | undefined;
  readonly userAgentData?: { readonly platform?: string | undefined } | undefined;
}

const resolvedNavigator = (
  typeof globalThis !== 'undefined' && 'navigator' in globalThis
    ? (globalThis as unknown as { navigator?: NavigatorLike }).navigator
    : undefined
);

const processObj =
  typeof globalThis !== 'undefined' && 'process' in globalThis
    ? (globalThis as unknown as { process?: { readonly platform?: string } }).process
    : undefined;

const isDarwinProcess =
  typeof processObj?.platform === 'string' && processObj.platform === 'darwin';

export const IS_MAC = Boolean(
  isDarwinProcess ||
    (resolvedNavigator &&
      /mac/i.test(
        resolvedNavigator.platform ||
          resolvedNavigator.userAgentData?.platform ||
          resolvedNavigator.userAgent ||
          ''
      ))
);

export function isMacPlatform(): boolean {
  return IS_MAC;
}

const CODE_TO_KEY_MAP: Readonly<Record<string, string>> = {
  Backquote: '`',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Comma: ',',
  Equal: '=',
  Minus: '-',
  Period: '.',
  Quote: "'",
  Semicolon: ';',
  Slash: '/',
  Space: 'space',
  Enter: 'enter',
  Escape: 'escape',
  Backspace: 'backspace',
  Tab: 'tab',
  PageUp: 'pageup',
  PageDown: 'pagedown',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'home',
  End: 'end',
  Delete: 'delete',
};

const MODIFIER_KEY_CODES = new Set([
  'AltLeft',
  'AltRight',
  'ControlLeft',
  'ControlRight',
  'MetaLeft',
  'MetaRight',
  'ShiftLeft',
  'ShiftRight',
]);

const MODIFIER_NAMES = new Set(['Alt', 'Control', 'Meta', 'Shift']);

const PUNCTUATION_KEYS = new Set(
  Object.values(CODE_TO_KEY_MAP).filter((token) => token.length === 1)
);

function baseKeyFromCode(code: string): string | null {
  if (code.startsWith('Key')) {
    return code.slice(3).toLowerCase();
  }
  if (code.startsWith('Digit')) {
    return code.slice(5);
  }
  if (code.startsWith('Numpad')) {
    const digit = code.slice(6);
    return /^[0-9]$/.test(digit) ? digit : null;
  }
  if (code.startsWith('F') && /^F\d{1,2}$/.test(code)) {
    return code.toLowerCase();
  }
  return CODE_TO_KEY_MAP[code] ?? null;
}

function baseKeyFromEventKey(key: string, shiftKey: boolean): string | null {
  if (/^[a-z]$/i.test(key)) {
    return key.toLowerCase();
  }
  return !shiftKey && PUNCTUATION_KEYS.has(key) ? key : null;
}

/**
 * Minimal structural contract for keyboard events.
 * Compatible with both DOM KeyboardEvent and synthetic events.
 */
export interface KeyInputEvent {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly isComposing?: boolean | undefined;
}

/**
 * Normalizes a keyboard event into a canonical lowercase combo string (e.g. 'mod+k').
 * Returns null if only modifiers are held or if IME composition is active.
 */
export function comboFromEvent(event: KeyInputEvent): string | null {
  if (event.isComposing || event.key === 'Process') {
    return null;
  }

  if (MODIFIER_KEY_CODES.has(event.code) || MODIFIER_NAMES.has(event.key)) {
    return null;
  }

  const base = baseKeyFromEventKey(event.key, event.shiftKey) ?? baseKeyFromCode(event.code);
  if (!base) {
    return null;
  }

  const segments: string[] = [];

  // macOS treats Meta (Cmd) as 'mod' and Control as physical 'ctrl'.
  // Non-macOS folds Ctrl into 'mod'.
  if (event.metaKey || (event.ctrlKey && !IS_MAC)) {
    segments.push('mod');
  }

  if (event.ctrlKey && IS_MAC) {
    segments.push('ctrl');
  }

  if (event.altKey) {
    segments.push('alt');
  }

  if (event.shiftKey) {
    segments.push('shift');
  }

  segments.push(base);
  return segments.join('+');
}

/**
 * Standardizes a combo string to platform convention.
 * On non-Mac platforms, physical 'ctrl' folds to 'mod'.
 */
export function canonicalizeCombo(combo: string): string {
  const trimmed = combo.trim().toLowerCase();
  return IS_MAC ? trimmed : trimmed.replace(/\bctrl\b/g, 'mod');
}

const TOKEN_SYMBOLS: Readonly<Record<string, string>> = {
  enter: '↵',
  escape: 'Esc',
  backspace: '⌫',
  tab: '⇥',
  pageup: 'PgUp',
  pagedown: 'PgDn',
  space: 'Space',
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  delete: 'Del',
};

function labelForBaseKey(base: string): string {
  if (TOKEN_SYMBOLS[base]) {
    return TOKEN_SYMBOLS[base];
  }
  if (/^f\d{1,2}$/.test(base)) {
    return base.toUpperCase();
  }
  return base.length === 1 ? base.toUpperCase() : base;
}

/**
 * Formats a single modifier token for UI presentation ('mod' -> '⌘' or 'Ctrl').
 */
export function formatModifierToken(mod: string): string {
  switch (mod) {
    case 'mod':
      return IS_MAC ? '⌘' : 'Ctrl';
    case 'ctrl':
      return IS_MAC ? '⌃' : 'Ctrl';
    case 'alt':
      return IS_MAC ? '⌥' : 'Alt';
    case 'shift':
      return IS_MAC ? '⇧' : 'Shift';
    default:
      return mod;
  }
}

/**
 * Decomposes a combo into individual badge tokens for keycap display.
 */
export function comboTokens(combo: string): string[] {
  const parts = combo.split('+');
  const base = parts.pop() ?? '';
  return [...parts.map(formatModifierToken), labelForBaseKey(base)];
}

/**
 * Formats a combo into a readable string (e.g. '⌘K' on Mac, 'Ctrl+K' on Windows).
 */
export function formatCombo(combo: string): string {
  const tokens = comboTokens(combo);
  return IS_MAC ? tokens.join('') : tokens.join('+');
}

/**
 * Checks whether an event target is an active text entry input.
 * Structural check without DOM dependencies.
 */
export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }
  const el = target as {
    readonly isContentEditable?: boolean | undefined;
    readonly tagName?: string | undefined;
  };
  if (el.isContentEditable) {
    return true;
  }
  const tag = el.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

const INPUT_SAFE_ACTIONS = new Set([
  'composer.modelPicker',
  'composer.voice',
  'keybinds.openPanel',
  'nav.commandPalette',
  'session.next',
  'session.prev',
  'view.findInPage',
]);

const TEXT_NAVIGATION_KEYS = new Set([
  'up',
  'down',
  'left',
  'right',
  'home',
  'end',
  'pageup',
  'pagedown',
]);

/**
 * Determines whether a shortcut is permitted while typing in a text field.
 */
export function actionAllowedInInput(actionId: string, combo: string): boolean {
  const base = combo.split('+').pop();
  if (!base || base === 'mod' || base === 'ctrl' || TEXT_NAVIGATION_KEYS.has(base)) {
    return false;
  }

  if (/^(?:mod|ctrl)(?:\+|$)/.test(combo)) {
    return true;
  }

  return INPUT_SAFE_ACTIONS.has(actionId);
}
