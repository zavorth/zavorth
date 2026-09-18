/**
 * Per-session composer drafts with a localStorage-like interface.
 * Pure and unit-testable: pass a Storage shim or null (no-op).
 */

export const DRAFT_STORAGE_KEY = 'zvd:composer-drafts';

export function shouldClearComposerAfterSend(rawText: string, currentInput: string): boolean {
  return rawText === currentInput;
}

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'getItem' | 'setItem'>;
type StorageMutator = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function safeParseDrafts(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeDrafts(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null,
  drafts: Record<string, string>,
): void {
  if (!storage) return;
  const keys = Object.keys(drafts);
  if (keys.length === 0) {
    if ('removeItem' in storage && typeof storage.removeItem === 'function') {
      storage.removeItem(DRAFT_STORAGE_KEY);
    } else {
      storage.setItem(DRAFT_STORAGE_KEY, '{}');
    }
    return;
  }
  storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(drafts));
}

export function loadDrafts(storage: StorageReader | null): Record<string, string> {
  if (!storage) return {};
  try {
    return safeParseDrafts(storage.getItem(DRAFT_STORAGE_KEY));
  } catch {
    return {};
  }
}

export interface DraftOptions {
  paneId?: string;
  isIncognito?: boolean;
  focused?: boolean;
}

const ephemeralIncognitoDrafts = new Map<string, string>();
const ephemeralFocusStates = new Map<string, boolean>();

export function composeDraftKey(sessionId: string, paneId?: string): string {
  const s = String(sessionId ?? '').trim();
  const p = paneId ? String(paneId).trim() : '';
  if (p && s) return `${p}:${s}`;
  return s || p;
}

/**
 * Save a draft for a session with optional pane ownership and incognito isolation.
 * Empty/whitespace text deletes the draft.
 */
export function saveDraft(
  storage: StorageWriter | null,
  sessionId: string,
  text: string,
  options?: DraftOptions,
): void {
  const key = composeDraftKey(sessionId, options?.paneId);
  if (!key) return;

  const trimmed = String(text ?? '');

  if (options?.isIncognito) {
    if (!trimmed.trim()) {
      ephemeralIncognitoDrafts.delete(key);
      ephemeralFocusStates.delete(key);
    } else {
      ephemeralIncognitoDrafts.set(key, trimmed);
      if (options.focused !== undefined) {
        ephemeralFocusStates.set(key, options.focused);
      }
    }
    // Strict invariant: Ensure persistent storage does not retain any trace of incognito draft
    if (storage) {
      const drafts = loadDrafts(storage);
      if (key in drafts) {
        delete drafts[key];
        writeDrafts(storage as StorageMutator, drafts);
      }
    }
    return;
  }

  if (!storage) return;

  const drafts = loadDrafts(storage);
  if (!trimmed.trim()) {
    if (!(key in drafts)) return;
    delete drafts[key];
    writeDrafts(storage as StorageMutator, drafts);
    return;
  }

  drafts[key] = trimmed;
  writeDrafts(storage as StorageMutator, drafts);

  if (options?.focused !== undefined) {
    ephemeralFocusStates.set(key, options.focused);
  }
}

export function getDraft(
  storage: StorageReader | null,
  sessionId: string,
  options?: DraftOptions,
): string {
  const key = composeDraftKey(sessionId, options?.paneId);
  if (!key) return '';

  if (options?.isIncognito) {
    return ephemeralIncognitoDrafts.get(key) ?? '';
  }

  const fromEphemeral = ephemeralIncognitoDrafts.get(key);
  if (fromEphemeral !== undefined) {
    return fromEphemeral;
  }

  const drafts = loadDrafts(storage);
  return drafts[key] ?? '';
}

export function clearDraft(
  storage: StorageWriter | null,
  sessionId: string,
  options?: DraftOptions,
): void {
  const key = composeDraftKey(sessionId, options?.paneId);
  if (!key) return;

  ephemeralIncognitoDrafts.delete(key);
  ephemeralFocusStates.delete(key);

  if (!storage) return;
  const drafts = loadDrafts(storage);
  if (!(key in drafts)) return;
  delete drafts[key];
  writeDrafts(storage as StorageMutator, drafts);
}

/**
 * Discard all in-memory traces of an incognito session upon close/discard.
 */
export function discardIncognitoSession(sessionId: string): void {
  const sid = String(sessionId ?? '').trim();
  if (!sid) return;

  for (const key of Array.from(ephemeralIncognitoDrafts.keys())) {
    if (key === sid || key.endsWith(`:${sid}`)) {
      ephemeralIncognitoDrafts.delete(key);
      ephemeralFocusStates.delete(key);
    }
  }
}

/**
 * Validates that storage contains zero traces or keys for an incognito session.
 */
export function isStorageCleanOfIncognito(storage: StorageReader | null, sessionId: string): boolean {
  if (!storage) return true;
  const sid = String(sessionId ?? '').trim();
  const raw = storage.getItem(DRAFT_STORAGE_KEY);
  if (!raw) return true;
  return !raw.includes(sid);
}

export function saveDraftFocus(
  sessionId: string,
  focused: boolean,
  options?: DraftOptions,
): void {
  const key = composeDraftKey(sessionId, options?.paneId);
  if (!key) return;
  ephemeralFocusStates.set(key, focused);
}

export function getDraftFocus(
  sessionId: string,
  options?: DraftOptions,
): boolean {
  const key = composeDraftKey(sessionId, options?.paneId);
  if (!key) return false;
  return Boolean(ephemeralFocusStates.get(key));
}
