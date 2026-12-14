export interface ActorResolutionContext {
  surface?: string | null;
  channelUserId?: string | null;
  explicitUserId?: string | null;
  sessionId?: string | null;
  tenantId?: string | null;
  roles?: readonly string[];
}

export type ResolvedActor =
  | { readonly kind: 'authenticated'; readonly actorId: string }
  | { readonly kind: 'anonymous' };

/**
 * Fail-closed actor resolver for authorization boundaries. Never escalates an
 * unauthenticated or missing actor to a configured owner ID or magic `'1'`.
 */
export function resolveAuthorizedActor(
  context?: ActorResolutionContext | string | null,
): ResolvedActor {
  if (typeof context === 'string') {
    const trimmed = context.trim();
    if (trimmed.length > 0) {
      return { kind: 'authenticated', actorId: trimmed };
    }
    return { kind: 'anonymous' };
  }

  if (context && typeof context === 'object') {
    const explicit = String(context.explicitUserId || '').trim();
    if (explicit.length > 0) {
      return { kind: 'authenticated', actorId: explicit };
    }

    const channelUser = String(context.channelUserId || '').trim();
    if (channelUser.length > 0) {
      return { kind: 'authenticated', actorId: channelUser };
    }
  }

  return { kind: 'anonymous' };
}

/**
 * Resolves a display/continuity actor ID for bootstrap and non-authorization
 * tracking. Never silently escalates missing actors to `config.allowedUserIds[0]`.
 */
export function resolveCanonicalActorUserId(
  context?: ActorResolutionContext | string | null,
  fallbackDefault: string = 'anonymous',
): string {
  const resolved = resolveAuthorizedActor(context);
  if (resolved.kind === 'authenticated') {
    return resolved.actorId;
  }
  return fallbackDefault;
}
