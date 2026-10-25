import { DailyReturnContinuityService, isCalendarDay1ReturnWindow } from './DailyReturnContinuityService.js';

export interface DesktopSessionRef {
  id: string;
  title?: string | null;
}

export type DesktopStorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

const SESSION_KEY = 'zavorth.desktop.continuity.session';

export function rememberDesktopSession(
  session: DesktopSessionRef,
  storage: DesktopStorageLike,
): void {
  storage.setItem(SESSION_KEY, JSON.stringify({ id: session.id, title: session.title ?? null }));
}

export function readRememberedDesktopSession(storage: DesktopStorageLike): DesktopSessionRef {
  try {
    const raw = storage.getItem(SESSION_KEY);
    if (!raw) {
      return { id: '', title: null };
    }
    const parsed = JSON.parse(raw) as { id?: unknown; title?: unknown };
    const id = String(parsed?.id || '');
    if (!id) {
      return { id: '', title: null };
    }
    return { id, title: parsed?.title ? String(parsed.title) : null };
  } catch {
    return { id: '', title: null };
  }
}

/** Day-1 return check against the canonical daily-return window rule. */
export function isDay1ReturnEligible(previousOpenAt: string, currentOpenAt: string): boolean {
  if (!previousOpenAt || !currentOpenAt) {
    return false;
  }
  return isCalendarDay1ReturnWindow(new Date(previousOpenAt), new Date(currentOpenAt));
}

export interface ContinuityBannerModelInput {
  pendingApprovals?: number;
  providerReady?: boolean;
  lastSessionId?: string | null;
  lastSessionTitle?: string | null;
  day1ReturnEligible?: boolean;
}

export interface ContinuityBannerModel {
  kind: 'review-approval' | 'continue-session' | 'start-chat' | 'setup-provider' | 'resume-task';
  title: string;
  detail: string;
  command: string;
  day1ReturnEligible: boolean;
  lastSessionId: string | null;
  lastSessionTitle: string | null;
}

/**
 * Canonical banner model: delegates the decision order (approvals > provider >
 * tasks > continue > start) to DailyReturnContinuityService so no surface ever
 * carries a second opinion about what the operator should do next.
 */
export function buildContinuityBannerModel(
  input: ContinuityBannerModelInput,
): ContinuityBannerModel | null {
  const snapshot = new DailyReturnContinuityService().buildSnapshot({
    pendingApprovals: input.pendingApprovals,
    providerReady: input.providerReady,
    sessions: input.lastSessionId
      ? [{ id: input.lastSessionId, title: input.lastSessionTitle }]
      : [],
  });

  return {
    kind: snapshot.nextAction.kind,
    title: snapshot.nextAction.title,
    detail: snapshot.nextAction.detail,
    command: snapshot.nextAction.command,
    day1ReturnEligible: input.day1ReturnEligible ?? snapshot.day1ReturnEligible,
    lastSessionId: snapshot.lastSessionId,
    lastSessionTitle: snapshot.lastSessionTitle,
  };
}
