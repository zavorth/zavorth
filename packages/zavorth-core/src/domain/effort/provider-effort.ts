import type { EffortLevel } from './effort-level';

/**
 * The reasoning-effort vocabulary spoken by model providers.
 *
 * This is a DIFFERENT scale from the Zavorth effort ladder and the two are
 * deliberately kept apart. The ladder answers "how much effort does this
 * Zavorth run deserve?", while this vocabulary answers "which knob does the
 * provider expose?". They only meet through an explicit, reviewable map.
 */
export type ProviderReasoningEffort = 'none' | 'low' | 'medium' | 'high' | 'xhigh';

/**
 * Translates a Zavorth effort level into the provider reasoning-effort value.
 *
 * The translation never produces `none`: a provider that is asked for no
 * reasoning at all is a provider-specific decision, not a consequence of
 * the Zavorth ladder.
 *
 * @param level - The canonical Zavorth effort level.
 * @returns The provider reasoning-effort value for that level.
 */
export function mapEffortToProviderReasoning(level: EffortLevel): ProviderReasoningEffort {
  switch (level) {
    case 'low':
      return 'low';
    case 'standard':
      return 'medium';
    case 'high':
      return 'high';
    case 'ultra-code':
      return 'xhigh';
  }
}
