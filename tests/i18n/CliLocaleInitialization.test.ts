import { getI18nService } from '../../src/i18n/ZavorthI18nService.js';
import { detectCliLanguage, initCliLocale } from '../../src/i18n/cli.js';

/**
 * Locks the CLI chrome locale wiring: initCliLocale sets the shared i18n
 * service locale from the env ladder (ZAVORTH_LANG first, then the LANG
 * family). Agent-authored replies never route through this service — it
 * only affects catalog lookups for CLI UI copy.
 */
describe('CLI locale initialization', () => {
  const sampleLocales = ['en', 'es', 'fr', 'de', 'ja', 'ar', 'zh'] as const;

  it('resolves neutral multi-locale matrix from the env ladder', () => {
    for (const locale of sampleLocales) {
      expect(detectCliLanguage({ ZAVORTH_LANG: locale })).toBe(locale);
      expect(detectCliLanguage({ LANG: locale })).toBe(locale);
    }
  });

  it('sets the shared service locale across neutral multi-locale matrix', () => {
    for (const locale of sampleLocales) {
      initCliLocale({ ZAVORTH_LANG: locale });
      expect(getI18nService().getLocale()).toBe(locale);
    }
  });
});
