/**
 * Truth is the shape every externally-sourced value takes in the UI.
 *
 * It makes provenance part of the type: a value is either live, a cache with
 * an age, or an explicit non-value (`needs-setup`, `unavailable`, `error`).
 * There is deliberately no `loading` member — async orchestration owns that
 * state, and a component must never render stale data as if it were live.
 *
 * The contract is intentionally small so it can cross package boundaries
 * without pulling in a framework or a transport.
 */

export type Truth<T> =
  | { readonly state: 'live'; readonly value: T; readonly fetchedAt: string }
  | {
      readonly state: 'cached';
      readonly value: T;
      readonly fetchedAt: string;
      readonly stale: boolean;
    }
  | { readonly state: 'needs-setup'; readonly reason: string; readonly action: string }
  | { readonly state: 'unavailable'; readonly reason: string; readonly retry?: () => void }
  | { readonly state: 'error'; readonly message: string; readonly retry?: () => void };

export type TruthState = Truth<unknown>['state'];

export function truthLive<T>(value: T, fetchedAt: string = new Date().toISOString()): Truth<T> {
  return { state: 'live', value, fetchedAt };
}

export function truthCached<T>(
  value: T,
  fetchedAt: string,
  stale = false,
): Truth<T> {
  return { state: 'cached', value, fetchedAt, stale };
}

export function truthNeedsSetup<T = never>(reason: string, action: string): Truth<T> {
  return { state: 'needs-setup', reason, action };
}

export function truthUnavailable<T = never>(reason: string, retry?: () => void): Truth<T> {
  return { state: 'unavailable', reason, ...(retry ? { retry } : {}) };
}

export function truthError<T = never>(message: string, retry?: () => void): Truth<T> {
  return { state: 'error', message, ...(retry ? { retry } : {}) };
}

/** True only for states that carry a real value. */
export function truthHasValue<T>(truth: Truth<T>): truth is Extract<Truth<T>, { state: 'live' | 'cached' }> {
  return truth.state === 'live' || truth.state === 'cached';
}

/** Extracts the value, or `undefined` for an explicit non-value state. */
export function truthValueOrUndefined<T>(truth: Truth<T>): T | undefined {
  return truthHasValue(truth) ? truth.value : undefined;
}
