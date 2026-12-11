import {
  SUPPORTED_LOCALES,
  RTL_LOCALES,
  LOCALE_ENDONYMS,
  resolveLocaleTag,
  type SupportedLocale,
  type LocalizationCatalog,
} from './localeContracts.js';
import { BUILTIN_CATALOGS, ENGLISH_CATALOG } from '../../i18n/catalogs/index.js';
import { logger } from '../../logger.js';

export interface LocalizationOptions {
  locale?: SupportedLocale;
  fallbackLocale?: SupportedLocale;
  dynamicCatalogs?: Map<string, LocalizationCatalog>;
}

export class ZavorthLocalizationService {
  private currentLocale: SupportedLocale;
  private readonly fallbackLocale: SupportedLocale;
  private readonly dynamicCatalogs: Map<string, LocalizationCatalog>;

  public constructor(options: LocalizationOptions = {}) {
    this.fallbackLocale = options.fallbackLocale || 'en';
    this.dynamicCatalogs = options.dynamicCatalogs || new Map();
    this.currentLocale = options.locale || this.detectSystemLocale();
  }

  public getLocale(): SupportedLocale {
    return this.currentLocale;
  }

  public setLocale(locale: SupportedLocale): void {
    if (this.isSupportedLocale(locale) || this.dynamicCatalogs.has(locale)) {
      this.currentLocale = locale;
    } else {
      this.currentLocale = this.fallbackLocale;
    }
  }

  public registerDynamicCatalog(locale: string, catalog: LocalizationCatalog): void {
    this.dynamicCatalogs.set(locale.toLowerCase(), catalog);
  }

  public getCatalog(locale: string = this.currentLocale): LocalizationCatalog {
    const normalized = locale.toLowerCase();
    if (this.dynamicCatalogs.has(normalized)) {
      return this.dynamicCatalogs.get(normalized)!;
    }
    if (this.isSupportedLocale(normalized)) {
      return BUILTIN_CATALOGS[normalized] ?? ENGLISH_CATALOG;
    }
    return ENGLISH_CATALOG;
  }

  public isRtl(locale: string = this.currentLocale): boolean {
    return RTL_LOCALES.has(locale as SupportedLocale);
  }

  public getEndonym(locale: SupportedLocale): string {
    return LOCALE_ENDONYMS[locale] || locale;
  }

  public getAvailableLocales(): Array<{ code: string; name: string; isRtl: boolean }> {
    const list: Array<{ code: string; name: string; isRtl: boolean }> = SUPPORTED_LOCALES.map((code) => ({
      code,
      name: LOCALE_ENDONYMS[code],
      isRtl: RTL_LOCALES.has(code),
    }));

    for (const [code] of this.dynamicCatalogs.entries()) {
      if (!this.isSupportedLocale(code)) {
        list.push({
          code,
          name: code.toUpperCase(),
          isRtl: RTL_LOCALES.has(code as SupportedLocale),
        });
      }
    }

    return list;
  }

  public t(keyPath: string, params: Record<string, string | number> = {}, overrideLocale?: string): string {
    const targetLocale = overrideLocale || this.currentLocale;
    const catalog = this.getCatalog(targetLocale);
    const fallbackCatalog = ENGLISH_CATALOG;

    const value = this.extractNestedKey(catalog, keyPath) || this.extractNestedKey(fallbackCatalog, keyPath) || keyPath;

    return this.interpolateParams(value, params);
  }

  /**
   * Resolve a key against one locale's own catalog only — no English
   * fallback. Returns null when the locale owns no catalog or the key is
   * absent, so callers compose their own fallback chains.
   */
  public resolveInLocale(keyPath: string, locale: string): string | null {
    const normalized = locale.toLowerCase();
    const catalog = this.dynamicCatalogs.has(normalized)
      ? this.dynamicCatalogs.get(normalized)
      : this.isSupportedLocale(normalized)
        ? BUILTIN_CATALOGS[normalized] ?? null
        : null;
    return catalog ? this.extractNestedKey(catalog, keyPath) || null : null;
  }

  private extractNestedKey(obj: unknown, keyPath: string): string | null {
    if (!obj || typeof obj !== 'object') return null;

    const segments = keyPath.split('.');
    let current: unknown = obj;

    for (const segment of segments) {
      if (current && typeof current === 'object' && segment in current) {
        current = (current as Record<string, unknown>)[segment];
      } else {
        return null;
      }
    }

    if (typeof current === 'string') return current;
    if (
      current &&
      typeof current === 'object' &&
      'title' in current &&
      typeof (current as Record<string, unknown>).title === 'string'
    ) {
      return (current as Record<string, unknown>).title as string;
    }
    return null;
  }

  private interpolateParams(template: string, params: Record<string, string | number>): string {
    let result = template;
    for (const [key, val] of Object.entries(params)) {
      result = result.split(`{${key}}`).join(String(val));
    }
    return result;
  }

  public isSupportedLocale(value: string): value is SupportedLocale {
    return (SUPPORTED_LOCALES as readonly string[]).includes(value);
  }

  public detectSystemLocale(): SupportedLocale {
    try {
      if (typeof navigator !== 'undefined') {
        const navLang = navigator.languages?.length ? navigator.languages[0] : navigator.language;
        if (navLang) {
          const matched = this.normalizeLocaleTag(navLang);
          if (matched) return matched;
        }
      }

      const runtimeGlobal = globalThis as unknown as {
        process?: { env?: Record<string, string | undefined> };
      };
      const envLocale = runtimeGlobal.process?.env;
      const candidates = [envLocale?.LC_ALL, envLocale?.LC_MESSAGES, envLocale?.LANG, envLocale?.LANGUAGE];
      for (const candidate of candidates) {
        if (candidate) {
          const matched = this.normalizeLocaleTag(candidate);
          if (matched) return matched;
        }
      }

      if (typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
        const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
        if (intlLocale) {
          const matched = this.normalizeLocaleTag(intlLocale);
          if (matched) return matched;
        }
      }
    } catch (error) { logger.debug("Graceful fallback to default 'en'.", error); }

    return 'en';
  }

  public normalizeLocaleTag(tag: string): SupportedLocale | null {
    return resolveLocaleTag(tag);
  }
}
