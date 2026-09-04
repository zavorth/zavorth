import { shellDictionaryEn, type ShellDictionaryKey } from './en.js';
import { shellDictionaryPtBr } from './pt-BR.js';
import type { I18nPort } from '../ports.js';
import { BUILTIN_CATALOGS, ENGLISH_CATALOG } from '../../../../../src/services/localization/catalogs/index.js';
import type { LocalizationCatalog } from '../../../../../src/services/localization/localeContracts.js';
import { ZavorthLocalizationService } from '../../../../../src/services/localization/ZavorthLocalizationService.js';

export type ShellDictionary = Record<string, string>;

const localization = new ZavorthLocalizationService();

function nestFlatDictionary(flat: ShellDictionary): Record<string, unknown> {
  const nested: Record<string, unknown> = {};
  for (const [dotted, value] of Object.entries(flat)) {
    const segments = dotted.split('.');
    let node: Record<string, unknown> = nested;
    for (let index = 0; index < segments.length - 1; index += 1) {
      const segment = segments[index] ?? '';
      const child = node[segment];
      const next: Record<string, unknown> =
        child && typeof child === 'object' ? (child as Record<string, unknown>) : {};
      node[segment] = next;
      node = next;
    }
    node[segments[segments.length - 1] ?? ''] = value;
  }
  return nested;
}

function shellCatalogOver(base: LocalizationCatalog, flat: ShellDictionary): LocalizationCatalog {
  return { ...base, ...nestFlatDictionary(flat) } as LocalizationCatalog;
}

localization.registerDynamicCatalog('en', shellCatalogOver(ENGLISH_CATALOG, shellDictionaryEn));
localization.registerDynamicCatalog(
  'pt-BR',
  shellCatalogOver(BUILTIN_CATALOGS['pt'] ?? ENGLISH_CATALOG, shellDictionaryPtBr),
);
localization.registerDynamicCatalog(
  'pt',
  shellCatalogOver(BUILTIN_CATALOGS['pt'] ?? ENGLISH_CATALOG, shellDictionaryPtBr),
);

function normalizeTag(tag: string | null | undefined): string {
  if (!tag) return 'en';
  const normalized = localization.normalizeLocaleTag(tag);
  if (normalized) return normalized;
  return tag.toLowerCase().replace(/_/g, '-').trim() || 'en';
}

const registeredPrefixes = new Set<string>(['en', 'pt', 'pt-br']);

/**
 * Registers a dictionary for any present or future language. Flat dotted
 * keys are nested and layered over the matching builtin core catalog (or
 * English), so partial translations fall back per key through the central
 * Zavorth localization chain instead of a shell-only allowlist.
 */
export function registerShellDictionary(localeTag: string, dictionary: ShellDictionary): void {
  const normalized = localeTag.toLowerCase().replace(/_/g, '-').trim();
  if (!normalized) return;
  const baseTag = localization.normalizeLocaleTag(normalized) ?? normalized.split('-')[0] ?? 'en';
  const base = BUILTIN_CATALOGS[baseTag as keyof typeof BUILTIN_CATALOGS] ?? ENGLISH_CATALOG;
  const catalog = shellCatalogOver(base, dictionary);
  localization.registerDynamicCatalog(normalized, catalog);
  const prefix = normalized.split('-')[0] ?? '';
  if (prefix && prefix !== normalized && !registeredPrefixes.has(prefix)) {
    registeredPrefixes.add(prefix);
    localization.registerDynamicCatalog(prefix, catalog);
  }
}

export function listSupportedShellLocales(): string[] {
  return localization.getAvailableLocales().map((entry) => entry.code);
}

export function detectShellLocaleTag(): string {
  try {
    const stored = window.localStorage?.getItem('zavorth.control.locale');
    if (stored && stored !== 'system') return normalizeTag(stored);
  } catch {
    // Fall through to navigator detection.
  }
  try {
    return normalizeTag(window.navigator?.language ?? 'en');
  } catch {
    return 'en';
  }
}

function englishShellText(key: string): string | null {
  const value = (shellDictionaryEn as Record<string, string>)[key as ShellDictionaryKey];
  return value ?? null;
}

export function translateShellKey(key: string, localeTag?: string | null): string {
  const translated = localization.t(key, {}, normalizeTag(localeTag ?? detectShellLocaleTag()));
  if (translated !== key) return translated;
  return englishShellText(key) ?? key;
}

export function createShellI18nPort(localeTag?: string | null): I18nPort {
  return {
    translate: (key: string, fallback: string): string => {
      const translated = localization.t(key, {}, normalizeTag(localeTag ?? detectShellLocaleTag()));
      if (translated !== key) return translated;
      return englishShellText(key) ?? fallback;
    },
  };
}
