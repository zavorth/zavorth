/**
 * The scope ladder — which scopes a memory read is allowed to see.
 *
 * Recall is deliberately narrow: the anchor of the current session plus the
 * personal profile of that same profile. The personal profile is the only
 * shared level, and it never crosses a profile boundary, so a fact learned in
 * one project cannot surface in another project by accident.
 *
 * The ladder is a policy, not a lookup: it takes the resolved anchor and
 * answers "what may this read touch?". It never guesses an identity and never
 * widens the read on its own.
 */

import {
  MemoryScope,
  canonicalScopeId,
  createProfileScope,
} from './MemoryScope.js';

export class InvalidMemoryScopeLadderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidMemoryScopeLadderError';
  }
}

const requireScope = (scope: MemoryScope | null | undefined): MemoryScope => {
  if (!scope || typeof scope !== 'object' || !scope.identity) {
    throw new InvalidMemoryScopeLadderError('memory scope ladder requires a resolved scope');
  }
  return scope;
};

/**
 * The canonical id of the personal scope of a profile. This is the only scope
 * shared across the projects of one profile.
 */
export const profileScopeId = (profileId: string): string => {
  const trimmed = String(profileId ?? '').trim();
  if (!trimmed) {
    throw new InvalidMemoryScopeLadderError('memory scope ladder requires a non-empty profile id');
  }
  return canonicalScopeId(createProfileScope({ profileId: trimmed }));
};

/**
 * Scopes a read may touch, most specific first. The anchor comes first so the
 * caller can prefer it when a fact exists in more than one scope.
 */
export const recallScopeIds = (scope: MemoryScope | null | undefined): string[] => {
  const resolved = requireScope(scope);
  const anchorId = canonicalScopeId(resolved);
  const profileId = resolved.identity.profileId;
  const personalId = profileScopeId(profileId);

  if (anchorId === personalId) {
    return [anchorId];
  }
  return [anchorId, personalId];
};

/**
 * The scope a write belongs to. Writing is asymmetric with reading: without
 * further evidence a memory stays in the anchor, and only strong evidence
 * moves it to the personal profile.
 */
export const writeScopeId = (scope: MemoryScope | null | undefined): string =>
  canonicalScopeId(requireScope(scope));
