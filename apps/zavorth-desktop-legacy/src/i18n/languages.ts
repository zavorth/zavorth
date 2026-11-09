import { LOCALE_ENDONYMS } from '@zavorth/shared/i18n'

import type { BundledLocale, Locale } from './types'

export const DEFAULT_LOCALE: Locale = 'en'

export const LOCALE_OPTIONS = [
  { id: 'en', name: LOCALE_ENDONYMS.en, englishName: 'English', configValue: 'en' },
  { id: 'pt', name: LOCALE_ENDONYMS.pt, englishName: 'Portuguese', configValue: 'pt' },
  { id: 'es', name: LOCALE_ENDONYMS.es, englishName: 'Spanish', configValue: 'es' },
  { id: 'zh', name: LOCALE_ENDONYMS.zh, englishName: 'Simplified Chinese', configValue: 'zh' },
  { id: 'zh-hant', name: LOCALE_ENDONYMS['zh-hant'], englishName: 'Traditional Chinese', configValue: 'zh-hant' },
  { id: 'ja', name: LOCALE_ENDONYMS.ja, englishName: 'Japanese', configValue: 'ja' },
  { id: 'de', name: LOCALE_ENDONYMS.de, englishName: 'German', configValue: 'de' },
  { id: 'fr', name: LOCALE_ENDONYMS.fr, englishName: 'French', configValue: 'fr' },
  { id: 'ru', name: LOCALE_ENDONYMS.ru, englishName: 'Russian', configValue: 'ru' },
  { id: 'ko', name: LOCALE_ENDONYMS.ko, englishName: 'Korean', configValue: 'ko' },
  { id: 'it', name: LOCALE_ENDONYMS.it, englishName: 'Italian', configValue: 'it' },
  { id: 'ar', name: LOCALE_ENDONYMS.ar, englishName: 'Arabic', configValue: 'ar' },
  { id: 'tr', name: LOCALE_ENDONYMS.tr, englishName: 'Turkish', configValue: 'tr' },
  { id: 'uk', name: LOCALE_ENDONYMS.uk, englishName: 'Ukrainian', configValue: 'uk' },
  { id: 'af', name: LOCALE_ENDONYMS.af, englishName: 'Afrikaans', configValue: 'af' },
  { id: 'ga', name: LOCALE_ENDONYMS.ga, englishName: 'Irish', configValue: 'ga' },
  { id: 'hu', name: LOCALE_ENDONYMS.hu, englishName: 'Hungarian', configValue: 'hu' },
  { id: 'bg', name: LOCALE_ENDONYMS.bg, englishName: 'Bulgarian', configValue: 'bg' },
  { id: 'cs', name: LOCALE_ENDONYMS.cs, englishName: 'Czech', configValue: 'cs' },
  { id: 'da', name: LOCALE_ENDONYMS.da, englishName: 'Danish', configValue: 'da' },
  { id: 'fi', name: LOCALE_ENDONYMS.fi, englishName: 'Finnish', configValue: 'fi' },
  { id: 'he', name: LOCALE_ENDONYMS.he, englishName: 'Hebrew', configValue: 'he' },
  { id: 'hi', name: LOCALE_ENDONYMS.hi, englishName: 'Hindi', configValue: 'hi' },
  { id: 'id', name: LOCALE_ENDONYMS.id, englishName: 'Indonesian', configValue: 'id' },
  { id: 'ms', name: LOCALE_ENDONYMS.ms, englishName: 'Malay', configValue: 'ms' },
  { id: 'nl', name: LOCALE_ENDONYMS.nl, englishName: 'Dutch', configValue: 'nl' },
  { id: 'no', name: LOCALE_ENDONYMS.no, englishName: 'Norwegian', configValue: 'no' },
  { id: 'phi', name: LOCALE_ENDONYMS.phi, englishName: 'Filipino', configValue: 'phi' },
  { id: 'pl', name: LOCALE_ENDONYMS.pl, englishName: 'Polish', configValue: 'pl' },
  { id: 'ro', name: LOCALE_ENDONYMS.ro, englishName: 'Romanian', configValue: 'ro' },
  { id: 'sk', name: LOCALE_ENDONYMS.sk, englishName: 'Slovak', configValue: 'sk' },
  { id: 'sv', name: LOCALE_ENDONYMS.sv, englishName: 'Swedish', configValue: 'sv' },
  { id: 'th', name: LOCALE_ENDONYMS.th, englishName: 'Thai', configValue: 'th' },
  { id: 'vi', name: LOCALE_ENDONYMS.vi, englishName: 'Vietnamese', configValue: 'vi' },
  { id: 'bn', name: LOCALE_ENDONYMS.bn, englishName: 'Bengali', configValue: 'bn' },
  { id: 'el', name: LOCALE_ENDONYMS.el, englishName: 'Greek', configValue: 'el' },
  { id: 'fa', name: LOCALE_ENDONYMS.fa, englishName: 'Persian', configValue: 'fa' }
] as const satisfies readonly { configValue: string; englishName: string; id: Locale; name: string }[]

export const BUNDLED_LOCALES: readonly BundledLocale[] = LOCALE_OPTIONS.map(opt => opt.id as BundledLocale)

export const LOCALE_META: Record<Locale, { name: string; englishName: string }> = Object.fromEntries(
  LOCALE_OPTIONS.map(locale => [locale.id, { name: locale.name, englishName: locale.englishName }])
) as Record<Locale, { name: string; englishName: string }>

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && LOCALE_OPTIONS.some(locale => locale.id === value)
}

export function isBundledLocale(value: unknown): value is BundledLocale {
  return typeof value === 'string' && (BUNDLED_LOCALES as readonly string[]).includes(value)
}

/**
 * Agnostic Locale Parser using standard ECMAScript Intl.Locale.
 * Decodes any OS or browser locale format (Windows, Linux, macOS, POSIX):
 * - Strips POSIX encoding tags (.UTF-8, @euro)
 * - Normalizes delimiters (_ and -)
 * - Resolves script and region rules (e.g. zh-TW/zh-HK -> zh-hant, zh-CN -> zh, fil/tl -> phi, nb/nn -> no)
 * - Dynamically matches natural language names using Intl.DisplayNames and canonical options
 */
export function parseLocaleTag(input: unknown): Locale | null {
  if (typeof input !== 'string') {
    return null
  }

  const raw = input.trim()
  if (!raw) {
    return null
  }

  const lower = raw.toLowerCase()

  // 1. Exact match on supported tags
  if (isLocale(lower)) {
    return lower
  }

  // 2. Check natural language names (e.g. "Deutsch", "Português", "Spanish", "Русский")
  for (const option of LOCALE_OPTIONS) {
    if (
      (option.englishName && option.englishName.toLowerCase() === lower) ||
      (option.name && option.name.toLowerCase() === lower) ||
      option.id === lower
    ) {
      return option.id
    }
  }

  // 3. Clean POSIX modifiers, charsets (.UTF-8, @euro) and normalize delimiters
  const clean = raw.replace(/\..*$/, '').replace(/@.*$/, '').replaceAll('_', '-')

  try {
    const loc = new Intl.Locale(clean)
    const lang = loc.language.toLowerCase()
    const script = loc.script ? loc.script.toLowerCase() : ''
    const region = loc.region ? loc.region.toLowerCase() : ''

    // Chinese script / regional variants resolution
    if (lang === 'zh') {
      if (script === 'hant' || ['tw', 'hk', 'mo'].includes(region)) {
        return 'zh-hant'
      }
      return 'zh'
    }

    // Standard ISO/BCP47 normalization aliases
    if (lang === 'fil' || lang === 'tl') {
      return 'phi'
    }
    if (lang === 'nb' || lang === 'nn') {
      return 'no'
    }

    if (isLocale(lang)) {
      return lang
    }
  } catch {
    // Irregular input: extract primary 2-3 letter ISO prefix
    const match = clean.match(/^([a-zA-Z]{2,3})/i)
    if (match) {
      const prefix = match[1].toLowerCase()
      if (isLocale(prefix)) {
        return prefix
      }
    }
  }

  return null
}

export function normalizeLocale(value: unknown): Locale {
  return parseLocaleTag(value) ?? DEFAULT_LOCALE
}

export function isSupportedLocaleValue(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false
  }
  return parseLocaleTag(value) !== null
}

export function osPreferredLocale(tag: string | null | undefined): Locale | null {
  return parseLocaleTag(tag)
}

export function resolveInitialLocale(saved: string | null | undefined, osLocale: string | null | undefined): Locale {
  if (isSupportedLocaleValue(saved)) {
    return normalizeLocale(saved)
  }

  return osPreferredLocale(osLocale) ?? DEFAULT_LOCALE
}

export function localeConfigValue(locale: Locale): string {
  return LOCALE_OPTIONS.find(item => item.id === locale)?.configValue ?? DEFAULT_LOCALE
}

const DYNAMIC_TAG_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,8}){0,2}$/

export function normalizeDynamicTag(value: unknown): Locale {
  if (typeof value !== 'string') {
    return DEFAULT_LOCALE
  }

  const parsed = parseLocaleTag(value)
  if (parsed) {
    return parsed
  }

  const tag = value.trim().toLowerCase().replaceAll('_', '-')
  if (!tag || !DYNAMIC_TAG_PATTERN.test(tag)) {
    return DEFAULT_LOCALE
  }

  return tag
}
