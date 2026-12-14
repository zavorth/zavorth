import { atom } from 'nanostores';

/**
 * Session goal lifecycle — parser + store (ported from the legacy store).
 *
 * The backend reports goal state as status text lines; this module turns
 * them into a typed lifecycle (active/done/paused/waiting) keyed by
 * session. A `done` goal lingers briefly (8s) so the operator sees the
 * completion, then clears itself. Hydration drops `done` outright.
 */

export type GoalStatus = 'active' | 'done' | 'paused' | 'waiting';

export interface SessionGoal {
  readonly detail?: string;
  readonly status: GoalStatus;
  readonly title: string;
  readonly updatedAt: number;
}

export const $goalsBySession = atom<Readonly<Record<string, SessionGoal>>>({});

const GOAL_COMPLETION_RETENTION_MS = 8000;
const completionTimers = new Map<string, ReturnType<typeof setTimeout>>();

function sanitizeText(raw: string): string {
  return raw.replace(/\r/g, '').trim();
}

function firstNonEmptyLine(body: string): string {
  return sanitizeText(body).split('\n')[0]?.trim() ?? '';
}

function patternCapture(line: string, pattern: RegExp): string {
  return (line.match(pattern)?.[1] ?? '').trim();
}

/**
 * Parse a backend goal status report. Returns the next goal, null for an
 * explicit clear ("No active goal", "✓ Goal cleared"), or undefined when
 * the text says nothing about goals.
 */
export function parseGoalStatus(statusReport: string, existingGoal?: SessionGoal): SessionGoal | null | undefined {
  const sanitizedBody = sanitizeText(statusReport);
  const primaryLine = firstNonEmptyLine(sanitizedBody);

  if (!primaryLine) {
    return undefined;
  }

  const isExplicitClear =
    /^No active goal\b/i.test(primaryLine) ||
    /^No goal (?:set|to resume)\b/i.test(primaryLine) ||
    /^✓ Goal cleared\b/i.test(primaryLine);

  if (isExplicitClear) {
    return null;
  }

  const timestamp = Date.now();
  const titleFromSet = patternCapture(primaryLine, /^⊙ Goal set(?:\s*\([^)]*\))?:\s*(.+)$/);
  const titleFromActive = patternCapture(primaryLine, /^⊙ Goal\s*\([^)]*active[^)]*\):\s*(.+)$/);
  const titleFromResume = patternCapture(primaryLine, /^▶ Goal resumed:\s*(.+)$/);

  const resolvedActiveTitle = titleFromSet || titleFromActive || titleFromResume;
  if (resolvedActiveTitle) {
    return { status: 'active', title: resolvedActiveTitle, updatedAt: timestamp };
  }

  const titleFromWaiting = patternCapture(primaryLine, /^⏳ Goal\s*\([^)]*(?:parked|active)[^)]*\):\s*(.+)$/);
  if (titleFromWaiting) {
    return { status: 'waiting', title: titleFromWaiting, updatedAt: timestamp };
  }

  const titleFromPaused = patternCapture(primaryLine, /^⏸ Goal(?:\s*\([^)]*\)| paused)?:\s*(.+)$/);
  if (titleFromPaused) {
    return { status: 'paused', title: titleFromPaused, updatedAt: timestamp };
  }

  const titleFromDone = patternCapture(primaryLine, /^✓ Goal done\s*\([^)]*\):\s*(.+)$/);
  if (titleFromDone) {
    return { status: 'done', title: titleFromDone, updatedAt: timestamp };
  }

  const fallbackTitle = existingGoal?.title || 'Standing goal';

  if (/^↻ Continuing toward goal\b/i.test(primaryLine)) {
    return { detail: primaryLine.replace(/^↻\s*/, ''), status: 'active', title: fallbackTitle, updatedAt: timestamp };
  }

  if (/^⏳ Goal parked\b/i.test(primaryLine)) {
    return { detail: primaryLine.replace(/^⏳\s*/, ''), status: 'waiting', title: fallbackTitle, updatedAt: timestamp };
  }

  if (/^⏸ Goal paused\b/i.test(primaryLine)) {
    return { detail: primaryLine.replace(/^⏸\s*/, ''), status: 'paused', title: fallbackTitle, updatedAt: timestamp };
  }

  if (/^✓ Goal achieved\b/i.test(primaryLine)) {
    return { detail: primaryLine.replace(/^✓\s*/, ''), status: 'done', title: fallbackTitle, updatedAt: timestamp };
  }

  return undefined;
}

function cancelCompletionTimer(sessionId: string): void {
  const timer = completionTimers.get(sessionId);
  if (timer) {
    clearTimeout(timer);
    completionTimers.delete(sessionId);
  }
}

export function setSessionGoal(sessionId: string, goal: SessionGoal): void {
  if (!sessionId) {
    return;
  }

  cancelCompletionTimer(sessionId);
  $goalsBySession.set({ ...$goalsBySession.get(), [sessionId]: goal });

  if (goal.status === 'done') {
    const timer = setTimeout(() => clearSessionGoal(sessionId), GOAL_COMPLETION_RETENTION_MS);
    timer.unref?.();
    completionTimers.set(sessionId, timer);
  }
}

export function clearSessionGoal(sessionId: string): void {
  cancelCompletionTimer(sessionId);

  const current = $goalsBySession.get();
  if (!(sessionId in current)) {
    return;
  }

  const next: Record<string, SessionGoal> = { ...current };
  delete next[sessionId];
  $goalsBySession.set(next);
}

/** Apply one backend status text to a session's goal (no-op when unrelated). */
export function applyGoalStatusText(sessionId: string, text: string, opts?: { readonly hydrate?: boolean }): void {
  if (!sessionId) {
    return;
  }

  const currentGoal = $goalsBySession.get()[sessionId];
  const parsed = parseGoalStatus(text, currentGoal);

  if (parsed === null) {
    clearSessionGoal(sessionId);
  } else if (parsed) {
    if (opts?.hydrate && parsed.status === 'done') {
      clearSessionGoal(sessionId);
      return;
    }
    setSessionGoal(sessionId, parsed);
  }
}
