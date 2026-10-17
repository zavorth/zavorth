import { getI18nService } from '../../src/i18n/ZavorthI18nService.js';
import { detectCliLanguage, initCliLocale } from '../../src/i18n/cli.js';

/**
 * Locks the CLI chrome locale wiring: initCliLocale sets the shared i18n
 * service locale from the env ladder (ZAVORTH_LANG first, then the LANG
 * family). Agent-authored replies never route through this service — it
 * only affects catalog lookups for CLI UI copy.
 */
describe('CLI locale initialization', () => {
  it('resolves the locale from the env ladder', () => {
    expect(detectCliLanguage({ ZAVORTH_LANG: 'pt' })).toBe('pt');
    expect(detectCliLanguage({ LANG: 'pt' })).toBe('pt');
  });

  it('sets the shared service locale for catalog lookups', () => {
    initCliLocale({ ZAVORTH_LANG: 'pt' });
    expect(getI18nService().getLocale()).toBe('pt');
    initCliLocale({ ZAVORTH_LANG: 'en' });
    expect(getI18nService().getLocale()).toBe('en');
  });
});
