/**
 * Pure key-routing and match-label helpers for the Find-in-Page overlay.
 */

import { comboFromEvent, type KeyInputEvent } from './combo';

export type FindBarAction = 'next' | 'previous' | 'close';

export interface FindInPageOptions {
  readonly forward?: boolean;
  readonly findNext?: boolean;
  readonly matchCase?: boolean;
}

export type FindInPageStopAction = 'clearSelection' | 'keepSelection' | 'activateSelection';

export interface FindInPageResult {
  readonly requestId: number;
  readonly activeMatchOrdinal: number;
  readonly matches: number;
  readonly finalUpdate: boolean;
}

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

export interface FindInPagePort {
  start(query: string): Promise<number> | number;
  next(query: string): Promise<number> | number;
  previous(query: string): Promise<number> | number;
  stop(action?: FindInPageStopAction): Promise<void> | void;
}

export interface FindInPageController {
  setQuery(query: string): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  close(): Promise<void>;
  getQuery(): string;
}

/**
 * Creates a pure Find-in-Page controller backed by an injected execution port.
 */
export function createFindInPageController(port: FindInPagePort): FindInPageController {
  let currentQuery = '';

  return {
    async setQuery(query: string): Promise<void> {
      currentQuery = query;
      if (!query.trim()) {
        await port.stop('clearSelection');
        return;
      }
      await port.start(query);
    },

    async next(): Promise<void> {
      if (!currentQuery.trim()) return;
      await port.next(currentQuery);
    },

    async previous(): Promise<void> {
      if (!currentQuery.trim()) return;
      await port.previous(currentQuery);
    },

    async close(): Promise<void> {
      currentQuery = '';
      await port.stop('clearSelection');
    },

    getQuery(): string {
      return currentQuery;
    },
  };
}
