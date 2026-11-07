import { en, type TranslationCatalog } from './locales/en';
import { pt } from './locales/pt';

export type SupportedLocale = 'en' | 'pt';

const LOCAL_STORAGE_LOCALE_KEY = 'zavorth_cockpit_locale_pref';

export class CockpitLocalizationService {
  private currentLocale: SupportedLocale;
  private readonly listeners = new Set<(locale: SupportedLocale) => void>();

  constructor() {
    this.currentLocale = this.detectLocale();
  }

  public getLocale(): SupportedLocale {
    return this.currentLocale;
  }

  public getTranslations(): TranslationCatalog {
    return this.currentLocale === 'pt' ? pt : en;
  }

  public setLocale(locale: SupportedLocale): void {
    if (this.currentLocale === locale) return;
    this.currentLocale = locale;
    try {
      localStorage.setItem(LOCAL_STORAGE_LOCALE_KEY, locale);
    } catch {
      // Storage fallback
    }
    for (const listener of this.listeners) {
      listener(locale);
    }
  }

  public subscribe(listener: (locale: SupportedLocale) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private detectLocale(): SupportedLocale {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_LOCALE_KEY);
      if (saved === 'en' || saved === 'pt') {
        return saved;
      }
    } catch {
      // Storage fallback
    }

    if (typeof navigator !== 'undefined' && navigator.language) {
      const navLang = navigator.language.toLowerCase();
      if (navLang.startsWith('pt')) {
        return 'pt';
      }
    }

    return 'en';
  }
}

export const defaultLocalizationService = new CockpitLocalizationService();
