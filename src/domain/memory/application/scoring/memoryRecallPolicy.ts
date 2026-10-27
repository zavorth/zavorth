/**
 * Recall ranking policy (data). Text relevance comes from FTS; this policy
 * decides everything around it: freshness decay, earned importance and the
 * optional semantic (vector) blend. Weights are data so tuning never touches
 * service code.
 */
export const MEMORY_RECALL_POLICY = {
  decay: {
    /** Relevance halves every this many days. */
    halfLifeDays: 30,
    /** Floor so old-but-earned memories never fully vanish from ranking. */
    minimumFactor: 0.15,
  },
  importance: {
    base: 1,
    /** Earned per recall hit: entries that answered searches rank higher. */
    recallBonusPerHit: 0.15,
    /** Dream promotion proves recurrence — the sweep already vetted it. */
    dreamPromotionBonus: 0.25,
    /** Trust multipliers by origin class. */
    originMultipliers: {
      owner: 1.15,
      agent: 1,
      system: 0.6,
      untrusted: 0.4,
    },
    maxMultiplier: 2,
  },
  hybrid: {
    /** Text-match weight when a semantic vector is available for the query. */
    ftsWeight: 0.6,
    vectorWeight: 0.4,
    /** Keeps zero-score rows rankable. */
    zeroScoreFloor: 0.001,
  },
} as const;

export type MemoryRecallPolicy = typeof MEMORY_RECALL_POLICY;
