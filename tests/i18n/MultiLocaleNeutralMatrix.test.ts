import { ZavorthI18nService } from '../../src/i18n/ZavorthI18nService.js';

const NEUTRAL_MULTI_LOCALE_MATRIX = ['en', 'es', 'fr', 'de', 'ja', 'ar', 'zh', 'ko', 'hi'] as const;

describe('Neutral multi-locale matrix verification', () => {
  it('initializes and translates non-empty strings across neutral multi-locale matrix', () => {
    for (const locale of NEUTRAL_MULTI_LOCALE_MATRIX) {
      const service = new ZavorthI18nService({ locale });
      expect(service.getLocale()).toBe(locale);

      const translated = service.t('common.status.ready');
      expect(typeof translated).toBe('string');
      expect(translated.trim().length).toBeGreaterThan(0);
    }
  });
});
