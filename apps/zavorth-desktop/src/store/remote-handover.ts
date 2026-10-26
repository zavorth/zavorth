import { atom } from 'nanostores';

export interface RemoteHandoverSession {
  sessionId: string;
  token: string;
  handoverUrl: string;
  qrPayload: string;
  createdAt: number;
  expiresAt: number;
  claimed: boolean;
}

export interface RemoteHandoverState {
  isOpen: boolean;
  activeHandover: RemoteHandoverSession | null;
}

export const $remoteHandoverState = atom<RemoteHandoverState>({
  isOpen: false,
  activeHandover: null,
});

export const HANDOVER_EXPIRATION_MS = 5 * 60 * 1000; // 5 minutes

export function generateRemoteHandover(sessionId: string): RemoteHandoverSession {
  const now = Date.now();
  const token = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
  const baseHost = 'https://companion.zavorth.app';
  const handoverUrl = `${baseHost}/session/${encodeURIComponent(sessionId)}?token=${token}`;

  const handover: RemoteHandoverSession = {
    sessionId,
    token,
    handoverUrl,
    qrPayload: handoverUrl,
    createdAt: now,
    expiresAt: now + HANDOVER_EXPIRATION_MS,
    claimed: false,
  };

  $remoteHandoverState.set({
    isOpen: true,
    activeHandover: handover,
  });

  return handover;
}

export function openRemoteHandoverModal(sessionId?: string): void {
  const current = $remoteHandoverState.get();
  if (sessionId) {
    generateRemoteHandover(sessionId);
    return;
  }

  $remoteHandoverState.set({
    ...current,
    isOpen: true,
  });
}

export function closeRemoteHandoverModal(): void {
  const current = $remoteHandoverState.get();
  $remoteHandoverState.set({
    ...current,
    isOpen: false,
  });
}

export function isHandoverExpired(handover: RemoteHandoverSession): boolean {
  return Date.now() >= handover.expiresAt;
}

export function markHandoverClaimed(): void {
  const current = $remoteHandoverState.get();
  if (!current.activeHandover) {
    return;
  }

  $remoteHandoverState.set({
    ...current,
    activeHandover: {
      ...current.activeHandover,
      claimed: true,
    },
  });
}
