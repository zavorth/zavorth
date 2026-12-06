import { ENGLISH_DICTIONARY, mergeDictionary, type LocaleDictionary } from '../dictionary';
import type { ZavorthLocale } from '../locales';

type LocaleModuleLoader = () => Promise<LocaleDictionary>;

const LOADERS: Readonly<Record<Exclude<ZavorthLocale, 'en'>, LocaleModuleLoader>> = {
  af: () => import('./af').then((m) => m.af),
  ar: () => import('./ar').then((m) => m.ar),
  bg: () => import('./bg').then((m) => m.bg),
  bn: () => import('./bn').then((m) => m.bn),
  cs: () => import('./cs').then((m) => m.cs),
  da: () => import('./da').then((m) => m.da),
  de: () => import('./de').then((m) => m.de),
  el: () => import('./el').then((m) => m.el),
  es: () => import('./es').then((m) => m.es),
  fa: () => import('./fa').then((m) => m.fa),
  fi: () => import('./fi').then((m) => m.fi),
  fil: () => import('./fil').then((m) => m.fil),
  fr: () => import('./fr').then((m) => m.fr),
  ga: () => import('./ga').then((m) => m.ga),
  he: () => import('./he').then((m) => m.he),
  hi: () => import('./hi').then((m) => m.hi),
  hu: () => import('./hu').then((m) => m.hu),
  id: () => import('./id').then((m) => m.id),
  it: () => import('./it').then((m) => m.it),
  ja: () => import('./ja').then((m) => m.ja),
  ko: () => import('./ko').then((m) => m.ko),
  ms: () => import('./ms').then((m) => m.ms),
  nl: () => import('./nl').then((m) => m.nl),
  no: () => import('./no').then((m) => m.no),
  pl: () => import('./pl').then((m) => m.pl),
  pt: () => import('./pt').then((m) => m.pt),
  ro: () => import('./ro').then((m) => m.ro),
  ru: () => import('./ru').then((m) => m.ru),
  sk: () => import('./sk').then((m) => m.sk),
  sv: () => import('./sv').then((m) => m.sv),
  th: () => import('./th').then((m) => m.th),
  tr: () => import('./tr').then((m) => m.tr),
  uk: () => import('./uk').then((m) => m.uk),
  vi: () => import('./vi').then((m) => m.vi),
  zh: () => import('./zh').then((m) => m.zh),
  'zh-hant': () => import('./zh-hant').then((m) => m.zhHant),
};

const loadedCache = new Map<ZavorthLocale, LocaleDictionary>([['en', ENGLISH_DICTIONARY]]);
const inflight = new Map<ZavorthLocale, Promise<LocaleDictionary>>();

/** Returns the already-loaded dictionary for a locale, or English synchronously while loading. */
export function getLoadedLocaleDictionary(locale: ZavorthLocale): LocaleDictionary {
  return loadedCache.get(locale) ?? ENGLISH_DICTIONARY;
}

/** Dynamically imports and caches only the requested locale dictionary chunk. */
export async function loadLocaleDictionary(locale: ZavorthLocale): Promise<LocaleDictionary> {
  const cached = loadedCache.get(locale);
  if (cached) return cached;

  const existing = inflight.get(locale);
  if (existing) return existing;

  const loader = locale === 'en' ? null : LOADERS[locale];
  if (!loader) return ENGLISH_DICTIONARY;

  const promise = loader()
    .then((raw) => {
      const merged = mergeDictionary(ENGLISH_DICTIONARY, raw);
      loadedCache.set(locale, merged);
      return merged;
    })
    .catch(() => ENGLISH_DICTIONARY)
    .finally(() => {
      inflight.delete(locale);
    });

  inflight.set(locale, promise);
  return promise;
}
