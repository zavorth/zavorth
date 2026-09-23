import {
  controlShellEn as shellDictionaryEn,
  controlShellPt as shellDictionaryPt,
  type ShellDictionaryKey,
} from '../../../../../src/services/localization/catalogs/surface/controlShellStrings.js';
import {
  clearSessionLocale,
  DEFAULT_SESSION_LOCALE_ID,
  getSessionLocale,
  setSessionLocale,
} from '../../../../../src/services/localization/session-locale.js';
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
  'pt',
  shellCatalogOver(BUILTIN_CATALOGS['pt'] ?? ENGLISH_CATALOG, shellDictionaryPt),
);

function normalizeTag(tag: string | null | undefined): string {
  if (!tag) return 'en';
  const normalized = localization.normalizeLocaleTag(tag);
  if (normalized) return normalized;
  return tag.toLowerCase().replace(/_/g, '-').trim() || 'en';
}

const registeredPrefixes = new Set<string>(['en', 'pt']);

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
  // Session override first: ephemeral for this tab session and never written
  // to the persisted zavorth.control.locale preference (Phase 7).
  const sessionOverride = getSessionLocale(DEFAULT_SESSION_LOCALE_ID);
  if (sessionOverride) {
    return normalizeTag(sessionOverride);
  }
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

/**
 * Set the ephemeral session override for this tab session. Only
 * registry-validated locales are accepted; persisted preferences are never
 * touched (Phase 7).
 */
export function setShellSessionLocale(localeTag: string): void {
  const normalized = localization.normalizeLocaleTag(localeTag);
  if (normalized) {
    setSessionLocale(normalized, DEFAULT_SESSION_LOCALE_ID);
  }
}

/** Clear the ephemeral session override (logout / back to persisted detection). */
export function clearShellSessionLocale(): void {
  clearSessionLocale(DEFAULT_SESSION_LOCALE_ID);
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

/**
 * Optional async AI fill (Zavorth on-demand strategy). The sync translate
 * path above always answers instantly (English fallback); when a bridge is
 * installed, misses are additionally sent to the AI in the background and,
 * on arrival, registered like any other dictionary with an optional repaint.
 * The bridge is injected (e.g. backend translate endpoint) so the shell
 * bundle never imports the node LLM runtime. Mirrors
 * ZavorthOnDemandTranslationService: synthesize once, reuse forever.
 */
export interface ShellAiBridge {
  translateText(text: string, targetLocale: string): Promise<string | null>;
}

let aiBridge: ShellAiBridge | null = null;
const aiInflight = new Set<string>();

export function setShellAiBridge(bridge: ShellAiBridge | null): void {
  aiBridge = bridge;
}

export function requestShellAiFill(key: string, localeTag?: string | null, onReady?: () => void): void {
  const bridge = aiBridge;
  if (!bridge) return;
  const tag = normalizeTag(localeTag ?? detectShellLocaleTag());
  if (tag === 'en') return;
  const english = englishShellText(key);
  if (!english) return;
  const settled = localization.t(key, {}, tag);
  if (settled !== key) return;
  const flightKey = `${tag}::${key}`;
  if (aiInflight.has(flightKey)) return;
  aiInflight.add(flightKey);
  void bridge.translateText(english, tag).then((translated) => {
    aiInflight.delete(flightKey);
    if (!translated || !translated.trim()) return;
    registerShellDictionary(tag, { [key]: translated.trim() });
    try {
      onReady?.();
    } catch {
      return;
    }
  }).catch(() => {
    aiInflight.delete(flightKey);
  });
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
