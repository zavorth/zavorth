/**
 * The design connection card's locale catalog — the card's copy in the
 * house's 37 languages. These tests pin the doctrine: every locale the
 * desktop ships is present (no privileges), every entry is complete, the
 * resolver is fail-closed to EN, and the language subtag rescues regional
 * variants ('pt-BR' -> 'pt') the way the operator's browser sends them.
 */

import {
  DESIGN_CONNECTION_CARD_LOCALES,
  DESIGN_CONNECTION_CARD_TRANSLATABLE_ENTRIES,
  isDesignConnectionCardLocale,
  normalizeDesignConnectionCardLocaleTag,
  resolveDesignConnectionCardStrings,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignConnectionCardLocaleCatalog.js';

const EXPECTED_LOCALES = [
  'af', 'ar', 'bg', 'bn', 'cs', 'da', 'de', 'el', 'en', 'es', 'fa', 'fi', 'fr', 'ga',
  'he', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'ms', 'nl', 'no', 'phi', 'pl', 'pt', 'ro',
  'ru', 'sk', 'sv', 'th', 'tr', 'uk', 'vi', 'zh', 'zh-hant',
];

describe('the design connection card locale catalog', () => {
  it('ships every house locale, no privileges', () => {
    expect(DESIGN_CONNECTION_CARD_LOCALES).toEqual(EXPECTED_LOCALES);
  });

  it('carries six complete strings in every locale', () => {
    for (const locale of DESIGN_CONNECTION_CARD_LOCALES) {
      const strings = resolveDesignConnectionCardStrings(locale);
      expect(Object.keys(strings).sort()).toEqual([
        'connect',
        'connected',
        'connecting',
        'disconnect',
        'tokenHelp',
        'tokenPlaceholder',
      ]);
      for (const value of Object.values(strings)) {
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });

  it('resolves the exact tag, the language subtag, and fails closed to EN', () => {
    expect(resolveDesignConnectionCardStrings('pt-BR').connect).toBe('Conectar');
    expect(resolveDesignConnectionCardStrings('pt').connect).toBe('Conectar');
    // The browser sends the script subtag capitalized; the catalog's key is lowercase.
    expect(resolveDesignConnectionCardStrings('zh-Hant').disconnect).toBe('中斷連結');
    expect(resolveDesignConnectionCardStrings('xx-YY')).toEqual(resolveDesignConnectionCardStrings('en'));
    expect(resolveDesignConnectionCardStrings('')).toEqual(resolveDesignConnectionCardStrings('en'));
  });

  it('normalizes the tag the way browsers send it', () => {
    expect(normalizeDesignConnectionCardLocaleTag('PT-br')).toBe('pt-BR');
    expect(normalizeDesignConnectionCardLocaleTag('TR')).toBe('tr');
    expect(normalizeDesignConnectionCardLocaleTag('zh-HANT')).toBe('zh-HANT');
  });

  it('answers catalog coverage honestly', () => {
    expect(isDesignConnectionCardLocale('pt-BR')).toBe(true);
    expect(isDesignConnectionCardLocale('EN')).toBe(true);
    expect(isDesignConnectionCardLocale('xx-YY')).toBe(false);
    expect(isDesignConnectionCardLocale('')).toBe(false);
  });

  it('derives the AI path entries from the EN canonical', () => {
    expect(DESIGN_CONNECTION_CARD_TRANSLATABLE_ENTRIES).toEqual([
      { key: 'connect', value: 'Connect' },
      { key: 'connecting', value: 'Connecting…' },
      { key: 'connected', value: 'Connected' },
      { key: 'disconnect', value: 'Disconnect' },
      { key: 'tokenPlaceholder', value: 'Paste your access token' },
      {
        key: 'tokenHelp',
        value: 'The token goes straight to the runtime - it never enters the conversation.',
      },
    ]);
  });
});
