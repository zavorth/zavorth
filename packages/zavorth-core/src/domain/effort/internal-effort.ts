import type { EffortLevel } from './effort-level';

/**
 * The internal vocabulary Zavorth uses to talk about effort in its own words.
 *
 * It is coarser than the ladder: the two heaviest levels share one internal
 * name because they behave the same way for the runtime.
 */
export type InternalEffort = 'light' | 'standard' | 'heavy';

/**
 * Translates a Zavorth effort level into the internal effort vocabulary.
 *
 * @param level - The canonical Zavorth effort level.
 * @returns The internal effort name for that level.
 */
export function mapEffortToInternalEffort(level: EffortLevel): InternalEffort {
  switch (level) {
    case 'low':
      return 'light';
    case 'standard':
      return 'standard';
    case 'high':
      return 'heavy';
    case 'ultra-code':
      return 'heavy';
  }
}
