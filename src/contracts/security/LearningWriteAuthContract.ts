/**
 * Learning write authorization contract.
 *
 * The pure actor-role gate for durable learning writes moved to the contracts
 * root so guarded domain tiers can enforce it without importing a concrete
 * services root; the original module re-exports it for compatibility.
 */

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
