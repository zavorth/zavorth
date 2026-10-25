import { LOCALE_ENDONYMS } from '@zavorth/shared/i18n'

import { normalize } from '@/lib/text'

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

export const LOCALE_META: Record<Locale, { name: string; englishName: string }> = Object.fromEntries(
  LOCALE_OPTIONS.map(locale => [locale.id, { name: locale.name, englishName: locale.englishName }])
) as Record<Locale, { name: string; englishName: string }>

const LOCALE_ALIASES: Record<string, Locale> = {
  en: 'en',
  'en-us': 'en',
  en_us: 'en',
  'en-gb': 'en',
  en_gb: 'en',
  'en-ca': 'en',
  'en-au': 'en',
  english: 'en',
  americano: 'en',
  ingles: 'en',

  pt: 'pt',
  'pt-br': 'pt',
  pt_br: 'pt',
  'pt-pt': 'pt',
  pt_pt: 'pt',
  portuguese: 'pt',
  portugues: 'pt',
  brasileiro: 'pt',

  es: 'es',
  'es-es': 'es',
  es_es: 'es',
  'es-mx': 'es',
  es_mx: 'es',
  'es-ar': 'es',
  'es-419': 'es',
  spanish: 'es',
  espanol: 'es',

  zh: 'zh',
  'zh-cn': 'zh',
  zh_cn: 'zh',
  'zh-sg': 'zh',
  'zh-hans': 'zh',
  zh_hans: 'zh',
  'zh-hans-cn': 'zh',
  zh_hans_cn: 'zh',
  chinese: 'zh',
  'simplified chinese': 'zh',
  中文: 'zh',
  简体中文: 'zh',

  'zh-tw': 'zh-hant',
  zh_tw: 'zh-hant',
  'zh-hk': 'zh-hant',
  zh_hk: 'zh-hant',
  'zh-mo': 'zh-hant',
  zh_mo: 'zh-hant',
  'zh-hant': 'zh-hant',
  zh_hant: 'zh-hant',
  'zh-hant-tw': 'zh-hant',
  zh_hant_tw: 'zh-hant',
  'zh-hant-hk': 'zh-hant',
  zh_hant_hk: 'zh-hant',
  'traditional chinese': 'zh-hant',
  繁體中文: 'zh-hant',

  ja: 'ja',
  'ja-jp': 'ja',
  ja_jp: 'ja',
  japanese: 'ja',
  日本語: 'ja',

  de: 'de',
  'de-de': 'de',
  de_de: 'de',
  'de-at': 'de',
  'de-ch': 'de',
  german: 'de',
  deutsch: 'de',

  fr: 'fr',
  'fr-fr': 'fr',
  fr_fr: 'fr',
  'fr-ca': 'fr',
  french: 'fr',
  francais: 'fr',

  ru: 'ru',
  'ru-ru': 'ru',
  ru_ru: 'ru',
  'ru-by': 'ru',
  'ru-kz': 'ru',
  russian: 'ru',
  русский: 'ru',

  ko: 'ko',
  'ko-kr': 'ko',
  ko_kr: 'ko',
  korean: 'ko',
  한국어: 'ko',

  it: 'it',
  'it-it': 'it',
  it_it: 'it',
  italian: 'it',
  italiano: 'it',

  ar: 'ar',
  'ar-sa': 'ar',
  ar_sa: 'ar',
  'ar-ae': 'ar',
  'ar-eg': 'ar',
  arabic: 'ar',
  العربية: 'ar',

  tr: 'tr',
  'tr-tr': 'tr',
  turkish: 'tr',
  türkçe: 'tr',

  uk: 'uk',
  'uk-ua': 'uk',
  ukrainian: 'uk',
  українська: 'uk',

  af: 'af',
  'af-za': 'af',
  afrikaans: 'af',

  ga: 'ga',
  'ga-ie': 'ga',
  irish: 'ga',
  gaeilge: 'ga',

  hu: 'hu',
  'hu-hu': 'hu',
  hungarian: 'hu',
  magyar: 'hu',

  bg: 'bg',
  'bg-bg': 'bg',
  bulgarian: 'bg',
  български: 'bg',

  cs: 'cs',
  'cs-cz': 'cs',
  czech: 'cs',
  čeština: 'cs',

  da: 'da',
  'da-dk': 'da',
  danish: 'da',
  dansk: 'da',

  fi: 'fi',
  'fi-fi': 'fi',
  finnish: 'fi',
  suomi: 'fi',

  he: 'he',
  'he-il': 'he',
  hebrew: 'he',
  עברית: 'he',

  hi: 'hi',
  'hi-in': 'hi',
  hindi: 'hi',
  हिन्दी: 'hi',

  id: 'id',
  'id-id': 'id',
  indonesian: 'id',
  'bahasa indonesia': 'id',

  ms: 'ms',
  'ms-my': 'ms',
  malay: 'ms',
  'bahasa melayu': 'ms',

  nl: 'nl',
  'nl-nl': 'nl',
  dutch: 'nl',
  nederlands: 'nl',

  no: 'no',
  'no-no': 'no',
  'nb-no': 'no',
  'nn-no': 'no',
  norwegian: 'no',
  norsk: 'no',

  phi: 'phi',
  'fil-ph': 'phi',
  fil: 'phi',
  tl: 'phi',
  filipino: 'phi',
  tagalog: 'phi',

  pl: 'pl',
  'pl-pl': 'pl',
  polish: 'pl',
  polski: 'pl',

  ro: 'ro',
  'ro-ro': 'ro',
  romanian: 'ro',
  română: 'ro',

  sk: 'sk',
  'sk-sk': 'sk',
  slovak: 'sk',
  slovenčina: 'sk',

  sv: 'sv',
  'sv-se': 'sv',
  swedish: 'sv',
  svenska: 'sv',

  th: 'th',
  'th-th': 'th',
  thai: 'th',
  ไทย: 'th',

  vi: 'vi',
  'vi-vn': 'vi',
  vietnamese: 'vi',
  'tiếng việt': 'vi',

  bn: 'bn',
  'bn-bd': 'bn',
  bengali: 'bn',
  বাংলা: 'bn',

  el: 'el',
  'el-gr': 'el',
  greek: 'el',
  ελληνικά: 'el',

  fa: 'fa',
  'fa-ir': 'fa',
  persian: 'fa',
  farsi: 'fa',
  فارسی: 'fa'
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && LOCALE_OPTIONS.some(locale => locale.id === value)
}

export function normalizeLocale(value: unknown): Locale {
  if (typeof value !== 'string') {
    return DEFAULT_LOCALE
  }

  const key = normalize(value)
  return LOCALE_ALIASES[key] ?? LOCALE_ALIASES[key.replaceAll('_', '-')] ?? DEFAULT_LOCALE
}

export function isSupportedLocaleValue(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false
  }

  const key = normalize(value)
  return LOCALE_ALIASES[key] != null || LOCALE_ALIASES[key.replaceAll('_', '-')] != null
}

export function osPreferredLocale(tag: string | null | undefined): Locale | null {
  if (!tag) {
    return null
  }

  const exact = LOCALE_ALIASES[normalize(tag)]

  if (exact) {
    return exact
  }

  const base = tag.split(/[-_]/)[0]

  return (base && LOCALE_ALIASES[normalize(base)]) || null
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

export const BUNDLED_LOCALES: readonly BundledLocale[] = [
  'en',
  'zh',
  'zh-hant',
  'ja',
  'ar',
  'ru',
  'de',
  'pt',
  'es',
  'fr',
  'it',
  'ko'
]

export function isBundledLocale(value: unknown): value is BundledLocale {
  return typeof value === 'string' && (BUNDLED_LOCALES as readonly string[]).includes(value)
}

const DYNAMIC_TAG_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,8}){0,2}$/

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
