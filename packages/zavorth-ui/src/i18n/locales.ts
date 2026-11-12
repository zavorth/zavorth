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
