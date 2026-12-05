import { mergeDictionary, type LocaleDictionary } from '../dictionary';
import type { ZavorthLocale } from '../locales';
import { af } from './af';
import { ar } from './ar';
import { bg } from './bg';
import { bn } from './bn';
import { cs } from './cs';
import { da } from './da';
import { de } from './de';
import { el } from './el';
import { en } from './en';
import { es } from './es';
import { fa } from './fa';
import { fi } from './fi';
import { fil } from './fil';
import { fr } from './fr';
import { ga } from './ga';
import { he } from './he';
import { hi } from './hi';
import { hu } from './hu';
import { id } from './id';
import { it } from './it';
import { ja } from './ja';
import { ko } from './ko';
import { ms } from './ms';
import { nl } from './nl';
import { no } from './no';
import { pl } from './pl';
import { pt } from './pt';
import { ro } from './ro';
import { ru } from './ru';
import { sk } from './sk';
import { sv } from './sv';
import { th } from './th';
import { tr } from './tr';
import { uk } from './uk';
import { vi } from './vi';
import { zh } from './zh';
import { zhHant } from './zh-hant';

/**
 * Every locale catalogue exactly as the locale declares it, before English
 * fills any gap. Runtime rendering uses `DICTIONARIES`; completeness tests use
 * this map so a missing translation cannot hide behind the fallback.
 */
export const RAW_DICTIONARIES: Readonly<Record<ZavorthLocale, LocaleDictionary>> = {
  af,
  ar,
  bg,
  bn,
  cs,
  da,
  de,
  el,
  en,
  es,
  fa,
  fi,
  fil,
  fr,
  ga,
  he,
  hi,
  hu,
  id,
  it,
  ja,
  ko,
  ms,
  nl,
  no,
  pl,
  pt,
  ro,
  ru,
  sk,
  sv,
  th,
  tr,
  uk,
  vi,
  zh,
  'zh-hant': zhHant,
};

/**
 * Every locale catalogue, keyed by locale and completed with the English
 * fallback. A locale that is not in this map does not exist as far as the
 * product is concerned.
 */
export const DICTIONARIES: Readonly<Record<ZavorthLocale, LocaleDictionary>> =
  Object.fromEntries(
    (Object.keys(RAW_DICTIONARIES) as ZavorthLocale[]).map((locale) => [
      locale,
      locale === 'en'
        ? en
        : mergeDictionary(en, RAW_DICTIONARIES[locale]),
    ]),
  ) as Record<ZavorthLocale, LocaleDictionary>;
