/**
 * The four canonical levels of the Zavorth effort ladder.
 *
 * The ladder is a Zavorth concept: it describes how much effort a run is
 * allowed to spend, independently of what any provider calls its knobs.
 */
export type EffortLevel = 'low' | 'standard' | 'high' | 'ultra-code';

/** Every canonical effort level, ordered from the cheapest to the most demanding. */
export const EFFORT_LEVELS: readonly EffortLevel[] = ['low', 'standard', 'high', 'ultra-code'];

/**
 * Every accepted spelling of an effort level, keyed by the level it names.
 *
 * `standard` is the fallback for everything that is not listed, which is why
 * it is absent from this table.
 */
const EFFORT_ALIAS_TABLE: Readonly<Record<string, EffortLevel>> = {
  low: 'low',
  light: 'low',
  fast: 'low',
  minimal: 'low',
  none: 'low',
  high: 'high',
  deep: 'high',
  heavy: 'high',
  ultra: 'ultra-code',
  'ultra-code': 'ultra-code',
  ultracode: 'ultra-code',
  max: 'ultra-code',
  massive: 'ultra-code',
  xhigh: 'ultra-code',
  standard: 'standard',
  medium: 'standard',
  mid: 'standard',
};

/**
 * Resolves any caller-supplied effort spelling to a canonical effort level.
 *
 * The input is trimmed, lowercased and has its underscores turned into
 * hyphens before the lookup. Anything that is not a known alias — including
 * an empty string, `null` and `undefined` — resolves to `standard`, the
 * quiet default of the ladder.
 *
 * @param input - The raw effort value coming from a caller.
 * @returns The canonical effort level the value names.
 */
export function normalizeEffortLevel(input: string | null | undefined): EffortLevel {
  if (typeof input !== 'string') {
    return 'standard';
  }
  const key = input.trim().toLowerCase().replace(/_/g, '-');
  return EFFORT_ALIAS_TABLE[key] ?? 'standard';
}
