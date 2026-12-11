import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

const STORAGE_KEY = 'zavorth.composer.sessionDrafts.v1';
const MAX_STORED_SESSIONS = 120;

export type SessionDraftMap = Readonly<Record<string, string>>;

function loadInitialDrafts(): SessionDraftMap {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) {
      return {};
    }
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (key.trim() && typeof value === 'string' && value.trim().length > 0) {
        clean[key] = value;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function persistDrafts(map: SessionDraftMap): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) {
      return;
    }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (error) { rendererLogger.debug('Ignore storage quota errors; in-memory map remains authoritative.', error); }
}

export const $sessionDrafts = atom<SessionDraftMap>(loadInitialDrafts());

export function getSessionDraft(sessionId: string): string {
  if (!sessionId) return '';
  return $sessionDrafts.get()[sessionId] ?? '';
}

export function hasSessionDraft(drafts: SessionDraftMap, sessionId: string): boolean {
  if (!sessionId) return false;
  const value = drafts[sessionId];
  return typeof value === 'string' && value.trim().length > 0;
}

export function setSessionDraft(sessionId: string, value: string): void {
  if (!sessionId) return;
  const current = $sessionDrafts.get();
  const hasContent = value.trim().length > 0;
  if (!hasContent) {
    if (!(sessionId in current)) return;
    const next: Record<string, string> = { ...current };
    delete next[sessionId];
    $sessionDrafts.set(next);
    persistDrafts(next);
    return;
  }
  if (current[sessionId] === value) return;
  const next: Record<string, string> = { ...current, [sessionId]: value };
  const keys = Object.keys(next);
  if (keys.length > MAX_STORED_SESSIONS) {
    for (const oldest of keys.slice(0, keys.length - MAX_STORED_SESSIONS)) {
      delete next[oldest];
    }
  }
  $sessionDrafts.set(next);
  persistDrafts(next);
}

export function clearSessionDraft(sessionId: string): void {
  setSessionDraft(sessionId, '');
}

export function resetSessionDraftStoreForTests(): void {
  $sessionDrafts.set({});
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch (error) { rendererLogger.debug('ignore', error); }
}
