import { atom } from 'nanostores';
import { serverRequestsStore } from '../gateway/serverRequestsStore.js';
import { approvalsStore } from '../gateway/GatewayStores.js';
import { $sessionSlices } from './sessionSliceStore.js';
import { streamingSessionIdsStore } from './SessionBus.js';
import { rendererLogger } from '../logging/rendererLogger.js';

export type SessionTriageStatus = 'needs-attention' | 'failed' | 'working' | 'unread' | 'ready';

export type SessionTriageFilter = 'all' | 'needs-attention' | 'working' | 'unread';

export interface SessionWatermarkEntry {
  readonly lastViewedAt: number;
  readonly unreadFinishedAt?: number;
}

export interface TriagePillCounts {
  readonly all: number;
  readonly needsAttention: number;
  readonly working: number;
  readonly unread: number;
}

const STORAGE_KEY_UNREAD = 'zavorth.session.unread_session_ids';
const STORAGE_KEY_WATERMARKS = 'zavorth.session.watermarks';

function readStoredUnreadIds(): readonly string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_UNREAD);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed;
    }
  } catch (error) { rendererLogger.debug('Fall back to empty list on storage parse error', error); }
  return [];
}

function persistUnreadIds(ids: readonly string[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY_UNREAD, JSON.stringify(ids));
  } catch (error) { rendererLogger.debug('Restricted storage environment', error); }
}

function readStoredWatermarks(): Readonly<Record<string, SessionWatermarkEntry>> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_WATERMARKS);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Readonly<Record<string, SessionWatermarkEntry>>;
    }
  } catch (error) { rendererLogger.debug('Fall back to empty map on storage parse error', error); }
  return {};
}

function persistWatermarks(watermarks: Readonly<Record<string, SessionWatermarkEntry>>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY_WATERMARKS, JSON.stringify(watermarks));
  } catch (error) { rendererLogger.debug('Restricted storage environment', error); }
}

export const unreadSessionIdsStore = atom<readonly string[]>(readStoredUnreadIds());
export const failedSessionIdsStore = atom<readonly string[]>([]);
export const sessionWatermarksStore = atom<Readonly<Record<string, SessionWatermarkEntry>>>(readStoredWatermarks());
export const triageFilterStore = atom<SessionTriageFilter>('all');

export function isSessionFailed(sessionId: string): boolean {
  return failedSessionIdsStore.get().includes(sessionId);
}

export function markSessionFailed(sessionId: string): void {
  if (!sessionId) return;
  const current = failedSessionIdsStore.get();
  if (!current.includes(sessionId)) {
    failedSessionIdsStore.set([...current, sessionId]);
  }
}

export function clearSessionFailed(sessionId: string): void {
  if (!sessionId) return;
  const current = failedSessionIdsStore.get();
  if (current.includes(sessionId)) {
    failedSessionIdsStore.set(current.filter((id) => id !== sessionId));
  }
}

export function setTriageFilter(filter: SessionTriageFilter): void {
  triageFilterStore.set(filter);
}

export function isSessionUnread(sessionId: string): boolean {
  return unreadSessionIdsStore.get().includes(sessionId);
}

export function markSessionUnreadFinished(sessionId: string, timestamp = Date.now()): void {
  if (!sessionId) return;
  const currentUnread = unreadSessionIdsStore.get();
  if (!currentUnread.includes(sessionId)) {
    const updatedUnread = [...currentUnread, sessionId];
    unreadSessionIdsStore.set(updatedUnread);
    persistUnreadIds(updatedUnread);
  }

  const currentWatermarks = sessionWatermarksStore.get();
  const existingEntry = currentWatermarks[sessionId];
  const updatedEntry: SessionWatermarkEntry = {
    lastViewedAt: existingEntry?.lastViewedAt ?? 0,
    unreadFinishedAt: timestamp,
  };
  const updatedWatermarks: Readonly<Record<string, SessionWatermarkEntry>> = {
    ...currentWatermarks,
    [sessionId]: updatedEntry,
  };
  sessionWatermarksStore.set(updatedWatermarks);
  persistWatermarks(updatedWatermarks);
}

export function ackSessionViewed(sessionId: string, timestamp = Date.now()): void {
  if (!sessionId) return;
  clearSessionFailed(sessionId);
  const currentUnread = unreadSessionIdsStore.get();
  if (currentUnread.includes(sessionId)) {
    const filteredUnread = currentUnread.filter((id) => id !== sessionId);
    unreadSessionIdsStore.set(filteredUnread);
    persistUnreadIds(filteredUnread);
  }

  const currentWatermarks = sessionWatermarksStore.get();
  const existingEntry = currentWatermarks[sessionId];
  const updatedEntry: SessionWatermarkEntry = {
    lastViewedAt: timestamp,
    unreadFinishedAt: existingEntry?.unreadFinishedAt,
  };
  const updatedWatermarks: Readonly<Record<string, SessionWatermarkEntry>> = {
    ...currentWatermarks,
    [sessionId]: updatedEntry,
  };
  sessionWatermarksStore.set(updatedWatermarks);
  persistWatermarks(updatedWatermarks);
}

export function markSessionAsUnread(sessionId: string): void {
  markSessionUnreadFinished(sessionId, Date.now());
}

export function markSessionAsRead(sessionId: string): void {
  ackSessionViewed(sessionId, Date.now());
}

function hasSessionPendingAttention(sessionId: string): boolean {
  const pendingRequests = serverRequestsStore.get();
  const matchingRequest = pendingRequests.some((req) => req.sessionId === sessionId);
  if (matchingRequest) return true;

  const approvals = approvalsStore.get();
  return approvals.some((appr) => {
    const record = appr as Record<string, unknown>;
    return record.sessionId === sessionId || record.targetSessionId === sessionId;
  });
}

function isSessionWorking(sessionId: string): boolean {
  if (streamingSessionIdsStore.get().includes(sessionId)) return true;
  const slice = $sessionSlices.get()[sessionId];
  return Boolean(slice?.busy || slice?.awaitingResponse);
}

/**
 * Computes triage priority: needs-attention > failed > working > unread > ready.
 */
export function computeSessionTriageStatus(sessionId: string): SessionTriageStatus {
  if (!sessionId) return 'ready';

  if (hasSessionPendingAttention(sessionId)) {
    return 'needs-attention';
  }

  if (isSessionFailed(sessionId)) {
    return 'failed';
  }

  if (isSessionWorking(sessionId)) {
    return 'working';
  }

  if (isSessionUnread(sessionId)) {
    return 'unread';
  }

  return 'ready';
}

export function filterSessionsByTriage<T extends { readonly id: string }>(
  sessions: readonly T[],
  filter: SessionTriageFilter,
): readonly T[] {
  if (filter === 'all') return sessions;
  return sessions.filter((session) => {
    const status = computeSessionTriageStatus(session.id);
    if (filter === 'needs-attention') {
      return status === 'needs-attention' || status === 'failed';
    }
    return status === filter;
  });
}

export function getTriagePillCounts(sessionIds: readonly string[]): TriagePillCounts {
  let needsAttention = 0;
  let working = 0;
  let unread = 0;

  for (const id of sessionIds) {
    const status = computeSessionTriageStatus(id);
    if (status === 'needs-attention' || status === 'failed') needsAttention += 1;
    else if (status === 'working') working += 1;
    else if (status === 'unread') unread += 1;
  }

  return {
    all: sessionIds.length,
    needsAttention,
    working,
    unread,
  };
}

export function resetSessionUnreadForTests(): void {
  unreadSessionIdsStore.set([]);
  failedSessionIdsStore.set([]);
  sessionWatermarksStore.set({});
  triageFilterStore.set('all');
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(STORAGE_KEY_UNREAD);
      window.localStorage.removeItem(STORAGE_KEY_WATERMARKS);
    } catch (error) { rendererLogger.debug('Ignore', error); }
  }
}
