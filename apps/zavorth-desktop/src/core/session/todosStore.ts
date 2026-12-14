import { atom, computed } from 'nanostores';
import { formatTodoProgress, todoListActive, type TodoItem } from './todos.js';

/**
 * Live todo state, keyed by runtime session.
 *
 * The backend is authoritative; this is a cache that feeds two surfaces — the
 * composer status stack for the active session and the sidebar's "X/Y" badge
 * for every session. A finished list lingers briefly so the last checkmark is
 * visible, then drops without waiting for another event.
 */

const FINISHED_LINGER_MS = 4_000;

export const $todosBySession = atom<Readonly<Record<string, readonly TodoItem[]>>>({});

export const $todoProgressBySession = computed($todosBySession, (map) => {
  const next: Record<string, string> = {};
  for (const [sessionId, todos] of Object.entries(map)) {
    const progress = formatTodoProgress(todos);
    if (progress) next[sessionId] = progress;
  }
  return next;
});

const revisions = new Map<string, number>();
const lingerTimers = new Map<string, ReturnType<typeof setTimeout>>();

function cancelLinger(sessionId: string): void {
  const timer = lingerTimers.get(sessionId);
  if (timer !== undefined) {
    clearTimeout(timer);
    lingerTimers.delete(sessionId);
  }
}

function dropSessionTodos(sessionId: string): void {
  cancelLinger(sessionId);
  const current = $todosBySession.get();
  if (!(sessionId in current)) return;
  const next = { ...current };
  delete next[sessionId];
  $todosBySession.set(next);
}

/**
 * Apply a full list or merged patch. A revision watermark rejects stale
 * snapshots that arrive out of order; an unknown revision is accepted without
 * moving the watermark.
 */
export function setSessionTodos(
  sessionId: string,
  todos: readonly TodoItem[],
  revision?: number | null,
): boolean {
  if (!sessionId) return false;

  if (typeof revision === 'number' && Number.isFinite(revision)) {
    const current = revisions.get(sessionId);
    if (current !== undefined && revision < current) return false;
    if (current !== revision) revisions.set(sessionId, revision);
  }

  cancelLinger(sessionId);
  $todosBySession.set({ ...$todosBySession.get(), [sessionId]: todos });

  if (!todoListActive(todos)) {
    const timer = setTimeout(() => {
      lingerTimers.delete(sessionId);
      if ($todosBySession.get()[sessionId] === todos) {
        dropSessionTodos(sessionId);
      }
    }, FINISHED_LINGER_MS);
    (timer as { unref?: () => void }).unref?.();
    lingerTimers.set(sessionId, timer);
  }

  return true;
}

/** Forget a session's list and its revision watermark (session closed/reset). */
export function clearSessionTodos(sessionId: string): void {
  revisions.delete(sessionId);
  dropSessionTodos(sessionId);
}

/**
 * Turn end: an unfinished list means the turn stopped without a final todo
 * update, so it must not stay pinned above the composer. A finished list is
 * left to its linger.
 */
export function clearActiveSessionTodos(sessionId: string): boolean {
  const todos = $todosBySession.get()[sessionId];
  if (!todos || !todoListActive(todos)) return false;
  dropSessionTodos(sessionId);
  return true;
}

export function clearAllSessionTodos(): void {
  for (const timer of lingerTimers.values()) clearTimeout(timer);
  lingerTimers.clear();
  revisions.clear();
  if (Object.keys($todosBySession.get()).length > 0) {
    $todosBySession.set({});
  }
}

const SESSION_TODOS_STORAGE_KEY = 'zavorth.todos.bySession.v1';
const STORAGE_MAX_SESSIONS = 40;

/**
 * Persist the live map so the sidebar can paint counts before the next
 * snapshot arrives. Scoped by runtime session id; only readings the backend
 * confirmed are ever written.
 */
export function hydrateTodosFromStorage(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(SESSION_TODOS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    const restored: Record<string, readonly TodoItem[]> = {};
    const entries = Object.entries(parsed as Record<string, unknown>).slice(0, STORAGE_MAX_SESSIONS);
    for (const [sessionId, value] of entries) {
      if (!Array.isArray(value)) continue;
      const todos: TodoItem[] = [];
      for (const entry of value) {
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as Record<string, unknown>;
        const id = typeof record.id === 'string' ? record.id : '';
        const content = typeof record.content === 'string' ? record.content : '';
        const status = record.status;
        if (
          !id ||
          !content ||
          (status !== 'pending' &&
            status !== 'in_progress' &&
            status !== 'completed' &&
            status !== 'cancelled')
        ) {
          continue;
        }
        todos.push({
          id,
          content,
          status,
          ...(typeof record.parent === 'string' && record.parent ? { parent: record.parent } : {}),
        });
      }
      if (todos.length > 0) restored[sessionId] = todos;
    }
    if (Object.keys(restored).length > 0) {
      $todosBySession.set({ ...restored, ...$todosBySession.get() });
    }
  } catch {
    // Storage is a cache; a locked profile only costs a repaint.
    return;
  }
}

export function persistTodosToStorage(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const map = $todosBySession.get();
    const trimmed: Record<string, readonly TodoItem[]> = {};
    const ids = Object.keys(map).slice(-STORAGE_MAX_SESSIONS);
    for (const id of ids) {
      const todos = map[id];
      if (todos && todos.length > 0) trimmed[id] = todos;
    }
    localStorage.setItem(SESSION_TODOS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota or privacy-mode failures.
    return;
  }
}

// Keep the cache warm across reloads and writes; no timer, no polling.
$todosBySession.listen(() => {
  persistTodosToStorage();
});
