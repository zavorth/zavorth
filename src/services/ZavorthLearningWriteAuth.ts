export type LearningWriteAuthInput = {
  surface?: string | null;
  userId?: string | null;
  chatId?: string | null;
  /**
   * Role of the actor resolved by the caller (surface-agnostic source of truth
   * such as the actor store or surface role table). Only 'owner' or 'trusted'
   * may write durable learnings; any other or missing role denies.
   */
  actorRole?: string | null;
  /** Explicit override from the caller (e.g. ConversationalAgent options). */
  allowLearningWrite?: boolean | null;
};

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

/** Roles that may write durable learnings; guest, anonymous and unknown roles deny. */
const LEARNING_WRITE_ROLES: ReadonlySet<string> = new Set(['owner', 'trusted']);

/**
 * Decides whether durable learning may write for this actor.
 * Fail-closed and surface-agnostic: the decision is governed by the actor's
 * role — only a proven owner or trusted actor writes, on every current or
 * future surface. Any other role (guest, anonymous, unknown) or a missing
 * role denies; the channel name never grants standing.
 */
export function canActorWriteLearning(input: LearningWriteAuthInput): boolean {
  if (input.allowLearningWrite === false) return false;
  const role = String(input.actorRole || '')
    .trim()
    .toLowerCase();
  return LEARNING_WRITE_ROLES.has(role);
}
