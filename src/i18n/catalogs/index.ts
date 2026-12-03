import type { SupportedLocale, LocalizationCatalog } from '../localization/localeContracts.js';
import { en } from './en.js';
import { pt } from './pt.js';
import { es } from './es.js';
import { zh } from './zh.js';
import { zhHant } from './zh-hant.js';
import { ja } from './ja.js';
import { de } from './de.js';
import { fr } from './fr.js';
import { ru } from './ru.js';
import { ko } from './ko.js';
import { it } from './it.js';
import { ar } from './ar.js';
import { tr } from './tr.js';
import { uk } from './uk.js';
import { af } from './af.js';
import { ga } from './ga.js';
import { hu } from './hu.js';
import { bg } from './bg.js';
import { cs } from './cs.js';
import { da } from './da.js';
import { fi } from './fi.js';
import { he } from './he.js';
import { hi } from './hi.js';
import { id } from './id.js';
import { ms } from './ms.js';
import { nl } from './nl.js';
import { no } from './no.js';
import { phi } from './phi.js';
import { pl } from './pl.js';
import { ro } from './ro.js';
import { sk } from './sk.js';
import { sv } from './sv.js';
import { th } from './th.js';
import { vi } from './vi.js';
import { bn } from './bn.js';
import { el } from './el.js';
import { fa } from './fa.js';

/**
 * Builtin catalogs for the registry locales that ship hand-authored content.
 * The map is Partial by design: a registry locale without a builtin catalog
 * resolves through the English fallback until seeded or AI-translated once at
 * runtime.
 */
export const BUILTIN_CATALOGS: Partial<Record<SupportedLocale, LocalizationCatalog>> = {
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
  fa,
};

/** Guaranteed-non-empty fallback catalog anchoring every resolution chain. */
export const ENGLISH_CATALOG: LocalizationCatalog = en;

export {
  en,
  pt,
  es,
  zh,
  zhHant,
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
  fa,
};
