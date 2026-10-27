/**
 * Dream promotion policy (data). Weights, thresholds and sweep cadence drive
 * the recurring-knowledge promotion: session-layer memories that keep coming
 * back earn their way into the persistent layer, gated by origin trust.
 */
export const MEMORY_DREAM_POLICY = {
  weights: {
    frequency: 0.3,
    recency: 0.2,
    diversity: 0.2,
    conceptual: 0.15,
    consolidation: 0.15,
  },
  thresholds: {
    /** Minimum weighted score for a candidate to promote. */
    minScore: 0.55,
    /** Minimum occurrences inside the window. */
    minOccurrences: 2,
    /** How far back the sweep looks. */
    windowDays: 7,
    /** Promotion budget per sweep, highest score first. */
    maxPromotionsPerSweep: 12,
    /** Occurrence count at which the frequency signal saturates. */
    frequencySaturation: 3,
    /** Recency signal halves every this many hours. */
    recencyHalfLifeHours: 36,
    /** Distinct sessions at which the diversity signal saturates. */
    diversitySaturationSessions: 3,
    /** Distinct phrasings at which the conceptual signal saturates. */
    conceptualSaturationVariants: 2,
    /** Near-duplicate phrasings merge into one variant at this cosine similarity. */
    semanticVariantSimilarity: 0.92,
  },
  /** Minimum hours between sweeps. */
  sweepIntervalHours: 6,
  /** Durable key holding the last successful sweep timestamp. */
  stateKey: 'memory-dream:last-sweep',
} as const;

export type MemoryDreamPolicy = typeof MEMORY_DREAM_POLICY;
