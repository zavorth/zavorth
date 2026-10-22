import { LOCALE_ENDONYMS, SUPPORTED_LOCALES, type SupportedLocale } from '@zavorth/shared/i18n'

import type { BundledLocale, Locale } from './types'

export const DEFAULT_LOCALE: Locale = 'en'

const ENGLISH_NAMES: Record<SupportedLocale, string> = {
  en: 'English',
  pt: 'Portuguese',
  es: 'Spanish',
  zh: 'Simplified Chinese',
  'zh-hant': 'Traditional Chinese',
  ja: 'Japanese',
  de: 'German',
  fr: 'French',
  ru: 'Russian',
  ko: 'Korean',
  it: 'Italian',
  ar: 'Arabic',
  tr: 'Turkish',
  uk: 'Ukrainian',
  af: 'Afrikaans',
  ga: 'Irish',
  hu: 'Hungarian',
  bg: 'Bulgarian',
  cs: 'Czech',
  da: 'Danish',
  fi: 'Finnish',
  he: 'Hebrew',
  hi: 'Hindi',
  id: 'Indonesian',
  ms: 'Malay',
  nl: 'Dutch',
  no: 'Norwegian',
  phi: 'Filipino',
  pl: 'Polish',
  ro: 'Romanian',
  sk: 'Slovak',
  sv: 'Swedish',
  th: 'Thai',
  vi: 'Vietnamese',
  bn: 'Bengali',
  el: 'Greek',
  fa: 'Persian'
}

export const LOCALE_OPTIONS = SUPPORTED_LOCALES.map(id => ({
  id,
  name: LOCALE_ENDONYMS[id] ?? id,
  englishName: ENGLISH_NAMES[id] ?? id,
  configValue: id
})) as readonly { configValue: string; englishName: string; id: Locale; name: string }[]

export const LOCALE_META: Record<Locale, { name: string; englishName: string }> = Object.fromEntries(
  LOCALE_OPTIONS.map(locale => [locale.id, { name: locale.name, englishName: locale.englishName }])
) as Record<Locale, { name: string; englishName: string }>

/**
 * Standard ECMAScript BCP-47 locale parser without rigid keyword heuristics.
 * Correctly resolves OS and runtime tags such as 'pt-BR' -> 'pt', 'zh-TW' -> 'zh-hant', etc.
 */
export function parseBcp47Locale(tag: string | null | undefined): Locale | null {
  if (!tag || typeof tag !== 'string') {
    return null
  }

  const clean = tag.trim().replace('_', '-')
  if (!clean) {
    return null
  }

  try {
    const parsed = new Intl.Locale(clean)
    const language = parsed.language.toLowerCase()

    if (language === 'zh') {
      const script = parsed.script?.toLowerCase()
      const region = parsed.region?.toUpperCase()
      if (script === 'hant' || (region && ['TW', 'HK', 'MO'].includes(region))) {
        return 'zh-hant'
      }
      return 'zh'
    }

    if (language === 'fil' || language === 'tl') {
      return 'phi'
    }

    if ((SUPPORTED_LOCALES as readonly string[]).includes(language)) {
      return language as Locale
    }

    return null
  } catch {
    const base = clean.split('-')[0]?.toLowerCase()
    if (base && (SUPPORTED_LOCALES as readonly string[]).includes(base)) {
      return base as Locale
    }
    return null
  }
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value)
}

export function normalizeLocale(value: unknown): Locale {
  if (typeof value !== 'string') {
    return DEFAULT_LOCALE
  }

  return parseBcp47Locale(value) ?? DEFAULT_LOCALE
}

export function isSupportedLocaleValue(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false
  }

  return parseBcp47Locale(value) != null
}

export function osPreferredLocale(tag: string | null | undefined): Locale | null {
  return parseBcp47Locale(tag)
}

/** An explicit choice must win even when it differs from the OS language. */
export function resolveInitialLocale(saved: string | null | undefined, osLocale: string | null | undefined): Locale {
  if (isSupportedLocaleValue(saved)) {
    return normalizeLocale(saved)
  }

  return osPreferredLocale(osLocale) ?? DEFAULT_LOCALE
}

export function localeConfigValue(locale: Locale): string {
  return LOCALE_OPTIONS.find(item => item.id === locale)?.configValue ?? DEFAULT_LOCALE
}

export const BUNDLED_LOCALES: readonly BundledLocale[] = [
  'en',
  'pt',
  'es',
  'zh',
  'zh-hant',
  'ja',
  'ar',
  'ru',
  'de',
  'fr',
  'it',
  'ko'
]

export function isBundledLocale(value: unknown): value is BundledLocale {
  return typeof value === 'string' && (BUNDLED_LOCALES as readonly string[]).includes(value as BundledLocale)
}

const DYNAMIC_TAG_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,8}){0,2}$/

/** Accept any well-formed language tag for on-demand resolution (37+ locales
 *  via backend AI synthesis). Unknown or malformed tags fall back to English —
 *  the language is never forced, just resolved. */
export function normalizeDynamicTag(value: unknown): Locale {
  if (typeof value !== 'string') {
    return DEFAULT_LOCALE
  }

  const tag = value.trim().toLowerCase().replaceAll('_', '-')

  if (!tag || !DYNAMIC_TAG_PATTERN.test(tag)) {
    return DEFAULT_LOCALE
  }

  return tag
}
