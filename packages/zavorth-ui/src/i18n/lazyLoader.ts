import { ENGLISH_DICTIONARY, mergeDictionary, type LocaleDictionary } from './dictionary';
import { DICTIONARIES } from './dictionaries';
import type { ZavorthLocale } from './locales';

type LocaleModuleLoader = () => Promise<LocaleDictionary>;

const LOADERS: Readonly<Record<Exclude<ZavorthLocale, 'en'>, LocaleModuleLoader>> = {
  af: () => import('./dictionaries/af').then((m) => m.af),
  ar: () => import('./dictionaries/ar').then((m) => m.ar),
  bg: () => import('./dictionaries/bg').then((m) => m.bg),
  bn: () => import('./dictionaries/bn').then((m) => m.bn),
  cs: () => import('./dictionaries/cs').then((m) => m.cs),
  da: () => import('./dictionaries/da').then((m) => m.da),
  de: () => import('./dictionaries/de').then((m) => m.de),
  el: () => import('./dictionaries/el').then((m) => m.el),
  es: () => import('./dictionaries/es').then((m) => m.es),
  fa: () => import('./dictionaries/fa').then((m) => m.fa),
  fi: () => import('./dictionaries/fi').then((m) => m.fi),
  fil: () => import('./dictionaries/fil').then((m) => m.fil),
  fr: () => import('./dictionaries/fr').then((m) => m.fr),
  ga: () => import('./dictionaries/ga').then((m) => m.ga),
  he: () => import('./dictionaries/he').then((m) => m.he),
  hi: () => import('./dictionaries/hi').then((m) => m.hi),
  hu: () => import('./dictionaries/hu').then((m) => m.hu),
  id: () => import('./dictionaries/id').then((m) => m.id),
  it: () => import('./dictionaries/it').then((m) => m.it),
  ja: () => import('./dictionaries/ja').then((m) => m.ja),
  ko: () => import('./dictionaries/ko').then((m) => m.ko),
  ms: () => import('./dictionaries/ms').then((m) => m.ms),
  nl: () => import('./dictionaries/nl').then((m) => m.nl),
  no: () => import('./dictionaries/no').then((m) => m.no),
  pl: () => import('./dictionaries/pl').then((m) => m.pl),
  pt: () => import('./dictionaries/pt').then((m) => m.pt),
  ro: () => import('./dictionaries/ro').then((m) => m.ro),
  ru: () => import('./dictionaries/ru').then((m) => m.ru),
  sk: () => import('./dictionaries/sk').then((m) => m.sk),
  sv: () => import('./dictionaries/sv').then((m) => m.sv),
  th: () => import('./dictionaries/th').then((m) => m.th),
  tr: () => import('./dictionaries/tr').then((m) => m.tr),
  uk: () => import('./dictionaries/uk').then((m) => m.uk),
  vi: () => import('./dictionaries/vi').then((m) => m.vi),
  zh: () => import('./dictionaries/zh').then((m) => m.zh),
  'zh-hant': () => import('./dictionaries/zh-hant').then((m) => m.zhHant),
};

const loadedCache = new Map<ZavorthLocale, LocaleDictionary>(
  (Object.entries(DICTIONARIES) as Array<[ZavorthLocale, LocaleDictionary]>),
);
const inflight = new Map<ZavorthLocale, Promise<LocaleDictionary>>();

/** Returns the already-loaded dictionary for a locale, or English synchronously while loading. */
export function getLoadedLocaleDictionary(locale: ZavorthLocale): LocaleDictionary {
  return loadedCache.get(locale) ?? DICTIONARIES[locale] ?? ENGLISH_DICTIONARY;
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
