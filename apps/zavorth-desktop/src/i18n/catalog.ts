import { ar } from './ar'
import { de } from './de'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { it } from './it'
import { ja } from './ja'
import { ko } from './ko'
import { pt } from './pt'
import { ru } from './ru'
import type { BundledLocale, Locale, Translations } from './types'
import { zh } from './zh'
import { zhHant } from './zh-hant'

export const TRANSLATIONS: Record<BundledLocale, Translations> = {
  en,
  zh,
  'zh-hant': zhHant,
  ja,
  ar,
  ru,
  pt,
  es,
  de,
  fr,
  it,
  ko
}

const BUNDLED_SET = new Set<string>([
  'en',
  'zh',
  'zh-hant',
  'ja',
  'ar',
  'ru',
  'pt',
  'es',
  'de',
  'fr',
  'it',
  'ko'
])

function isBundledTag(tag: string): tag is BundledLocale {
  return BUNDLED_SET.has(tag)
}

/** Bundled tree for any tag. Dynamic (non-bundled) tags resolve to English —
 *  the remote overlay carries their translated strings. */
export function bundledTranslations(tag: Locale): Translations {
  return isBundledTag(tag) ? TRANSLATIONS[tag] : TRANSLATIONS.en
}
