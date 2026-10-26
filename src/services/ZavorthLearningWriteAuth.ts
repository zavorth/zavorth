import { canActorWriteLearning, type LearningWriteAuthInput } from '../contracts/domain/security/LearningWriteAuthContract.js';

export { canActorWriteLearning };
export type { LearningWriteAuthInput };

/**
 * Unified write gate for ExperienceSkill loop + product-surface post-turn learning.
 * Alias of canActorWriteLearning (same rules for both durable paths).
 */
export function isLearningWriteAllowed(input: LearningWriteAuthInput): boolean {
  return canActorWriteLearning(input);
}

/** local Control/Desktop UI identities allowed without authenticated session (loopback only). */
const LOCAL_UI_USER_IDS = new Set(['control', 'desktop', 'local-user']);

/**
 * True when the socket peer is classic loopback (not from client headers).
 * Used by routes to gate unauthenticated local UI userIds.
 */
export function isLoopbackRemoteAddress(remoteAddress?: string | null): boolean {
  const normalized = String(remoteAddress || '')
    .trim()
    .toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '::ffff:127.0.0.1' ||
    normalized === 'localhost'
  );
}

/**
 * Resolve userId for GET /api/learning-loop (and similar Control UI APIs).
 * Prefer session identity. local UI shortcut (control/desktop/local-user) only when
 * allowLocalUiWithoutAuth is true (route must set from socket loopback — fail closed by default).
 */
export function resolveLearningLoopApiUserId(input: {
  requestedUserId?: string | null;
  authUserId?: string | null;
  /** Only true when socket peer is loopback — set by route, never from client headers alone. */
  allowLocalUiWithoutAuth?: boolean;
}): { ok: true; userId: string } | { ok: false; error: 'forbidden_user_id' | 'auth_required' } {
  const authUserId = String(input.authUserId || '').trim();
  const requestedUserId = String(input.requestedUserId || '').trim();
  if (authUserId) {
    return { ok: true, userId: authUserId };
  }
  if (input.allowLocalUiWithoutAuth === true) {
    if (!requestedUserId || LOCAL_UI_USER_IDS.has(requestedUserId)) {
      return { ok: true, userId: requestedUserId || 'control' };
    }
    return { ok: false, error: 'forbidden_user_id' };
  }
  if (requestedUserId && !LOCAL_UI_USER_IDS.has(requestedUserId)) {
    return { ok: false, error: 'forbidden_user_id' };
  }
  return { ok: false, error: 'auth_required' };
}
