import { af } from './af'
import { ar } from './ar'
import { bg } from './bg'
import { bn } from './bn'
import { cs } from './cs'
import { da } from './da'
import { de } from './de'
import { el } from './el'
import { en } from './en'
import { es } from './es'
import { fa } from './fa'
import { fi } from './fi'
import { fr } from './fr'
import { ga } from './ga'
import { he } from './he'
import { hi } from './hi'
import { hu } from './hu'
import { id } from './id'
import { it } from './it'
import { ja } from './ja'
import { ko } from './ko'
import { ms } from './ms'
import { nl } from './nl'
import { no } from './no'
import { phi } from './phi'
import { pl } from './pl'
import { pt } from './pt'
import { ro } from './ro'
import { ru } from './ru'
import { sk } from './sk'
import { sv } from './sv'
import { th } from './th'
import { tr } from './tr'
import type { BundledLocale, Locale, Translations } from './types'
import { uk } from './uk'
import { vi } from './vi'
import { zh } from './zh'
import { zhHant } from './zh-hant'

export const TRANSLATIONS: Record<BundledLocale, Translations> = {
  en,
  pt,
  es,
  zh,
  'zh-hant': zhHant,
  ja,
  de,
  fr,
  ru,
  ko,
  it,
  ar,
  tr,
  uk,
  af,
  ga,
  hu,
  bg,
  cs,
  da,
  fi,
  he,
  hi,
  id,
  ms,
  nl,
  no,
  phi,
  pl,
  ro,
  sk,
  sv,
  th,
  vi,
  bn,
  el,
  fa
}

function isBundledTag(tag: string): tag is BundledLocale {
  return tag in TRANSLATIONS
}

/** Bundled tree for any tag. Returns the corresponding locale catalog or falls back to English. */
export function bundledTranslations(tag: Locale): Translations {
  return isBundledTag(tag) ? TRANSLATIONS[tag] : TRANSLATIONS.en
}
