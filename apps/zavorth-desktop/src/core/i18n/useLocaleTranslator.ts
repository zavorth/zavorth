import { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  createTranslator,
  getLoadedLocaleDictionary,
  loadLocaleDictionary,
  type LocaleDictionary,
  type Translator,
  type ZavorthLocale,
} from '@zavorth/ui';
import { localeOverridesStore, localeStore } from './LocaleBus';

/**
 * Resolves a reactive translator from Desktop's LocaleBus so boot and standalone
 * surfaces still translate cleanly even when rendered outside `<I18nProvider>`.
 */
export function useLocaleTranslator(explicitLocale?: ZavorthLocale): Translator {
  const storeLocale = useStore(localeStore);
  const overrides = useStore(localeOverridesStore);
  const locale = explicitLocale ?? storeLocale;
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

  return useMemo(
    () => createTranslator(locale, loadedDict, overrides[locale]),
    [locale, loadedDict, overrides],
  );
}
