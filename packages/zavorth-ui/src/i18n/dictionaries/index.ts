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
 * Every locale catalogue, keyed by locale.
 *
 * The map is the single place that knows which locales exist. A locale that
 * is not in this map does not exist as far as the product is concerned.
 */
export const DICTIONARIES: Readonly<Record<ZavorthLocale, LocaleDictionary>> = {
  af: mergeDictionary(en, af),
  ar: mergeDictionary(en, ar),
  bg: mergeDictionary(en, bg),
  bn: mergeDictionary(en, bn),
  cs: mergeDictionary(en, cs),
  da: mergeDictionary(en, da),
  de: mergeDictionary(en, de),
  el: mergeDictionary(en, el),
  en,
  es: mergeDictionary(en, es),
  fa: mergeDictionary(en, fa),
  fi: mergeDictionary(en, fi),
  fil: mergeDictionary(en, fil),
  fr: mergeDictionary(en, fr),
  ga: mergeDictionary(en, ga),
  he: mergeDictionary(en, he),
  hi: mergeDictionary(en, hi),
  hu: mergeDictionary(en, hu),
  id: mergeDictionary(en, id),
  it: mergeDictionary(en, it),
  ja: mergeDictionary(en, ja),
  ko: mergeDictionary(en, ko),
  ms: mergeDictionary(en, ms),
  nl: mergeDictionary(en, nl),
  no: mergeDictionary(en, no),
  pl: mergeDictionary(en, pl),
  pt: mergeDictionary(en, pt),
  ro: mergeDictionary(en, ro),
  ru: mergeDictionary(en, ru),
  sk: mergeDictionary(en, sk),
  sv: mergeDictionary(en, sv),
  th: mergeDictionary(en, th),
  tr: mergeDictionary(en, tr),
  uk: mergeDictionary(en, uk),
  vi: mergeDictionary(en, vi),
  zh: mergeDictionary(en, zh),
  'zh-hant': mergeDictionary(en, zhHant),
  'preview.askShort': 'Ask',
  'composer.pasteAsText': 'Paste as plain text',
};
