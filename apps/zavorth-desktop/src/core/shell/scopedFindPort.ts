import type { FindInPagePort, FindInPageResult } from '@zavorth/core';
import {
  captureFindScope,
  currentFindScope,
  performScopedFind,
  releaseFindScope,
} from './scopedFind.js';

export interface ScopedFindPortOptions {
  /** Receives one synchronous result per start/next/previous call. */
  readonly onResult: (result: FindInPageResult) => void;
}

/**
 * `FindInPagePort` backed by the renderer-side scoped finder instead of
 * Electron's document-wide `findInPage`. Results are emitted synchronously with
 * a positive request id; the controller buffers them until its dispatch
 * resolves, which is exactly the native early-result path.
 */
export function createScopedFindPort(options: ScopedFindPortOptions): FindInPagePort {
  let requestId = 0;
  let root: Element | null = null;

  const run = (query: string, findNext: boolean, forward: boolean): number => {
    if (!root || !root.isConnected) {
      root = currentFindScope() ?? captureFindScope();
    }
    const outcome = root
      ? performScopedFind(root, query, { findNext, forward })
      : { count: 0, activeOrdinal: 0 };
    requestId += 1;
    options.onResult({
      requestId,
      activeMatchOrdinal: outcome.activeOrdinal,
      matches: outcome.count,
      finalUpdate: true,
    });
    return requestId;
  };

  return {
    start(query: string): number {
      root = captureFindScope();
      return run(query, false, true);
    },
    next(query: string): number {
      return run(query, true, true);
    },
    previous(query: string): number {
      return run(query, true, false);
    },
    stop(): void {
      root = null;
      releaseFindScope();
    },
  };
}
