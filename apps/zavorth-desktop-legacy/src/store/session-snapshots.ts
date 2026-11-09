import { atom } from 'nanostores';

import { $sessionStates } from './session-states';

export interface SessionSnapshot {
  id: string;
  sessionId: string;
  name: string;
  createdAt: number;
  messageCount: number;
  summary: string;
  messagesSnapshot: unknown[];
}

export const $sessionSnapshots = atom<Record<string, SessionSnapshot[]>>({});

export function listSnapshots(sessionId: string): SessionSnapshot[] {
  const map = $sessionSnapshots.get();
  return map[sessionId] ?? [];
}

export function createSnapshot(sessionId: string, customName?: string): SessionSnapshot {
  const now = Date.now();
  const id = `snap_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const states = $sessionStates.get();
  const state = states[sessionId];
  const messages = state?.messages ?? [];
  const messageCount = messages.length;

  const lastUserMessage = [...messages].reverse().find((m) => (m as { role?: string }).role === 'user');
  const preview =
    (lastUserMessage as { parts?: Array<{ text?: string }> })?.parts?.[0]?.text?.slice(0, 100) ||
    `Snapshot at ${new Date(now).toLocaleTimeString()}`;

  const name = customName?.trim() || `Checkpoint #${messageCount} (${new Date(now).toLocaleTimeString()})`;

  const snapshot: SessionSnapshot = {
    id,
    sessionId,
    name,
    createdAt: now,
    messageCount,
    summary: preview,
    messagesSnapshot: JSON.parse(JSON.stringify(messages)),
  };

  const currentMap = $sessionSnapshots.get();
  const list = currentMap[sessionId] ?? [];

  $sessionSnapshots.set({
    ...currentMap,
    [sessionId]: [...list, snapshot],
  });

  return snapshot;
}

export function restoreSnapshot(sessionId: string, snapshotId: string): boolean {
  const snapshots = listSnapshots(sessionId);
  const target = snapshots.find((s) => s.id === snapshotId);

  if (!target) {
    return false;
  }

  const currentStates = $sessionStates.get();
  const existing = currentStates[sessionId];
  if (!existing) {
    return false;
  }

  $sessionStates.set({
    ...currentStates,
    [sessionId]: {
      ...existing,
      messages: JSON.parse(JSON.stringify(target.messagesSnapshot)),
      busy: false,
      awaitingResponse: false,
    },
  });

  return true;
}

export function deleteSnapshot(sessionId: string, snapshotId: string): boolean {
  const currentMap = $sessionSnapshots.get();
  const list = currentMap[sessionId] ?? [];
  const filtered = list.filter((s) => s.id !== snapshotId);

  if (filtered.length === list.length) {
    return false;
  }

  $sessionSnapshots.set({
    ...currentMap,
    [sessionId]: filtered,
  });

  return true;
}
