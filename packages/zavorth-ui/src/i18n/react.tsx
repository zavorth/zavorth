import { createContext, useContext, useEffect, useMemo } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { DICTIONARIES } from './dictionaries';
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
 *
 * It also publishes the direction of that locale to the document. There is
 * one writer on purpose: every window that mounts the provider — the shell,
 * a dedicated window, a preview — follows the live locale, and nothing else
 * has to remember to set `dir` when it mounts.
 */
export function I18nProvider({ locale, overrides, children }: I18nProviderProps): ReactElement {
  const translator = useMemo(
    () => createTranslator(locale, DICTIONARIES[locale], overrides),
    [locale, overrides],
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
