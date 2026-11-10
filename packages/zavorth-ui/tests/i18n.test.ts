import { describe, expect, it } from 'vitest';
import {
  DICTIONARIES,
  DEFAULT_LOCALE,
  ZAVORTH_LOCALES,
  createTranslator,
  formatMessage,
  isZavorthLocale,
  localeDirection,
  resolveLocale,
} from '../src/i18n';

describe('locale registry', () => {
  it('ships a catalogue for every declared locale', () => {
    for (const locale of ZAVORTH_LOCALES) {
      expect(DICTIONARIES[locale]).toBeDefined();
    }
  });

  it('never leaves a locale without a direction', () => {
    for (const locale of ZAVORTH_LOCALES) {
      expect(['ltr', 'rtl']).toContain(localeDirection(locale));
    }
  });

  it('marks Arabic and Hebrew as right-to-left', () => {
    expect(localeDirection('ar')).toBe('rtl');
    expect(localeDirection('he')).toBe('rtl');
  });
});

describe('locale resolution', () => {
  it('accepts a locale the product ships', () => {
    expect(resolveLocale('pt')).toBe('pt');
    expect(isZavorthLocale('pt')).toBe(true);
  });

  it('resolves a regional tag onto the language it belongs to', () => {
    expect(resolveLocale('pt-BR')).toBe('pt');
  });

  it('resolves a script tag onto the right Chinese locale', () => {
    expect(resolveLocale('zh-Hant-TW')).toBe('zh-hant');
    expect(resolveLocale('zh-Hans-CN')).toBe('zh');
  });

  it('resolves the legacy Filipino typo onto Filipino', () => {
    expect(resolveLocale('phi')).toBe('fil');
    expect(resolveLocale('tl')).toBe('fil');
  });

  it('resolves a POSIX decorated tag', () => {
    expect(resolveLocale('de_DE.UTF-8')).toBe('de');
  });

  it('falls back to English for an unknown tag', () => {
    expect(resolveLocale('xx-YY')).toBe(DEFAULT_LOCALE);
    expect(resolveLocale(null)).toBe(DEFAULT_LOCALE);
    expect(resolveLocale(undefined)).toBe(DEFAULT_LOCALE);
  });
});

describe('message formatting', () => {
  it('substitutes a placeholder that has a value', () => {
    expect(formatMessage('Expires {time}', { time: 'in 5 minutes' })).toBe('Expires in 5 minutes');
  });

  it('keeps a placeholder that has no value visible', () => {
    expect(formatMessage('Expires {time}')).toBe('Expires {time}');
    expect(formatMessage('Expires {time}', {})).toBe('Expires {time}');
  });
});

describe('translators', () => {
  it('resolves a translated message', () => {
    const t = createTranslator('pt', DICTIONARIES.pt);
    expect(t('action.approve')).toBe('Aprovar');
    expect(t.locale).toBe('pt');
  });

  it('falls back to English for a locale that has not translated the key yet', () => {
    const t = createTranslator('af', DICTIONARIES.af);
    expect(t('action.approve')).toBe('Approve');
  });

  it('resolves every declared key in English', () => {
    const t = createTranslator('en', DICTIONARIES.en);
    for (const key of Object.keys(DICTIONARIES.en) as Array<keyof typeof DICTIONARIES.en>) {
      expect(t(key)).not.toBe('');
    }
  });
});
