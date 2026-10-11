export interface CachePreservationDecision {
  readonly deferred: boolean;
  readonly effectiveAt: 'immediate' | 'next_turn' | 'next_session';
  readonly reason: string;
}

export class PromptCachePreservationPolicy {
  /**
   * Determines whether an update to tools, bundle, or prompt instructions
   * must be deferred to prevent invalidating LLM KV/prefix prompt caches mid-turn.
   */
  public static evaluateUpdateTiming(
    isTurnActive: boolean,
    forceImmediate = false,
  ): CachePreservationDecision {
    if (forceImmediate) {
      return {
        deferred: false,
        effectiveAt: 'immediate',
        reason: 'Immediate cache invalidation explicitly requested.',
      };
    }

    if (isTurnActive) {
      return {
        deferred: true,
        effectiveAt: 'next_turn',
        reason: 'Dialogue turn is active; deferring modification to maintain prefix cache stability.',
      };
    }

    return {
      deferred: false,
      effectiveAt: 'immediate',
      reason: 'No active dialogue turn; safe to update prompt/tool configuration immediately.',
    };
  }

  /**
   * Merges existing and newly declared capabilities or tools while preserving
   * the exact order of existing items to avoid cache disruption.
   */
  public static preserveItemOrder<T>(
    existingItems: readonly T[],
    incomingItems: readonly T[],
    getKey: (item: T) => string,
  ): T[] {
    const existingKeys = new Set(existingItems.map(getKey));
    const result: T[] = [...existingItems];

    for (const item of incomingItems) {
      const key = getKey(item);
      if (!existingKeys.has(key)) {
        result.push(item);
        existingKeys.add(key);
      }
    }

    return result;
  }
}
