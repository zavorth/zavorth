/**
 * Pure key-routing and match-label helpers for the Find-in-Page overlay.
 */

import { comboFromEvent, type KeyInputEvent } from './combo';

export type FindBarAction = 'next' | 'previous' | 'close';

/**
 * Resolves a capture-phase keydown event while the FindBar is open.
 * Returns null when the key should pass through to the rest of the page.
 */
export function findBarKeyAction(
  event: KeyInputEvent,
  options: { readonly isInputFocused: boolean }
): FindBarAction | null {
  const combo = comboFromEvent(event);
  if (!combo) {
    return null;
  }

  if (combo === 'escape') {
    return 'close';
  }

  if (combo === 'mod+g') {
    return 'next';
  }

  if (combo === 'mod+shift+g') {
    return 'previous';
  }

  if (options.isInputFocused) {
    if (combo === 'enter') {
      return 'next';
    }
    if (combo === 'shift+enter') {
      return 'previous';
    }
  }

  return null;
}

/**
 * Formats match ordinal and total count for the find-bar counter.
 */
export function formatFindMatchLabel(ordinal: number, count: number): string {
  if (count <= 0) {
    return '0/0';
  }
  const safeOrdinal = Math.min(Math.max(ordinal, 1), count);
  return `${safeOrdinal}/${count}`;
}
