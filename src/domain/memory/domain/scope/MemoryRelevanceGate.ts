/**
 * The relevance gate — what a shared fact may say inside a project.
 *
 * The personal profile is the only scope the projects of one operator share,
 * so it is also the only place where a leak can happen: a fact of one project
 * stored in the profile is served by every project of that operator. The gate
 * decides, at recall time, which facts of the shared scope may answer the
 * current anchor.
 *
 * The rule is narrow and positive:
 *
 * - A fact of the anchor is always served: it is the fact of this project.
 * - A fact of the shared scope is served when it belongs to the project of the
 *   anchor, or when it belongs to no project at all — it is the operator's own
 *   fact.
 * - A fact of the shared scope that provably belongs to another project is not
 *   served. It is not thrown away either: it stays stored, the doctor re-homes
 *   it, and the operator can always bring it back.
 *
 * The rule never guesses. A fact no project claims is personal, and a fact
 * whose owner cannot be proven is served as personal too: the gate only
 * removes what the evidence proves to belong to another project.
 */

export type MemoryRelevanceReason =
  /** The fact belongs to the anchor itself. */
  | 'own-anchor'
  /** The fact belongs to the project of the anchor. */
  | 'relevant-to-anchor'
  /** The fact belongs to no project: it is the operator's own fact. */
  | 'intrinsically-personal'
  /** The fact provably belongs to another project. */
  | 'bound-to-another-project'
  /** The fact lives in a scope the read may not touch. */
  | 'foreign-scope';

export type MemoryRelevanceVerdict = {
  readonly admitted: boolean;
  readonly reason: MemoryRelevanceReason;
};

export type MemoryRelevanceInput = {
  /** The scope the fact is stored in. */
  readonly factScopeId: string;
  /** The scope of the session that reads. */
  readonly anchorScopeId: string;
  /** The scope shared by the projects of the profile, when there is one. */
  readonly sharedScopeId: string | null;
  /** The project that owns the text of the fact, when the evidence proves one. */
  readonly ownerProjectId: string | null;
  /** The project of the anchor, when the anchor is a project. */
  readonly anchorProjectId: string | null;
};

/**
 * Decides whether a fact may answer the read of an anchor.
 *
 * The decision is a function of what is proven, never of what is suspected:
 * only a fact with a proven owner outside the anchor is kept out.
 */
export const decideMemoryRelevance = (input: MemoryRelevanceInput): MemoryRelevanceVerdict => {
  if (input.factScopeId === input.anchorScopeId) {
    return { admitted: true, reason: 'own-anchor' };
  }
  if (input.sharedScopeId === null || input.factScopeId !== input.sharedScopeId) {
    return { admitted: false, reason: 'foreign-scope' };
  }
  if (input.ownerProjectId === null) {
    return { admitted: true, reason: 'intrinsically-personal' };
  }
  if (input.ownerProjectId === input.anchorProjectId) {
    return { admitted: true, reason: 'relevant-to-anchor' };
  }
  return { admitted: false, reason: 'bound-to-another-project' };
};
