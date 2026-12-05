/**
 * Zavorth locales.
 *
 * The product ships one catalogue per locale. English is the source of truth;
 * every other locale is allowed to be incomplete, because a missing
 * translation must never block a release. The gap is measured, not hidden —
 * `scripts/zavorth-i18n-coverage.mjs` reports it.
 */

/** Every locale the product is prepared to render. */
export const ZAVORTH_LOCALES = [
  'en',
  'pt',
  'es',
  'zh',
  'zh-hant',
  'ja',
  'de',
  'fr',
  'ru',
  'ko',
  'it',
  'ar',
  'tr',
  'uk',
  'af',
  'ga',
  'hu',
  'bg',
  'cs',
  'da',
  'fi',
  'he',
  'hi',
  'id',
  'ms',
  'nl',
  'no',
  'fil',
  'pl',
  'ro',
  'sk',
  'sv',
  'th',
  'vi',
  'bn',
  'el',
  'fa',
] as const;

export type ZavorthLocale = (typeof ZAVORTH_LOCALES)[number];

/**
 * Locale used when nothing else can be resolved.
 *
 * Brazilian Portuguese is the product's home language: `pt-BR` and `pt-PT`
 * both resolve onto the `pt` catalogue.
 */
export const DEFAULT_LOCALE: ZavorthLocale = 'pt';

export type TextDirection = 'ltr' | 'rtl';

export interface LocaleDescriptor {
  /** Locale identifier used in the catalogue and in the persisted preference. */
  readonly id: ZavorthLocale;
  /** Name of the language in English, for diagnostics and logs. */
  readonly englishName: string;
  /** Name of the language as its own speakers write it. */
  readonly nativeName: string;
  /** Reading direction of the script. */
  readonly direction: TextDirection;
}

export const LOCALE_DESCRIPTORS: Readonly<Record<ZavorthLocale, LocaleDescriptor>> = {
  en: { id: 'en', englishName: 'English', nativeName: 'English', direction: 'ltr' },
  pt: { id: 'pt', englishName: 'Portuguese', nativeName: 'Português', direction: 'ltr' },
  es: { id: 'es', englishName: 'Spanish', nativeName: 'Español', direction: 'ltr' },
  zh: { id: 'zh', englishName: 'Simplified Chinese', nativeName: '简体中文', direction: 'ltr' },
  'zh-hant': { id: 'zh-hant', englishName: 'Traditional Chinese', nativeName: '繁體中文', direction: 'ltr' },
  ja: { id: 'ja', englishName: 'Japanese', nativeName: '日本語', direction: 'ltr' },
  de: { id: 'de', englishName: 'German', nativeName: 'Deutsch', direction: 'ltr' },
  fr: { id: 'fr', englishName: 'French', nativeName: 'Français', direction: 'ltr' },
  ru: { id: 'ru', englishName: 'Russian', nativeName: 'Русский', direction: 'ltr' },
  ko: { id: 'ko', englishName: 'Korean', nativeName: '한국어', direction: 'ltr' },
  it: { id: 'it', englishName: 'Italian', nativeName: 'Italiano', direction: 'ltr' },
  ar: { id: 'ar', englishName: 'Arabic', nativeName: 'العربية', direction: 'rtl' },
  tr: { id: 'tr', englishName: 'Turkish', nativeName: 'Türkçe', direction: 'ltr' },
  uk: { id: 'uk', englishName: 'Ukrainian', nativeName: 'Українська', direction: 'ltr' },
  af: { id: 'af', englishName: 'Afrikaans', nativeName: 'Afrikaans', direction: 'ltr' },
  ga: { id: 'ga', englishName: 'Irish', nativeName: 'Gaeilge', direction: 'ltr' },
  hu: { id: 'hu', englishName: 'Hungarian', nativeName: 'Magyar', direction: 'ltr' },
  bg: { id: 'bg', englishName: 'Bulgarian', nativeName: 'Български', direction: 'ltr' },
  cs: { id: 'cs', englishName: 'Czech', nativeName: 'Čeština', direction: 'ltr' },
  da: { id: 'da', englishName: 'Danish', nativeName: 'Dansk', direction: 'ltr' },
  fi: { id: 'fi', englishName: 'Finnish', nativeName: 'Suomi', direction: 'ltr' },
  he: { id: 'he', englishName: 'Hebrew', nativeName: 'עברית', direction: 'rtl' },
  hi: { id: 'hi', englishName: 'Hindi', nativeName: 'हिन्दी', direction: 'ltr' },
  id: { id: 'id', englishName: 'Indonesian', nativeName: 'Bahasa Indonesia', direction: 'ltr' },
  ms: { id: 'ms', englishName: 'Malay', nativeName: 'Bahasa Melayu', direction: 'ltr' },
  nl: { id: 'nl', englishName: 'Dutch', nativeName: 'Nederlands', direction: 'ltr' },
  no: { id: 'no', englishName: 'Norwegian', nativeName: 'Norsk', direction: 'ltr' },
  fil: { id: 'fil', englishName: 'Filipino', nativeName: 'Filipino', direction: 'ltr' },
  pl: { id: 'pl', englishName: 'Polish', nativeName: 'Polski', direction: 'ltr' },
  ro: { id: 'ro', englishName: 'Romanian', nativeName: 'Română', direction: 'ltr' },
  sk: { id: 'sk', englishName: 'Slovak', nativeName: 'Slovenčina', direction: 'ltr' },
  sv: { id: 'sv', englishName: 'Swedish', nativeName: 'Svenska', direction: 'ltr' },
  th: { id: 'th', englishName: 'Thai', nativeName: 'ไทย', direction: 'ltr' },
  vi: { id: 'vi', englishName: 'Vietnamese', nativeName: 'Tiếng Việt', direction: 'ltr' },
  bn: { id: 'bn', englishName: 'Bengali', nativeName: 'বাংলা', direction: 'ltr' },
  el: { id: 'el', englishName: 'Greek', nativeName: 'Ελληνικά', direction: 'ltr' },
  fa: { id: 'fa', englishName: 'Persian', nativeName: 'فارسی', direction: 'rtl' },
};

/**
 * The locales that are written from right to left.
 *
 * Derived from the direction every locale already declares, so the registry
 * stays the single place that knows which scripts read backwards. A second
 * hand-written list would be a second truth, and it would drift.
 */
export const RTL_LOCALES: ReadonlySet<ZavorthLocale> = new Set(
  ZAVORTH_LOCALES.filter((locale) => LOCALE_DESCRIPTORS[locale].direction === 'rtl'),
);

/** Aliases that map a regional or legacy tag onto a locale the product ships. */
const LOCALE_ALIASES: Readonly<Record<string, ZavorthLocale>> = {
  'zh-cn': 'zh',
  'zh-sg': 'zh',
  'zh-my': 'zh',
  'zh-tw': 'zh-hant',
  'zh-hk': 'zh-hant',
  'zh-mo': 'zh-hant',
  'zh-hans': 'zh',
  fil: 'fil',
  tl: 'fil',
  phi: 'fil',
  nb: 'no',
  nn: 'no',
  iw: 'he',
  in: 'id',
  'pt-br': 'pt',
  'pt-pt': 'pt',
};

/** Reports whether a string is one of the locales the product ships. */
export function isZavorthLocale(value: unknown): value is ZavorthLocale {
  return typeof value === 'string' && (ZAVORTH_LOCALES as readonly string[]).includes(value);
}

/**
 * Resolves an arbitrary locale tag onto a locale the product ships.
 *
 * The resolver accepts what operating systems and browsers actually produce:
 * regional tags (`pt-BR`), script tags (`zh-Hant`), POSIX decorations
 * (`de_DE.UTF-8`), legacy codes (`iw`, `in`, `tl`) and plain language codes.
 * An unrecognised tag resolves to English rather than to a broken screen.
 */
export function resolveLocale(value: string | null | undefined): ZavorthLocale {
  if (typeof value !== 'string') {
    return DEFAULT_LOCALE;
  }
  const raw = value.trim().toLowerCase();
  if (!raw) {
    return DEFAULT_LOCALE;
  }
  if (isZavorthLocale(raw)) {
    return raw;
  }
  const alias = LOCALE_ALIASES[raw];
  if (alias) {
    return alias;
  }

  const normalized = raw.replace(/\..*$/, '').replace(/@.*$/, '').replaceAll('_', '-');
  const normalizedAlias = LOCALE_ALIASES[normalized];
  if (normalizedAlias) {
    return normalizedAlias;
  }

  const [language = '', ...rest] = normalized.split('-');
  const aliasByLanguage = LOCALE_ALIASES[language];
  if (aliasByLanguage) {
    return aliasByLanguage;
  }
  if (language === 'zh') {
    const hasTraditionalScript = rest.some((part) => part === 'hant');
    return hasTraditionalScript ? 'zh-hant' : 'zh';
  }
  if (isZavorthLocale(language)) {
    return language;
  }
  return DEFAULT_LOCALE;
}

/** Returns the reading direction of a locale. */
export function localeDirection(locale: ZavorthLocale): TextDirection {
  return LOCALE_DESCRIPTORS[locale].direction;
}

/**
 * The outcome of resolving a locale tag.
 *
 * The locale alone is not enough to tell the operator what happened: a tag
 * that names a language the product carries and a tag that names one it does
 * not both end up on a locale, but only the second one is a fallback.
 */
export interface ResolvedLocale {
  /** The locale the product renders in. */
  readonly locale: ZavorthLocale;
  /**
   * Whether the tag named a language the product carries.
   *
   * A regional or legacy tag that resolves through an alias is exact: the
   * language is available. A tag that names a language the product does not
   * ship is not, and the surface says so instead of pretending.
   */
  readonly exact: boolean;
}

/**
 * Resolves a locale tag and reports whether the language was available.
 *
 * @param value - The tag the operating system or the operator produced.
 * @returns The locale to render in, and whether it was an exact match.
 */
export function resolveLocaleDetailed(value: string | null | undefined): ResolvedLocale {
  const locale = resolveLocale(value);

  if (typeof value !== 'string' || !value.trim()) {
    return { locale, exact: false };
  }

  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/\..*$/, '')
    .replace(/@.*$/, '')
    .replaceAll('_', '-');
  const language = normalized.split('-')[0] ?? '';

  if (LOCALE_ALIASES[normalized] ?? LOCALE_ALIASES[language]) {
    return { locale, exact: true };
  }
  if (isZavorthLocale(language) || language === 'zh') {
    return { locale, exact: true };
  }

  return { locale, exact: false };
}

/**
 * Tags that need more than their identifier to be named by `Intl`.
 *
 * The catalogue identifier is lowercase and hyphenated; `Intl.DisplayNames`
 * wants the script subtag capitalised.
 */
const LOCALE_DISPLAY_TAGS: Readonly<Partial<Record<ZavorthLocale, string>>> = {
  'zh-hant': 'zh-Hant',
};

/**
 * Asks the platform for the name of a tag.
 *
 * A tag the platform cannot parse raises, and a tag it does not know comes
 * back unchanged. Both mean the same thing to the caller: this tag has no
 * name to give.
 *
 * @param names - The name table of the operator's language.
 * @param tag - The tag to name.
 * @returns The name, or `undefined` when the platform has none.
 */
function nameOf(names: Intl.DisplayNames, tag: string): string | undefined {
  try {
    const name = names.of(tag);
    return name && name !== tag ? name : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Names a language in the language the operator is reading.
 *
 * The native name and the English name are not enough: an operator reading
 * Portuguese looks for "chinês", not for "Simplified Chinese" and not for
 * "简体中文". The platform's own name table answers in the operator's
 * language, in their own script when the language has one.
 *
 * The whole tag is named, not only its language: "zh-Hant" is traditional
 * Chinese and "zh" is simplified Chinese, and an operator looking for one of
 * them would never find the other.
 *
 * @param tag - The language tag to name.
 * @param displayLocale - The language the name is written in.
 * @returns The name of the language, or its language subtag when the platform
 *   has no name for the tag.
 */
export function localeDisplayName(tag: string, displayLocale: ZavorthLocale): string {
  const normalized = tag
    .trim()
    .toLowerCase()
    .replace(/\..*$/, '')
    .replace(/@.*$/, '')
    .replaceAll('_', '-');
  const language = normalized.split('-')[0] ?? '';
  if (!language) return '';

  const displayTag = LOCALE_DISPLAY_TAGS[normalized as ZavorthLocale] ?? normalized;

  try {
    const names = new Intl.DisplayNames([displayLocale], { type: 'language' });
    return nameOf(names, displayTag) ?? nameOf(names, language) ?? language;
  } catch {
    return language;
  }
}

/**
 * Names one of the locales the product ships in another language.
 *
 * @param locale - The locale to name.
 * @param displayLocale - The language the name is written in.
 * @returns The name of the locale.
 */
export function localeName(locale: ZavorthLocale, displayLocale: ZavorthLocale): string {
  const named = localeDisplayName(locale, displayLocale);
  return named || LOCALE_DESCRIPTORS[locale].englishName;
}
