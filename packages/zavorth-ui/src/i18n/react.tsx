import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { getLoadedLocaleDictionary, loadLocaleDictionary } from './dictionaries/lazyLoader';
import { createTranslator } from './translate';
import type { Translator } from './translate';
import type { LocaleDictionary } from './dictionary';
import { localeDirection } from './locales';
import type { TextDirection, ZavorthLocale } from './locales';

const TranslatorContext = createContext<Translator | null>(null);

export interface I18nProviderProps {
  /** Locale every message under this provider is resolved in. */
  readonly locale: ZavorthLocale;
  /**
   * Translations the host fetched at runtime.
   *
   * The catalogue that ships inside the package is the floor: it works
   * offline and covers every key. The overrides are the runtime's answer for
   * the keys it has translated since, and they win over the shipped ones.
   */
  readonly overrides?: LocaleDictionary | undefined;
  readonly children: ReactNode;
}

/**
 * Publishes a translator to the tree.
 *
 * The provider is controlled: the host owns the locale, so switching locale
 * is a host decision and never a component decision.
 */
export function I18nProvider({ locale, overrides, children }: I18nProviderProps): ReactElement {
  const [loadedDict, setLoadedDict] = useState<LocaleDictionary>(() =>
    getLoadedLocaleDictionary(locale),
  );

  useEffect(() => {
    setLoadedDict(getLoadedLocaleDictionary(locale));
    if (locale === 'en') return;
    let cancelled = false;
    void loadLocaleDictionary(locale).then((dict) => {
      if (!cancelled) {
        setLoadedDict(dict);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const translator = useMemo(
    () => createTranslator(locale, loadedDict, overrides),
    [locale, loadedDict, overrides],
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dir = localeDirection(locale);
    document.documentElement.lang = locale;
  }, [locale]);

  return <TranslatorContext.Provider value={translator}>{children}</TranslatorContext.Provider>;
}

/**
 * Reads the translator of the nearest provider.
 *
 * Throws when there is no provider, because a component that silently renders
 * English outside a provider is a bug that only shows up in one host.
 */
export function useTranslator(): Translator {
  const translator = useContext(TranslatorContext);
  if (!translator) {
    throw new Error('useTranslator must be called inside an <I18nProvider>');
  }
  return translator;
}

/** Reads the locale of the nearest provider. */
export function useLocale(): ZavorthLocale {
  return useTranslator().locale;
}

/**
 * Reads the reading direction of the nearest provider.
 *
 * The direction comes from the same context as the locale, so a component
 * that asks for it can never disagree with the direction the provider
 * published to the document.
 */
export function useDirection(): TextDirection {
  return localeDirection(useLocale());
}
