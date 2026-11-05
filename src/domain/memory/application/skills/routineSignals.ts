/**
 * The vocabulary that recognizes a repeatable engineering routine.
 *
 * These patterns are the ones the adaptive learning service already used to
 * decide that an observation deserves a draft. They live here so the learning
 * plane and the adaptive service judge a routine with the same evidence,
 * instead of keeping two private copies of the same idea that can drift.
 */

/** The patterns that name a routine that can run again, unchanged. */
export const ROUTINE_SIGNAL_PATTERNS: readonly RegExp[] = [
  /\b(after successful runs|repeat(?:ed|able)? workflow|workflow|github|pull request|\bpr\b|changed files|test gaps|summari[sz]e)\b/i,
  /\b(create a skill|turn this into a skill|procedure|playbook|checklist)\b/i,
];

/**
 * Whether the text describes a routine.
 *
 * The text is matched as it is: the patterns are word-bounded and
 * case-insensitive, so a raw observation and a normalized one answer the
 * same question.
 */
export const hasRoutineSignal = (text: string): boolean =>
  ROUTINE_SIGNAL_PATTERNS.some((pattern) => pattern.test(String(text || '')));
