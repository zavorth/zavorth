import { atom } from 'nanostores';
import { serverRequestsStore } from '../gateway/serverRequestsStore.js';
import { approvalsStore } from '../gateway/GatewayStores.js';
import { streamingSessionIdsStore } from './SessionBus.js';

export type SessionTriageStatus = 'needs-attention' | 'working' | 'unread' | 'ready';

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
const STORAGE_KEY_SNOOZE = 'zavorth.session.snooze';

function readStoredSnoozes(): Readonly<Record<string, number>> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SNOOZE);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const now = Date.now();
    const cleaned: Record<string, number> = {};
    for (const [id, until] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof until === 'number' && Number.isFinite(until) && until > now) {
        cleaned[id] = until;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function persistSnoozes(snoozes: Readonly<Record<string, number>>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY_SNOOZE, JSON.stringify(snoozes));
  } catch {
    // Restricted storage environment
  }
}

function readStoredUnreadIds(): readonly string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_UNREAD);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed;
    }
  } catch {
    // Fall back to empty list on storage parse error
  }
  return [];
}

function persistUnreadIds(ids: readonly string[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY_UNREAD, JSON.stringify(ids));
  } catch {
    // Restricted storage environment
  }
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
  } catch {
    // Fall back to empty map on storage parse error
  }
  return {};
}

function persistWatermarks(watermarks: Readonly<Record<string, SessionWatermarkEntry>>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY_WATERMARKS, JSON.stringify(watermarks));
  } catch {
    // Restricted storage environment
  }
}

export const unreadSessionIdsStore = atom<readonly string[]>(readStoredUnreadIds());
export const sessionWatermarksStore = atom<Readonly<Record<string, SessionWatermarkEntry>>>(readStoredWatermarks());
export const snoozedSessionsStore = atom<Readonly<Record<string, number>>>(readStoredSnoozes());
export const triageFilterStore = atom<SessionTriageFilter>('all');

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

export function snoozeSessionUntil(sessionId: string, untilMs: number | null): void {
  if (!sessionId) return;
  const current = snoozedSessionsStore.get();
  if (untilMs === null || !Number.isFinite(untilMs) || untilMs <= Date.now()) {
    if (!(sessionId in current)) return;
    const next: Record<string, number> = { ...current };
    delete next[sessionId];
    snoozedSessionsStore.set(next);
    persistSnoozes(next);
    return;
  }
  const next: Readonly<Record<string, number>> = { ...current, [sessionId]: untilMs };
  snoozedSessionsStore.set(next);
  persistSnoozes(next);
}

export function isSessionSnoozed(sessionId: string, nowMs = Date.now()): boolean {
  const untilMs = snoozedSessionsStore.get()[sessionId];
  return typeof untilMs === 'number' && untilMs > nowMs;
}

export function getTomorrowMorningMs(nowMs = Date.now()): number {
  const tomorrow = new Date(nowMs);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return tomorrow.getTime();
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
  return streamingSessionIdsStore.get().includes(sessionId);
}

/**
 * Computes triage priority: needs-attention > working > unread > ready.
 */
export function computeSessionTriageStatus(sessionId: string): SessionTriageStatus {
  if (!sessionId) return 'ready';

  if (hasSessionPendingAttention(sessionId)) {
    return 'needs-attention';
  }

  if (isSessionWorking(sessionId)) {
    return 'working';
  }

  if (isSessionSnoozed(sessionId)) {
    return 'ready';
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
  return sessions.filter((session) => computeSessionTriageStatus(session.id) === filter);
}

export function getTriagePillCounts(sessionIds: readonly string[]): TriagePillCounts {
  let needsAttention = 0;
  let working = 0;
  let unread = 0;

  for (const id of sessionIds) {
    const status = computeSessionTriageStatus(id);
    if (status === 'needs-attention') needsAttention += 1;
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
  sessionWatermarksStore.set({});
  snoozedSessionsStore.set({});
  triageFilterStore.set('all');
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(STORAGE_KEY_UNREAD);
      window.localStorage.removeItem(STORAGE_KEY_WATERMARKS);
      window.localStorage.removeItem(STORAGE_KEY_SNOOZE);
    } catch {
      // Ignore
    }
  }
}
