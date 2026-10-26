import type { IMessageContext } from '../../../../../contracts/core/IMessageBroker.js';

export function parseSelfModificationArgs(rawArgs: string):
  | { mode: 'preview'; filePath: string; instruction: string }
  | { mode: 'goal'; goal: string }
  | { mode: 'rollback'; changeId: string }
  | null {
  const trimmed = String(rawArgs || '').trim();
  if (!trimmed) {
    return null;
  }

  const rollbackMatch = trimmed.match(/^rollback\s+([a-z0-9_-]{6,})$/i);
  if (rollbackMatch) {
    return { mode: 'rollback', changeId: rollbackMatch[1].trim() };
  }

  const goalMatch = trimmed.match(/^goal\s+--\s+([\s\S]+)$/i);
  if (goalMatch) {
    return { mode: 'goal', goal: goalMatch[1].trim() };
  }

  const previewInput = trimmed.replace(/^preview\s+/i, '').trim();
  const separatorIndex = previewInput.indexOf('--');
  if (separatorIndex === -1) {
    return null;
  }

  const filePath = previewInput.slice(0, separatorIndex).trim();
  const instruction = previewInput.slice(separatorIndex + 2).trim();
  if (!filePath || !instruction) {
    return null;
  }

  return {
    mode: 'preview',
    filePath,
    instruction,
  };
}

/** Roles that may apply self-modification changes, on every current or future surface. */
const SELF_MODIFICATION_ROLES: ReadonlySet<string> = new Set(['owner', 'trusted']);

/**
 * Strict owner resolution contract matching ActorAccessService.isOwnerOnSurface
 * (surface, platformActorRef). Injected by the caller so this predicate stays
 * pure; callers bind it to the unified owner-resolution service.
 */
export interface SelfModificationOwnerResolution {
  isOwnerOnSurface(surface: string, platformActorRef: string): boolean;
}

/**
 * Surface-agnostic authority gate for applying self-modification changes.
 * The actor must be proven owner or trusted on the surface that originated the
 * request: trusted/owner standing arrives via the surface role table (roles),
 * and owner standing can additionally be composed through the strict
 * ActorAccessService.isOwnerOnSurface resolution bound by the caller.
 * Missing role evidence denies on every surface (fail-closed).
 */
export function canApplySelfModification(
  ctx: Pick<IMessageContext, 'platform' | 'userId' | 'isGroup'>,
  roles: readonly string[],
  ownerResolution?: SelfModificationOwnerResolution | null,
): boolean {
  if (ctx.isGroup) {
    return false;
  }

  const provenRoles = roles.some((role) => SELF_MODIFICATION_ROLES.has(String(role || '').trim().toLowerCase()));
  if (provenRoles) {
    return true;
  }

  const surface = String(ctx.platform || '').trim().toLowerCase();
  const platformActorRef = String(ctx.userId || '').trim();
  if (ownerResolution && surface && platformActorRef) {
    return ownerResolution.isOwnerOnSurface(surface, platformActorRef);
  }

  // Fail closed: unproven authority never applies self-modification changes.
  return false;
}
