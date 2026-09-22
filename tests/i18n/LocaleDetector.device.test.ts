/**
 * Device / OS locale smoke tests for the core locale detector.
 *
 * Device default path:
 *   ZAVORTH_LANG → LC_ALL / LC_MESSAGES / LANG / LANGUAGE → normalize → en-US
 */
import { describe, it, expect } from '@jest/globals';
import {
  normalizeLocale,
  resolveFromEnv,
  resolveLocale,
} from '../../src/i18n/localeDetector.js';
import { DEFAULT_LOCALE } from '../../src/i18n/types.js';

describe('LocaleDetector device locale', () => {
  describe('resolveFromEnv priority', () => {
    it('reads ZAVORTH_LANG=pt-BR as explicit device override', () => {
      expect(resolveFromEnv({ ZAVORTH_LANG: 'pt-BR' })).toBe('pt-BR');
      expect(
        normalizeLocale(resolveFromEnv({ ZAVORTH_LANG: 'pt-BR' })),
      ).toBe('pt');
    });

    it('maps LANG=pt_BR.UTF-8 to pt after normalize', () => {
      const raw = resolveFromEnv({ LANG: 'pt_BR.UTF-8' });
      expect(raw).toBe('pt_BR.UTF-8');
      expect(normalizeLocale(raw)).toBe('pt');
      expect(
        resolveLocale({ env: { LANG: 'pt_BR.UTF-8' } }),
      ).toBe('pt');
    });

    it('prefers ZAVORTH_LANG over LANG', () => {
      expect(
        resolveFromEnv({
          ZAVORTH_LANG: 'en-US',
          LANG: 'pt_BR.UTF-8',
        }),
      ).toBe('en-US');
    });
    it('falls back through LC_* then LANG', () => {
      expect(resolveFromEnv({ LC_MESSAGES: 'pt_BR' })).toBe('pt_BR');
      expect(normalizeLocale(resolveFromEnv({ LC_MESSAGES: 'pt_BR' }))).toBe(
        'pt',
      );
      expect(
        resolveFromEnv({ LANGUAGE: 'pt-BR:en-US' }),
      ).toBe('pt-BR:en-US');

      // Language lists use the first tag via normalize prefix map
      expect(normalizeLocale('pt-BR:en-US')).toBe('pt');
    });
  });

  describe('default locale', () => {
    it('defaults to en when env is empty', () => {
      expect(resolveFromEnv({})).toBe('');
      expect(resolveFromEnv(undefined)).toBe('');
      expect(resolveLocale({ env: {} })).toBe(DEFAULT_LOCALE);
      expect(resolveLocale({})).toBe('en');
      expect(normalizeLocale(null)).toBe('en');
      expect(normalizeLocale('')).toBe('en');
    });
  });
});
