/**
 * Per-session reading position, persisted across window reloads.
 *
 * A transcript position is stored as distance-from-bottom, never as an
 * absolute `scrollTop`: history backfill prepends older turns and streaming
 * grows the tail, so bottom-anchored math keeps a restored view steady while
 * top-anchored math would drift by the height of every inserted row.
 *
 * Scope is declared in the storage key (mode + profile): reading positions are
 * presentation state for one connection/profile, not global app state. The map
 * is bounded with insertion-order LRU so a long-lived install cannot grow it
 * without limit.
 */

export interface ThreadScrollMetrics {
  readonly clientHeight: number;
  readonly scrollHeight: number;
  readonly scrollTop: number;
}

export type ThreadScrollState =
  | { readonly kind: 'bottom' }
  | { readonly kind: 'offset'; readonly fromBottom: number };

export const THREAD_SCROLL_BOTTOM: ThreadScrollState = { kind: 'bottom' };

/** Within this many pixels of the bottom edge counts as parked at the bottom. */
export const THREAD_SCROLL_STICKY_THRESHOLD_PX = 8;

/** Largest number of sessions whose reading position is remembered. */
export const THREAD_SCROLL_MEMORY_LIMIT = 120;

export const THREAD_SCROLL_STORAGE_KEY_BASE = 'zavorth.chat.thread_scroll.v1';

export interface ThreadScrollScope {
  readonly mode: string;
  readonly profileName?: string | null;
}

function normalizedProfile(profileName?: string | null): string {
  const trimmed = profileName?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'default';
}

/** Declares the scope in the key itself so two profiles never read each other's positions. */
export function threadScrollStorageKey(scope: ThreadScrollScope): string {
  return `${THREAD_SCROLL_STORAGE_KEY_BASE}.${encodeURIComponent(scope.mode)}.${encodeURIComponent(
    normalizedProfile(scope.profileName),
  )}`;
}

export function threadScrollDistanceFromBottom(metrics: ThreadScrollMetrics): number {
  return Math.max(0, metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight);
}

/** Classify live metrics as sticky-bottom or an exact reading offset. */
export function threadScrollStateFromMetrics(
  metrics: ThreadScrollMetrics,
  threshold = THREAD_SCROLL_STICKY_THRESHOLD_PX,
): ThreadScrollState {
  const fromBottom = threadScrollDistanceFromBottom(metrics);
  return fromBottom <= threshold ? THREAD_SCROLL_BOTTOM : { kind: 'offset', fromBottom };
}

/** The `scrollTop` that re-applies `state` at the current content height. */
export function threadScrollTargetTop(
  state: ThreadScrollState,
  metrics: Pick<ThreadScrollMetrics, 'clientHeight' | 'scrollHeight'>,
): number {
  const max = Math.max(0, metrics.scrollHeight - metrics.clientHeight);
  return state.kind === 'bottom' ? max : Math.max(0, max - state.fromBottom);
}

function storage(): Storage | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return window.localStorage;
}

function isThreadScrollState(value: unknown): value is ThreadScrollState {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (record.kind === 'bottom') return true;
  return (
    record.kind === 'offset' &&
    typeof record.fromBottom === 'number' &&
    Number.isFinite(record.fromBottom) &&
    record.fromBottom >= 0
  );
}

/** Reads and validates the whole map; a corrupt payload degrades to empty. */
export function loadThreadScrollPositions(
  storageKey: string,
): Readonly<Record<string, ThreadScrollState>> {
  const store = storage();
  if (!store) return {};
  const raw = store.getItem(storageKey);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const entries = Object.entries(parsed as Record<string, unknown>).filter(
      (entry): entry is [string, ThreadScrollState] => isThreadScrollState(entry[1]),
    );
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}

function persistPositions(
  storageKey: string,
  positions: Record<string, ThreadScrollState>,
): void {
  const keys = Object.keys(positions);
  while (keys.length > THREAD_SCROLL_MEMORY_LIMIT) {
    const oldest = keys.shift();
    if (oldest) delete positions[oldest];
  }
  const store = storage();
  if (!store) return;
  if (keys.length === 0) {
    store.removeItem(storageKey);
    return;
  }
  store.setItem(storageKey, JSON.stringify(positions));
}

export function getThreadScrollPosition(
  sessionId: string,
  storageKey: string,
): ThreadScrollState | undefined {
  if (!sessionId) return undefined;
  return loadThreadScrollPositions(storageKey)[sessionId];
}

export function saveThreadScrollPosition(
  sessionId: string,
  state: ThreadScrollState,
  storageKey: string,
): void {
  if (!sessionId) return;
  const positions = { ...loadThreadScrollPositions(storageKey) };
  // Delete then re-add so insertion order tracks recency (LRU anchor).
  delete positions[sessionId];
  positions[sessionId] = state;
  persistPositions(storageKey, positions);
}

export function clearThreadScrollPosition(sessionId: string, storageKey: string): void {
  if (!sessionId) return;
  const positions = { ...loadThreadScrollPositions(storageKey) };
  if (positions[sessionId] === undefined) return;
  delete positions[sessionId];
  persistPositions(storageKey, positions);
}
