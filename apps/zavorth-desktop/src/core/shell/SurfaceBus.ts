import { atom, computed } from 'nanostores';

/**
 * The surfaces the desktop shell can show.
 *
 * One window shows one surface at a time. The registry lives with the shell
 * because the shell owns it: the feature buses say what they are, the shell
 * decides which one is on screen.
 */
export type BuiltInDesktopSurface =
  | 'workspace'
  | 'marketplace'
  | 'bots'
  | 'scheduled'
  | 'rooms'
  | 'conversations'
  | 'settings'
  | 'onboarding'
  | 'codex'
  | 'usage'
  | 'profile'
  | 'capabilities'
  | 'artifacts'
  | 'kanban';

export type DesktopSurface = BuiltInDesktopSurface | (string & {});

export interface NavigationEntry {
  readonly surface: DesktopSurface;
  readonly sessionId: string;
}

export interface SessionNavigationHandlers {
  readonly getSessionId: () => string;
  readonly setSessionId: (sessionId: string) => void;
}

const MAX_HISTORY_ENTRIES = 50;

/** The surface on screen. */
export const activeSurfaceStore = atom<DesktopSurface>('workspace');
export const previousSurfaceStore = atom<DesktopSurface>('workspace');

export const navigationHistoryStore = atom<readonly NavigationEntry[]>([
  { surface: 'workspace', sessionId: '' },
]);
export const navigationIndexStore = atom<number>(0);

export const canGoBackStore = computed([navigationIndexStore], (index) => index > 0);
export const canGoForwardStore = computed(
  [navigationHistoryStore, navigationIndexStore],
  (history, index) => index < history.length - 1,
);

let sessionHandlers: SessionNavigationHandlers | null = null;
let isTraversingHistory = false;
let pendingSurfacePush = false;

/**
 * Registers callbacks to read and restore the active session without creating
 * a circular dependency with SessionBus.
 */
export function registerSessionNavigationHandlers(
  handlers: SessionNavigationHandlers,
): () => void {
  sessionHandlers = handlers;
  return () => {
    if (sessionHandlers === handlers) {
      sessionHandlers = null;
    }
  };
}

function pushOrUpdateHistory(entry: NavigationEntry, replaceCurrent = false): void {
  if (isTraversingHistory) return;
  if (entry.surface === 'settings') return;

  const history = navigationHistoryStore.get();
  const index = navigationIndexStore.get();
  const current = history[index];

  if (current && current.surface === entry.surface && current.sessionId === entry.sessionId) {
    return;
  }

  if (replaceCurrent && current) {
    const updated = [...history.slice(0, index), entry];
    navigationHistoryStore.set(updated);
    navigationIndexStore.set(updated.length - 1);
    return;
  }

  if (
    history.length === 1 &&
    index === 0 &&
    current?.surface === 'workspace' &&
    current.sessionId === '' &&
    entry.surface === 'workspace' &&
    entry.sessionId !== ''
  ) {
    navigationHistoryStore.set([entry]);
    navigationIndexStore.set(0);
    return;
  }

  const truncated = history.slice(0, index + 1);
  const appended = [...truncated, entry];
  const bounded =
    appended.length > MAX_HISTORY_ENTRIES
      ? appended.slice(appended.length - MAX_HISTORY_ENTRIES)
      : appended;

  navigationHistoryStore.set(bounded);
  navigationIndexStore.set(bounded.length - 1);
}

function applyNavigationEntry(entry: NavigationEntry): void {
  isTraversingHistory = true;
  pendingSurfacePush = false;
  try {
    activeSurfaceStore.set(entry.surface);
    if (entry.surface === 'workspace' || entry.sessionId) {
      const currentSessionId = sessionHandlers?.getSessionId();
      if (currentSessionId !== entry.sessionId) {
        sessionHandlers?.setSessionId(entry.sessionId);
      }
    }
  } finally {
    isTraversingHistory = false;
  }
}

/**
 * Records a session transition on the current non-modal surface.
 */
export function recordSessionNavigation(sessionId: string): void {
  if (isTraversingHistory) return;
  const currentSurface = activeSurfaceStore.get();
  if (currentSurface === 'settings') return;

  const replaceCurrent = pendingSurfacePush && currentSurface === 'workspace';
  pendingSurfacePush = false;
  pushOrUpdateHistory({ surface: currentSurface, sessionId }, replaceCurrent);
}

/**
 * Shows a surface and records navigation history for non-modal surfaces.
 *
 * @param surface - The surface to show.
 * @param sessionId - Optional target session ID associated with the transition.
 */
export function openSurface(surface: DesktopSurface, sessionId?: string): void {
  const currentSurface = activeSurfaceStore.get();
  if (surface === 'settings' || surface === 'onboarding') {
    if (currentSurface !== surface) {
      previousSurfaceStore.set(currentSurface);
    }
    activeSurfaceStore.set(surface);
    return;
  }

  const resolvedSessionId = sessionId ?? sessionHandlers?.getSessionId() ?? '';
  activeSurfaceStore.set(surface);

  if (isTraversingHistory) return;

  const history = navigationHistoryStore.get();
  const currentEntry = history[navigationIndexStore.get()];
  const changed =
    !currentEntry ||
    currentEntry.surface !== surface ||
    currentEntry.sessionId !== resolvedSessionId;

  if (changed) {
    pushOrUpdateHistory({ surface, sessionId: resolvedSessionId });
    pendingSurfacePush = true;
    queueMicrotask(() => {
      pendingSurfacePush = false;
    });
  }
}

/**
 * Navigates back to the previous `{ surface, sessionId }` history entry.
 */
export function goBack(): NavigationEntry | null {
  const index = navigationIndexStore.get();
  if (index <= 0) return null;

  const nextIndex = index - 1;
  const target = navigationHistoryStore.get()[nextIndex];
  if (!target) return null;

  navigationIndexStore.set(nextIndex);
  applyNavigationEntry(target);
  return target;
}

/**
 * Navigates forward to the next `{ surface, sessionId }` history entry.
 */
export function goForward(): NavigationEntry | null {
  const history = navigationHistoryStore.get();
  const index = navigationIndexStore.get();
  if (index >= history.length - 1) return null;

  const nextIndex = index + 1;
  const target = history[nextIndex];
  if (!target) return null;

  navigationIndexStore.set(nextIndex);
  applyNavigationEntry(target);
  return target;
}

/**
 * Goes back to the previous surface or workspace.
 */
export function closeSurface(): void {
  const current = activeSurfaceStore.get();
  if (current === 'settings' || current === 'onboarding') {
    const prev = previousSurfaceStore.get();
    activeSurfaceStore.set(prev === 'settings' || prev === 'onboarding' ? 'workspace' : prev);
    return;
  }

  const previousEntry = goBack();
  if (!previousEntry) {
    openSurface('workspace');
  }
}

/**
 * Opens onboarding when requested via query parameters (`?surface=onboarding` or `?onboarding=1`).
 */
export function openOnboardingFromLink(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  const surfaceParam = params.get('surface')?.trim().toLowerCase();
  const onboardingParam = params.get('onboarding')?.trim().toLowerCase();
  if (surfaceParam === 'onboarding' || onboardingParam === '1') {
    openSurface('onboarding');
    return true;
  }
  return false;
}

/**
 * Resets navigation history stores for deterministic unit tests.
 */
export function resetNavigationHistoryForTests(): void {
  isTraversingHistory = false;
  pendingSurfacePush = false;
  activeSurfaceStore.set('workspace');
  previousSurfaceStore.set('workspace');
  navigationHistoryStore.set([{ surface: 'workspace', sessionId: '' }]);
  navigationIndexStore.set(0);
}
