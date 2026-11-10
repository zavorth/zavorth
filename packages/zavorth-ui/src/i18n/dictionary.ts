import { EN_MESSAGES } from './catalog';
import type { MessageKey } from './catalog';

/**
 * A locale catalogue.
 *
 * A catalogue is allowed to be incomplete: a missing key falls back to
 * English. Keeping the type partial is what makes a partial catalogue
 * possible without giving up compile-time key checking.
 */
export type LocaleDictionary = Readonly<Partial<Record<MessageKey, string>>>;

/** Catalogue that is complete by construction. */
export type CompleteLocaleDictionary = Readonly<Record<MessageKey, string>>;

/**
 * Builds a locale catalogue from the English source of truth plus the
 * overrides that the locale actually provides.
 *
 * This is the only sanctioned way to declare a locale. A locale that forgets
 * a key still renders — it just renders the English sentence.
 */
export function defineLocale(overrides: LocaleDictionary): LocaleDictionary {
  return overrides;
}

/**
 * Merges a locale catalogue onto a fallback catalogue.
 *
 * The fallback wins only where the locale has no answer of its own.
 */
export function mergeDictionary(
  fallback: CompleteLocaleDictionary,
  overrides: LocaleDictionary,
): CompleteLocaleDictionary {
  const merged: Record<MessageKey, string> = { ...fallback };
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) {
      merged[key as MessageKey] = value;
    }
  }
  return merged;
}

/** The complete English catalogue. */
export const ENGLISH_DICTIONARY: CompleteLocaleDictionary = EN_MESSAGES;
