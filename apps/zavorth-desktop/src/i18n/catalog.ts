import { ar } from './ar'
import { en } from './en'
import { ja } from './ja'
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
  ru
}

function isBundledTag(tag: string): tag is BundledLocale {
  return tag === 'en' || tag === 'zh' || tag === 'zh-hant' || tag === 'ja' || tag === 'ar' || tag === 'ru'
}

/** Bundled tree for any tag. Dynamic (non-bundled) tags resolve to English —
 *  the remote overlay carries their translated strings. */
export function bundledTranslations(tag: Locale): Translations {
  return isBundledTag(tag) ? TRANSLATIONS[tag] : TRANSLATIONS.en
}
