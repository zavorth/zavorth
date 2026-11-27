/**
 * Pure key-routing, match-label, and race-safe request lifecycle helpers for the Find-in-Page overlay.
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
  options: { readonly isInputFocused: boolean },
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

export interface FindInPageControllerState {
  readonly query: string;
  readonly activeRequestId: number | null;
  readonly searching: boolean;
  readonly ordinal: number;
  readonly count: number;
}

export interface FindInPageControllerOptions {
  readonly onStateChange?: (state: FindInPageControllerState) => void;
  readonly settleTimeoutMs?: number;
  readonly scheduleTimeout?: (callback: () => void, ms: number) => () => void;
}

export interface FindInPageResultOutcome {
  readonly accepted: boolean;
  readonly settled: boolean;
  readonly ordinal: number;
  readonly count: number;
}

export interface FindInPageController {
  setQuery(query: string): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  close(): Promise<void>;
  applyResult(result: FindInPageResult): FindInPageResultOutcome;
  getState(): FindInPageControllerState;
  getQuery(): string;
}

const DEFAULT_SETTLE_TIMEOUT_MS = 2_500;

/**
 * Creates a pure Find-in-Page controller backed by an injected execution port.
 *
 * Tracks request generations and native `requestId` correlation so `searching`
 * stays true until the actual asynchronous `found-in-page` boundary settles
 * (`finalUpdate: true`), and stale non-blank results from superseded requests
 * cannot commit to a newer query or navigation.
 */
export function createFindInPageController(
  port: FindInPagePort,
  options: FindInPageControllerOptions = {},
): FindInPageController {
  let currentQuery = '';
  let dispatchSeq = 0;
  let activeRequestId: number | null = null;
  let searching = false;
  let ordinal = 0;
  let count = 0;
  let cancelSettleTimer: (() => void) | null = null;
  const bufferedResults = new Map<number, FindInPageResult>();
  const settleTimeoutMs = options.settleTimeoutMs ?? DEFAULT_SETTLE_TIMEOUT_MS;

  const clearSettleTimer = (): void => {
    if (cancelSettleTimer !== null) {
      cancelSettleTimer();
      cancelSettleTimer = null;
    }
  };

  const snapshot = (): FindInPageControllerState => ({
    query: currentQuery,
    activeRequestId,
    searching,
    ordinal,
    count,
  });

  const emitState = (): void => {
    options.onStateChange?.(snapshot());
  };

  const armSettleTimer = (seq: number): void => {
    clearSettleTimer();
    if (!options.scheduleTimeout || !Number.isFinite(settleTimeoutMs) || settleTimeoutMs <= 0) {
      return;
    }
    cancelSettleTimer = options.scheduleTimeout(() => {
      cancelSettleTimer = null;
      if (seq === dispatchSeq && searching) {
        searching = false;
        emitState();
      }
    }, settleTimeoutMs);
  };

  const commitResult = (result: FindInPageResult): FindInPageResultOutcome => {
    ordinal = result.matches > 0 ? result.activeMatchOrdinal : 0;
    count = result.matches;
    if (result.finalUpdate !== false) {
      searching = false;
      clearSettleTimer();
    }
    emitState();
    return {
      accepted: true,
      settled: !searching,
      ordinal,
      count,
    };
  };

  const runSearchOperation = async (
    queryForDispatch: string,
    dispatch: () => Promise<number> | number,
  ): Promise<void> => {
    const seq = ++dispatchSeq;
    activeRequestId = null;
    bufferedResults.clear();
    searching = true;
    clearSettleTimer();
    emitState();

    let requestId: number;
    try {
      requestId = await dispatch();
    } catch (error) {
      if (seq === dispatchSeq) {
        searching = false;
        activeRequestId = null;
        clearSettleTimer();
        emitState();
      }
      throw error;
    }

    if (seq !== dispatchSeq || currentQuery !== queryForDispatch) {
      return;
    }

    if (!Number.isFinite(requestId) || requestId <= 0) {
      activeRequestId = null;
      searching = false;
      clearSettleTimer();
      emitState();
      return;
    }

    activeRequestId = requestId;
    const early = bufferedResults.get(requestId);
    bufferedResults.clear();
    if (early) {
      commitResult(early);
      return;
    }

    armSettleTimer(seq);
    emitState();
  };

  return {
    async setQuery(query: string): Promise<void> {
      currentQuery = query;
      ordinal = 0;
      count = 0;

      if (!query.trim()) {
        dispatchSeq += 1;
        activeRequestId = null;
        bufferedResults.clear();
        searching = false;
        clearSettleTimer();
        emitState();
        await port.stop('clearSelection');
        return;
      }

      await runSearchOperation(query, () => port.start(query));
    },

    async next(): Promise<void> {
      if (!currentQuery.trim()) return;
      const querySnapshot = currentQuery;
      await runSearchOperation(querySnapshot, () => port.next(querySnapshot));
    },

    async previous(): Promise<void> {
      if (!currentQuery.trim()) return;
      const querySnapshot = currentQuery;
      await runSearchOperation(querySnapshot, () => port.previous(querySnapshot));
    },

    async close(): Promise<void> {
      dispatchSeq += 1;
      currentQuery = '';
      activeRequestId = null;
      bufferedResults.clear();
      searching = false;
      ordinal = 0;
      count = 0;
      clearSettleTimer();
      emitState();
      await port.stop('clearSelection');
    },

    applyResult(result: FindInPageResult): FindInPageResultOutcome {
      if (!currentQuery.trim()) {
        return { accepted: false, settled: true, ordinal: 0, count: 0 };
      }

      if (activeRequestId === null) {
        // Dispatch IPC is in-flight for the latest sequence; buffer by requestId so an
        // early Chromium event for the new requestId is matched once invoke resolves.
        if (searching && Number.isFinite(result.requestId) && result.requestId > 0) {
          bufferedResults.set(result.requestId, result);
        }
        return { accepted: false, settled: false, ordinal, count };
      }

      if (result.requestId !== activeRequestId) {
        return { accepted: false, settled: !searching, ordinal, count };
      }

      return commitResult(result);
    },

    getState(): FindInPageControllerState {
      return snapshot();
    },

    getQuery(): string {
      return currentQuery;
    },
  };
}
