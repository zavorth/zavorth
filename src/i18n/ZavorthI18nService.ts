import type {
  LocaleNamespace,
  SupportedLocale,
  I18nRuntime,
  TranslationOptions,
  LocaleSource,
} from './types.js';
import { DEFAULT_LOCALE, NAMESPACE_LIST } from './types.js';

import { resolveLocale, normalizeLocale } from './localeDetector.js';
import { interpolate } from './interpolation.js';
import type { ZavorthLocalizationService } from './localization/ZavorthLocalizationService.js';
import { SUPPORTED_LOCALES } from './localization/localeContracts.js';
import {
  createLegacyAwareLocalizationService,
  getLegacyEnglishNamespaces,
} from './localization/legacySupport.js';
import { applyPersistedSectionOverlay } from './localization/persistedSectionOverlay.js';
import { logger } from '../logger.js';

const BASE: SupportedLocale = DEFAULT_LOCALE;

/**
 * Compatibility facade over the unified localization system.
 *
 * All `<namespace>.<dotted.path>` lookups previously served by the YAML/JSON
 * catalogs under src/i18n/locales now resolve through
 * ZavorthLocalizationService (migrated legacy sections layered onto the typed
 * builtin catalogs). The public surface (t/setLocale/getLocale/…) is preserved
 * verbatim for existing consumers; locale tags follow the canonical registry
 * policy (short lowercase tags, aliases resolved at lookup time).
 */
export class ZavorthI18nService {
  private locale: SupportedLocale = BASE;
  private readonly localization: ZavorthLocalizationService;
  private readonly overlayOptions: { storageDir?: string };

  constructor(runtime: I18nRuntime = {}) {
    this.localization = createLegacyAwareLocalizationService();
    this.locale = normalizeLocale(
      runtime.config?.zavorthLocale || runtime.locale,
    );
    this.overlayOptions = {};
    this.applyPersistedTranslations(this.locale);
  }

  setLocale(locale: string): void {
    this.locale = normalizeLocale(locale);
    this.applyPersistedTranslations(this.locale);
  }

  /**
   * Layers the sections the translation pipeline persisted for this locale
   * over the repository catalog. Catalog copy always wins; the persisted
   * translation only fills the paths the locale does not carry yet.
   */
  private applyPersistedTranslations(locale: string): void {
    try {
      applyPersistedSectionOverlay(this.localization, locale, this.overlayOptions);
    } catch (error) { logger.debug('A missing or unreadable overlay degrades to the repository catalog.', error); }
  }

  getLocale(): SupportedLocale {
    return this.locale;
  }

  resolveFromSource(source: LocaleSource): SupportedLocale {
    return resolveLocale(source, this.locale);
  }

  t(key: string, options: TranslationOptions = {}): string {
    const dotIndex = key.indexOf('.');
    if (dotIndex === -1) {
      const resolved = options.fallback ?? key;
      return options.vars ? interpolate(resolved, options.vars) : resolved;
    }

    const requestedTag = this.toResolutionTag(
      options.locale ? normalizeLocale(options.locale) : this.locale,
    );
    const value = this.resolveLocalizedKey(key, requestedTag);
    const resolved = value ?? options.fallback ?? key;
    return options.vars ? interpolate(resolved, options.vars) : resolved;
  }

  public getNamespaceSection(namespace: string, locale?: string): Record<string, string> | null {
    const tag = this.toResolutionTag(locale ? normalizeLocale(locale) : this.locale);
    const catalog = this.localization.getCatalog(tag) as unknown as Record<string, unknown>;
    const section = catalog[namespace];
    return section && typeof section === 'object' ? (section as Record<string, string>) : null;
  }

  catalogFor<T extends Record<string, string>>(
    namespace: LocaleNamespace,
    keys: (keyof T)[],
    locale?: string,
  ): T {
    const result: Record<string, string> = {};
    for (const k of keys) {
      const s = String(k);
      result[s] = this.t(`${namespace}.${s}`, locale ? { locale } : {});
    }
    return result as T;
  }

  has(key: string): boolean {
    const dotIndex = key.indexOf('.');
    if (dotIndex === -1) return false;
    return this.resolveLocalizedKey(key, this.toResolutionTag(this.locale)) !== undefined;
  }

  getAvailableLocales(): SupportedLocale[] {
    return [...SUPPORTED_LOCALES];
  }

  getLocalizationService(): ZavorthLocalizationService {
    return this.localization;
  }

  getLoadedNamespaces(): LocaleNamespace[] {
    const englishNamespaces = getLegacyEnglishNamespaces();
    return NAMESPACE_LIST.filter((ns) => englishNamespaces.includes(ns));
  }

  clearCache(): void {
    // Catalogs live in memory inside the localization service; nothing to evict.
  }

  /**
   * Resolve a dotted `<namespace>.<path>` key with the locale's own data
   * ahead of every English belt: migrated legacy section for the locale →
   * the locale's catalog → English legacy section → English catalog. Each
   * step is a pure single-locale lookup, so a localized overlay always
   * outranks the English legacy fallback it replaces.
   */
  private resolveLocalizedKey(key: string, requestedTag: string): string | undefined {
    const legacyPath = `legacy.${key}`;
    const tags = requestedTag === BASE ? [BASE] : [requestedTag, BASE];
    for (const tag of tags) {
      const legacy = this.localization.resolveInLocale(legacyPath, tag);
      if (legacy) return legacy;
      const overlay = this.localization.resolveInLocale(key, tag);
      if (overlay) return overlay;
    }
    return undefined;
  }

  /** Map a legacy `xx-YY` style tag onto a localization-system catalog key. */
  private toResolutionTag(tag: string): string {
    const normalized = normalizeLocale(tag);
    return this.localization.normalizeLocaleTag(normalized) ?? normalized.toLowerCase();
  }
}

let _instance: ZavorthI18nService | null = null;

export function getI18nService(runtime?: I18nRuntime): ZavorthI18nService {
  if (!_instance) _instance = new ZavorthI18nService(runtime);
  return _instance;
}

export function resetI18nService(): void {
  _instance = null;
}
