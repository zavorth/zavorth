import { createContext, useContext, useMemo } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { DICTIONARIES } from './dictionaries';
import { createTranslator } from './translate';
import type { Translator } from './translate';
import type { ZavorthLocale } from './locales';

const TranslatorContext = createContext<Translator | null>(null);

export interface I18nProviderProps {
  /** Locale every message under this provider is resolved in. */
  readonly locale: ZavorthLocale;
  readonly children: ReactNode;
}

/**
 * Publishes a translator to the tree.
 *
 * The provider is controlled: the host owns the locale, so switching locale
 * is a host decision and never a component decision.
 */
export function I18nProvider({ locale, children }: I18nProviderProps): ReactElement {
  const translator = useMemo(() => createTranslator(locale, DICTIONARIES[locale]), [locale]);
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
