import { ENGLISH_DICTIONARY, mergeDictionary } from './dictionary';
import type { CompleteLocaleDictionary, LocaleDictionary } from './dictionary';
import { DEFAULT_LOCALE } from './locales';
import type { ZavorthLocale } from './locales';
import { DICTIONARIES } from './dictionaries';
import type { MessageKey, MessageValues } from './catalog';

const PLACEHOLDER_PATTERN = /\{(\w+)\}/g;

/**
 * Substitutes `{name}` placeholders with their values.
 *
 * A placeholder without a value is left in place. A message that says
 * `Expires {time}` is a bug the operator can see; a message that says
 * `Expires ` is a bug the operator cannot.
 */
export function formatMessage(template: string, values?: MessageValues): string {
  if (!values) {
    return template;
  }
  return template.replace(PLACEHOLDER_PATTERN, (match, name: string) => {
    const value = values[name];
    return value === undefined ? match : String(value);
  });
}

/**
 * Resolves a message.
 *
 * Resolution order is locale, then English, then the key itself. The key is
 * the last resort because a missing message must still render something
 * diagnosable instead of an empty box.
 */
export function resolveMessage(
  dictionary: CompleteLocaleDictionary,
  key: MessageKey,
): string {
  return dictionary[key] ?? ENGLISH_DICTIONARY[key] ?? key;
}

/**
 * A bound translator for one locale.
 *
 * The translator is the only thing a component needs to read copy: it hides
 * the fallback chain and the interpolation rules.
 */
export interface Translator {
  /** Locale the translator is bound to. */
  readonly locale: ZavorthLocale;
  /** Resolves a message, interpolating values when the message needs them. */
  (key: MessageKey, values?: MessageValues): string;
}

/**
 * Creates a translator for a locale.
 *
 * The locale catalogue is merged onto English once, at creation time, so that
 * a lookup never walks two objects.
 *
 * `overrides` carries the translations a host fetched at runtime. They are
 * merged last, because a translation the runtime produced for this exact
 * source string is newer than the one that shipped inside the package.
 */
export function createTranslator(
  locale: ZavorthLocale,
  dictionary: LocaleDictionary,
  overrides?: LocaleDictionary | undefined,
): Translator {
  const merged = overrides
    ? mergeDictionary(mergeDictionary(ENGLISH_DICTIONARY, dictionary), overrides)
    : mergeDictionary(ENGLISH_DICTIONARY, dictionary);
  const translate = (key: MessageKey, values?: MessageValues): string =>
    formatMessage(resolveMessage(merged, key), values);

  Object.defineProperty(translate, 'locale', { value: locale, enumerable: true });
  return translate as Translator;
}

/** Creates a translator for the default locale. */
export function createDefaultTranslator(): Translator {
  return createTranslator(DEFAULT_LOCALE, DICTIONARIES[DEFAULT_LOCALE]);
}
