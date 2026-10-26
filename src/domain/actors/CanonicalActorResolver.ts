import { config } from '../../shared/config/index.js';

export interface ActorResolutionContext {
  surface?: string | null;
  channelUserId?: string | null;
  explicitUserId?: string | null;
  sessionId?: string | null;
  tenantId?: string | null;
  roles?: readonly string[];
}

/**
 * Resolves the canonical actor user ID for command dispatch, continuity, and execution tracking.
 * Provides a single point of truth across channel adapters and surface runtimes.
 */
export function resolveCanonicalActorUserId(
  context?: ActorResolutionContext | string | null,
  fallbackDefault: string = '1',
): string {
  if (typeof context === 'string') {
    const trimmed = context.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  if (context && typeof context === 'object') {
    const explicit = String(context.explicitUserId || '').trim();
    if (explicit.length > 0) {
      return explicit;
    }

    const channelUser = String(context.channelUserId || '').trim();
    if (channelUser.length > 0) {
      return channelUser;
    }
  }

  const allowed = Array.isArray(config.allowedUserIds) ? config.allowedUserIds : [];
  for (const candidate of allowed) {
    const trimmedCandidate = String(candidate || '').trim();
    if (trimmedCandidate.length > 0) {
      return trimmedCandidate;
    }
  }

  return fallbackDefault;
}
