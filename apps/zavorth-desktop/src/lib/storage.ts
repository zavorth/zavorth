import { rendererLogger } from '../core/logging/rendererLogger.js';
export interface PersistenceEvent {
  readonly key: string;
  readonly op: 'read' | 'remove' | 'write';
  readonly value: null | string;
}

type PersistenceListener = (event: PersistenceEvent) => void;

const persistenceListeners = new Set<PersistenceListener>();

/** Observe every persisted get/set (e.g. pipe into telemetry/sync). */
export function onPersistenceEvent(listener: PersistenceListener): () => void {
  persistenceListeners.add(listener);
  return () => {
    persistenceListeners.delete(listener);
  };
}

function emitPersistence(event: PersistenceEvent): void {
  for (const listener of persistenceListeners) {
    listener(event);
  }
}

/** Raw read. Returns null when absent or storage is unavailable. */
export function readKey(key: string): null | string {
  let value: null | string = null;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      value = window.localStorage.getItem(key);
    }
  } catch (error) { rendererLogger.debug('Restricted contexts (private mode, disabled storage) read as absent.', error); }

  emitPersistence({ key, op: 'read', value });
  return value;
}

/** Raw write. A null value removes the key. Best-effort. */
export function writeKey(key: string, value: null | string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (value === null) {
        window.localStorage.removeItem(key);
      } else {
        window.localStorage.setItem(key, value);
      }
    }
  } catch (error) { rendererLogger.debug('Storage is best-effort; never let a quota/permission error break the UI.', error); }

  emitPersistence({ key, op: value === null ? 'remove' : 'write', value });
}

/** Parsed JSON read. Returns null on absence, unavailable storage, or malformed JSON. */
export function readJson<T>(key: string): T | null {
  const raw = readKey(key);
  if (raw === null) {
    return null;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** JSON write; a null value removes the key. Best-effort. */
export function writeJson(key: string, value: unknown): void {
  writeKey(key, value === null ? null : JSON.stringify(value));
}

export function storedBoolean(key: string, fallback: boolean): boolean {
  const value = readKey(key);
  return value === null ? fallback : value === 'true';
}

export function persistBoolean(key: string, value: boolean): void {
  writeKey(key, String(value));
}

export function storedString(key: string): null | string {
  return readKey(key);
}

export function persistString(key: string, value: null | string): void {
  writeKey(key, value);
}

export function storedStringArray(key: string): string[] {
  const value = readKey(key);
  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

export function persistStringArray(key: string, value: string[]): void {
  writeKey(key, value.length === 0 ? null : JSON.stringify(value));
}

export function storedStringRecord(key: string): Record<string, string> {
  const value = readKey(key);
  if (!value) {
    return {};
  }

  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    );
  } catch {
    return {};
  }
}

export function persistStringRecord(key: string, value: Record<string, string>): void {
  writeKey(key, JSON.stringify(value));
}

export function arraysEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

export function insertUniqueId(ids: readonly string[], id: string, index: number): string[] {
  const next = ids.filter((item) => item !== id);
  const boundedIndex = Math.min(Math.max(index, 0), next.length);
  next.splice(boundedIndex, 0, id);
  return next;
}
