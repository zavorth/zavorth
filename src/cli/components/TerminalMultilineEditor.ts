/**
 * TerminalMultilineEditor — pure cursor and line utilities for the Ink composer.
 *
 * Concept ported from xai-ratatui-textarea (grok build): free cursor movement
 * inside multiline prompts with real line breaks. Framework-free: operates on
 * { value, cursor } and returns new offsets. The Ink wiring lives in
 * ZavorthCliTerminalShellInkApp; the reducer owns state transitions.
 */

export interface EditorCursor {
  readonly line: number;
  readonly column: number;
}

export function splitEditorLines(value: string): string[] {
  return String(value || '').split('\n');
}

export function cursorLineCol(value: string, cursor: number): EditorCursor {
  const safe = Math.min(Math.max(0, cursor), value.length);
  const before = value.slice(0, safe);
  const line = before.split('\n').length - 1;
  const lastBreak = before.lastIndexOf('\n');
  return { line, column: safe - lastBreak - 1 };
}

export function offsetFromLineCol(lines: readonly string[], line: number, column: number): number {
  const clampedLine = Math.min(Math.max(0, line), lines.length - 1);
  let offset = 0;
  for (let index = 0; index < clampedLine; index += 1) {
    offset += (lines[index] || '').length + 1;
  }
  const current = lines[clampedLine] || '';
  return offset + Math.min(Math.max(0, column), current.length);
}

export function lineStartOffset(value: string, cursor: number): number {
  const before = value.slice(0, Math.min(Math.max(0, cursor), value.length));
  return before.lastIndexOf('\n') + 1;
}

export function lineEndOffset(value: string, cursor: number): number {
  const safe = Math.min(Math.max(0, cursor), value.length);
  const nextBreak = value.indexOf('\n', safe);
  return nextBreak === -1 ? value.length : nextBreak;
}

export function moveCursorVertically(value: string, cursor: number, delta: -1 | 1): number {
  const lines = splitEditorLines(value);
  const { line, column } = cursorLineCol(value, cursor);
  const target = line + delta;
  if (target < 0 || target >= lines.length) return cursor;
  return offsetFromLineCol(lines, target, column);
}

export function isFirstLine(value: string, cursor: number): boolean {
  return cursorLineCol(value, cursor).line === 0;
}

export function isLastLine(value: string, cursor: number): boolean {
  const lines = splitEditorLines(value);
  return cursorLineCol(value, cursor).line === lines.length - 1;
}

function isWordChar(char: string): boolean {
  return /[\p{L}\p{N}_]/u.test(char);
}

export function moveCursorWord(value: string, cursor: number, direction: -1 | 1): number {
  const safe = Math.min(Math.max(0, cursor), value.length);
  if (direction < 0) {
    let index = safe;
    while (index > 0 && !isWordChar(value[index - 1] || '')) index -= 1;
    while (index > 0 && isWordChar(value[index - 1] || '')) index -= 1;
    return index;
  }
  let index = safe;
  while (index < value.length && !isWordChar(value[index] || '')) index += 1;
  while (index < value.length && isWordChar(value[index] || '')) index += 1;
  return index;
}

/** Renders value with a visible block cursor for Ink <Text> output. */
export function renderEditorWithCursor(value: string, cursor: number, placeholder: string): string {
  if (!value) return placeholder;
  const safe = Math.min(Math.max(0, cursor), value.length);
  if (safe >= value.length) return `${value}▌`;
  return `${value.slice(0, safe)}▌${value.slice(safe)}`;
}
