import { atom } from 'nanostores';

/**
 * Where each session sits while the user walks its sent-prompt history.
 *
 * The cursor and the draft snapshot belong to the SESSION, not to the composer
 * component: a remount, a panel switch or a split pane must find the same place
 * in history, and one session's unsubmitted draft must never be restored into
 * another session's composer. `cursor === -1` means "at the live draft".
 */
export interface PromptBrowseState {
  readonly cursor: number;
  readonly draftSnapshot: string;
}

export type PromptBrowseStateMap = Readonly<Record<string, PromptBrowseState>>;

const AT_PRESENT: PromptBrowseState = { cursor: -1, draftSnapshot: '' };

export const promptHistoryBySessionStore = atom<PromptBrowseStateMap>({});

function isValidSessionId(sessionId: string | null | undefined): sessionId is string {
  return typeof sessionId === 'string' && sessionId.trim().length > 0;
}

function writeState(sessionId: string, state: PromptBrowseState): void {
  promptHistoryBySessionStore.set({
    ...promptHistoryBySessionStore.get(),
    [sessionId]: state,
  });
}

/**
 * Sent user prompts, newest first, which is the order ArrowUp walks. Reads the
 * live session messages each press, so the ring is never a stale mirror.
 */
export function deriveUserPromptHistory<T extends { readonly role: string }>(
  messages: readonly T[],
  readText: (message: T) => string,
): readonly string[] {
  const entries: string[] = [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || message.role !== 'user') continue;
    const content = readText(message).trim();
    if (content.length > 0) entries.push(content);
  }
  return entries;
}

/**
 * Steps one entry older. The first step snapshots the draft the user was
 * typing so stepping back to the present can restore it verbatim. Returns null
 * when there is no older entry (or no session/history to browse).
 */
export function stepPromptHistoryBack(
  sessionId: string | null | undefined,
  draftBuffer: string,
  entries: readonly string[],
): string | null {
  if (!isValidSessionId(sessionId) || entries.length === 0) return null;

  const state = promptHistoryBySessionStore.get()[sessionId] ?? AT_PRESENT;
  if (state.cursor !== -1 && state.cursor >= entries.length - 1) {
    // Already at the oldest entry the current ring can offer.
    return null;
  }

  const cursor = state.cursor === -1 ? 0 : state.cursor + 1;
  const draftSnapshot = state.cursor === -1 ? draftBuffer : state.draftSnapshot;
  writeState(sessionId, { cursor, draftSnapshot });
  return entries[cursor] ?? null;
}

export interface PromptHistoryForwardStep {
  readonly text: string;
  /** True when the step left history and restored the pre-browse draft. */
  readonly returnedToPresent: boolean;
}

/**
 * Steps one entry newer, and past the newest entry restores the pre-browse
 * draft. A cursor left past the end of a shrunken ring (messages reloaded or
 * deleted mid-browse) clamps instead of reading out of bounds.
 */
export function stepPromptHistoryForward(
  sessionId: string | null | undefined,
  entries: readonly string[],
): PromptHistoryForwardStep | null {
  if (!isValidSessionId(sessionId)) return null;

  const state = promptHistoryBySessionStore.get()[sessionId];
  if (!state || state.cursor === -1) return null;

  const cursor = Math.min(state.cursor, entries.length - 1);
  if (cursor > 0) {
    writeState(sessionId, { cursor: cursor - 1, draftSnapshot: state.draftSnapshot });
    const text = entries[cursor - 1];
    return text === undefined ? null : { text, returnedToPresent: false };
  }

  writeState(sessionId, AT_PRESENT);
  return { text: state.draftSnapshot, returnedToPresent: true };
}

/** Returns a session to its live draft; a no-op when it never browsed. */
export function resetPromptHistory(sessionId: string | null | undefined): void {
  if (!isValidSessionId(sessionId)) return;
  if (!promptHistoryBySessionStore.get()[sessionId]) return;
  writeState(sessionId, AT_PRESENT);
}

export function isBrowsingPromptHistory(sessionId: string | null | undefined): boolean {
  if (!isValidSessionId(sessionId)) return false;
  const state = promptHistoryBySessionStore.get()[sessionId];
  return state !== undefined && state.cursor >= 0;
}

export function resetPromptHistoryStoreForTests(): void {
  promptHistoryBySessionStore.set({});
}
