/**
 * Island hotkey parser — the renderer-side authoral mirror of the accelerator
 * vocabulary the Electron main process validates (electron/island-hotkeys.ts).
 *
 * Pure functions only: keyboard events and raw strings in, typed results out,
 * never a throw. Fail-closed by contract: anything malformed reads as
 * `invalid`, never as a half-combo.
 */

/** Interpretation of a keyboard event pressed during hotkey capture. */
export type HotkeyCaptureResult =
  | { status: 'ok'; accelerator: string }
  | { status: 'modifier_only' }
  | { status: 'escape_reserved' }
  | { status: 'invalid_key' };

/** Fail-closed parse of a raw accelerator string. */
export type AcceleratorParseResult =
  | { status: 'ok'; accelerator: string }
  | { status: 'invalid' };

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
  'Enter', 'Equal', 'Esc', 'Escape', 'F1', 'F10', 'F11', 'F12', 'F13', 'F14',
  'F15', 'F16', 'F17', 'F18', 'F19', 'F2', 'F20', 'F21', 'F22', 'F23', 'F24',
  'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'Home', 'Insert', 'Left', 'Minus',
  'Numlock', 'Pagedown', 'Pageup', 'Period', 'Plus', 'Printscreen', 'Return',
  'Right', 'Scrolllock', 'Semicolon', 'Slash', 'Space', 'Tab', 'Up',
  ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)),
]);

/** KeyboardEvent.key values that are modifiers themselves. */
const MODIFIER_EVENT_KEYS: ReadonlySet<string> = new Set([
  'Alt',
  'AltGraph',
  'Control',
  'Ctrl',
  'Meta',
  'OS',
  'Shift',
]);

/** KeyboardEvent.key aliases mapped onto Electron key names. */
const KEY_EVENT_ALIASES: Readonly<Record<string, string>> = {
  ' ': 'Space',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ArrowUp: 'Up',
  '`': 'Backquote',
  CapsLock: 'Capslock',
  ',': 'Comma',
  '=': 'Equal',
  '-': 'Minus',
  '.': 'Period',
  '+': 'Plus',
  ';': 'Semicolon',
  '/': 'Slash',
  Escape: 'Esc',
  NumLock: 'Numlock',
  PageDown: 'Pagedown',
  PageUp: 'Pageup',
  PrintScreen: 'Printscreen',
  ScrollLock: 'Scrolllock',
};

function resolveKeyEventToken(eventKey: string): string | null {
  if (ACCELERATOR_KEYS.has(eventKey)) {
    return eventKey;
  }
  const aliased = KEY_EVENT_ALIASES[eventKey];
  if (aliased) {
    return aliased;
  }
  if (/^[a-z]$/.test(eventKey)) {
    return eventKey.toUpperCase();
  }
  return null;
}

/** Parses a live keyboard event into an accelerator ready for the bridge. */
export function parseAcceleratorFromKeyboardEvent(event: KeyboardEvent): HotkeyCaptureResult {
  if (event.key === 'Escape') {
    return { status: 'escape_reserved' };
  }
  if (MODIFIER_EVENT_KEYS.has(event.key)) {
    return { status: 'modifier_only' };
  }

  const keyToken = resolveKeyEventToken(event.key);
  if (!keyToken) {
    return { status: 'invalid_key' };
  }

  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) {
    parts.push('CommandOrControl');
  }
  if (event.altKey) {
    parts.push('Alt');
  }
  if (event.shiftKey) {
    parts.push('Shift');
  }
  parts.push(keyToken);

  return { status: 'ok', accelerator: parts.join('+') };
}

/** Validates a raw accelerator string fail-closed, normalizing whitespace. */
export function parseAcceleratorString(raw: string): AcceleratorParseResult {
  if (typeof raw !== 'string') {
    return { status: 'invalid' };
  }

  const tokens = raw.trim().split('+').map((token) => token.trim());
  if (tokens.some((token) => token.length === 0)) {
    return { status: 'invalid' };
  }

  const key = tokens[tokens.length - 1];
  if (!key || !ACCELERATOR_KEYS.has(key)) {
    return { status: 'invalid' };
  }
  if (!tokens.slice(0, -1).every((token) => ACCELERATOR_MODIFIERS.has(token))) {
    return { status: 'invalid' };
  }

  return { status: 'ok', accelerator: tokens.join('+') };
}

/** Display aliases — hardcoded strings, no i18n, Ctrl-first platform tone. */
const CHIP_MODIFIER_ALIASES: Readonly<Record<string, string>> = {
  CommandOrControl: 'Ctrl',
  Command: 'Ctrl',
  Cmd: 'Ctrl',
  Control: 'Ctrl',
  Ctrl: 'Ctrl',
  Meta: 'Ctrl',
  Super: 'Ctrl',
  Alt: 'Alt',
  AltGr: 'Alt',
  Option: 'Alt',
  Shift: 'Shift',
};

/** Splits a validated accelerator into friendly chips for rendering. */
export function formatAcceleratorChips(accelerator: string): string[] {
  const parsed = parseAcceleratorString(accelerator);
  if (parsed.status !== 'ok') {
    return [];
  }
  return parsed.accelerator
    .split('+')
    .map((token) => CHIP_MODIFIER_ALIASES[token] ?? token);
}
