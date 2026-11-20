/**
 * Who the owner of the installation is.
 *
 * The owner is named in three ways across the runtime: by the role an actor
 * carries, by the role a surface reports for the operator, and by the
 * identity the operator configured. Each vocabulary is declared here, so a
 * surface cannot answer the question with a rule of its own.
 */

export type OwnerRoleVocabulary = 'actor' | 'surface' | 'trust-slider';

const OWNER_ROLE_TOKENS: Readonly<Record<OwnerRoleVocabulary, readonly string[]>> = {
  /** The governance actor: the resident who owns the installation. */
  actor: ['owner'],
  /** The role a surface reports for the operator of the runtime. */
  surface: ['owner', 'operator', 'local_owner', 'local-owner'],
  /** The role a universal intent reports for the operator. */
  'trust-slider': ['owner', 'operator', 'overlord'],
};

/**
 * Whether a role of the given vocabulary names the owner.
 *
 * The vocabulary is named by the caller because the runtime speaks about the
 * owner in more than one way. Deciding here, with the vocabulary spelled out,
 * is what keeps a surface from inventing a third one.
 */
export const isOwnerRole = (
  role: string | null | undefined,
  vocabulary: OwnerRoleVocabulary,
): boolean => {
  const normalized = String(role ?? '').trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return OWNER_ROLE_TOKENS[vocabulary].includes(normalized);
};

/**
 * The identities the operator configured as owners, normalized.
 */
export const ownerIdentities = (
  allowedOwnerIds: readonly (string | number)[] | null | undefined,
): string[] => (Array.isArray(allowedOwnerIds) ? allowedOwnerIds : [])
  .map((entry) => String(entry ?? '').trim())
  .filter((entry) => entry.length > 0);

/**
 * Whether an identity is one of the configured owners.
 *
 * An identity that is not configured is not the owner: the list is the
 * authority, and a caller that never received one is refused.
 */
export const isOwnerIdentity = (
  userId: string | number | null | undefined,
  allowedOwnerIds: readonly (string | number)[] | null | undefined,
): boolean => {
  const id = String(userId ?? '').trim();
  if (!id) {
    return false;
  }
  return ownerIdentities(allowedOwnerIds).includes(id);
};
