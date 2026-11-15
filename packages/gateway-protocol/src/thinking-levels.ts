/**
 * The thinking levels a session accepts.
 *
 * The vocabulary lives in the protocol package because it crosses the wire:
 * a session row carries the level, and a patch sets it. The gateway policy and
 * every host read the same list, so a level can never be spelled one way on
 * the wire and another way in the policy.
 */

/** Every canonical thinking level, from the quietest to the most demanding. */
export const ALL_THINKING_LEVELS = [
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'adaptive',
  'max',
  'ultra',
] as const;

export type ThinkLevel = (typeof ALL_THINKING_LEVELS)[number];

/** Checks whether a value names a canonical thinking level. */
export function isThinkLevel(value: unknown): value is ThinkLevel {
  return (
    typeof value === 'string' &&
    (ALL_THINKING_LEVELS as readonly string[]).includes(value)
  );
}

/**
 * Resolves a caller-supplied thinking level.
 *
 * Anything the vocabulary does not name resolves to `adaptive`, the level the
 * gateway uses when the session has no preference of its own.
 */
export function normalizeThinkLevel(value: string | null | undefined): ThinkLevel {
  if (typeof value !== 'string') {
    return 'adaptive';
  }
  const key = value.trim().toLowerCase();
  return isThinkLevel(key) ? key : 'adaptive';
}
