import { describe, expect, it } from 'vitest';
import {
  DICTIONARIES,
  DEFAULT_LOCALE,
  EN_MESSAGES,
  RAW_DICTIONARIES,
  RTL_LOCALES,
  ZAVORTH_LOCALES,
  createTranslator,
  formatMessage,
  isZavorthLocale,
  localeDirection,
  localeDisplayName,
  localeName,
  resolveLocale,
  resolveLocaleDetailed,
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

  it('marks Farsi as right-to-left', () => {
    expect(localeDirection('fa')).toBe('rtl');
  });

  it('derives the right-to-left locales from the registry', () => {
    expect([...RTL_LOCALES]).toEqual(['ar', 'he', 'fa']);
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

describe('locale resolution, with the reason', () => {
  it('says that a language the product carries was carried', () => {
    expect(resolveLocaleDetailed('pt-BR')).toEqual({ locale: 'pt', exact: true });
    expect(resolveLocaleDetailed('ja')).toEqual({ locale: 'ja', exact: true });
    expect(resolveLocaleDetailed('zh-Hant-TW')).toEqual({ locale: 'zh-hant', exact: true });
  });

  it('says that a language the product does not carry fell back', () => {
    expect(resolveLocaleDetailed('is-IS')).toEqual({ locale: DEFAULT_LOCALE, exact: false });
    expect(resolveLocaleDetailed(null)).toEqual({ locale: DEFAULT_LOCALE, exact: false });
  });
});

describe('language names', () => {
  it('names a language in the language the operator reads', () => {
    expect(localeDisplayName('zh', 'pt').toLowerCase()).toContain('chin');
    expect(localeDisplayName('ja', 'pt').toLowerCase()).toContain('japon');
  });

  it('names a locale the product ships', () => {
    expect(localeName('ja', 'pt').toLowerCase()).toContain('japon');
    expect(localeName('en', 'en')).toBe('English');
  });

  it('says nothing for an empty tag', () => {
    expect(localeDisplayName('', 'pt')).toBe('');
  });

  it('keeps the script, so the two chinese languages do not share one name', () => {
    expect(localeDisplayName('zh-Hant', 'pt').toLowerCase()).toContain('tradicional');
    expect(localeDisplayName('zh', 'pt').toLowerCase()).not.toContain('tradicional');
    expect(localeName('zh-hant', 'pt').toLowerCase()).toContain('tradicional');
  });

  it('names the region when the tag carries one', () => {
    expect(localeDisplayName('pt-BR', 'pt').toLowerCase()).toContain('brasil');
  });

  it('survives a tag the platform cannot parse', () => {
    expect(() => localeDisplayName('not a tag', 'pt')).not.toThrow();
    expect(localeDisplayName('not a tag', 'pt')).toBeTruthy();
  });
});

describe('the labels that changed with the surface', () => {
  it('names the conversation list options in every locale that carries them', () => {
    const english = EN_MESSAGES['display.options'];

    for (const [locale, dictionary] of Object.entries(DICTIONARIES)) {
      if (locale === 'en') continue;
      const value = dictionary['display.options'];
      if (value === undefined) continue;
      expect(value, `${locale} still uses the English label`).not.toBe(english);
    }
  });
});

describe('catalogue completeness', () => {
  /** The catalogue's own keys, typed so a lookup stays inside the dictionary. */
  const catalogueKeys = Object.keys(EN_MESSAGES) as (keyof typeof EN_MESSAGES)[];

  it('carries every entry of the catalogue in every locale the product ships', () => {
    const missing: string[] = [];

    for (const locale of ZAVORTH_LOCALES) {
      const dictionary = RAW_DICTIONARIES[locale];
      for (const key of catalogueKeys) {
        if (dictionary[key] === undefined) missing.push(`${locale}: ${key}`);
      }
    }

    expect(missing).toEqual([]);
  });

  it('translates the Companion and capture strings instead of falling back to English', () => {
    const companionKeys = catalogueKeys.filter(
      (key) => key.startsWith('companion.') || key.startsWith('capture.'),
    );
    const untranslated: string[] = [];

    for (const locale of ZAVORTH_LOCALES) {
      if (locale === 'en') continue;
      const dictionary = RAW_DICTIONARIES[locale];
      for (const key of companionKeys) {
        // The product name is allowed to stay in English where that is the
        // deliberate brand choice; every other Companion string must be local.
        if (key === 'companion.title') continue;
        const value = dictionary[key];
        if (value === undefined || value === EN_MESSAGES[key]) {
          untranslated.push(`${locale}: ${key}`);
        }
      }
    }

    expect(untranslated).toEqual([]);
  });

  it('keeps every placeholder of its entry in every locale', () => {
    const placeholdersOf = (value: string): string[] =>
      [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '').sort();

    const drifted: string[] = [];

    for (const locale of ZAVORTH_LOCALES) {
      const dictionary = DICTIONARIES[locale];
      for (const key of catalogueKeys) {
        const translated = dictionary[key];
        if (translated === undefined) continue;
        if (placeholdersOf(translated).join(',') !== placeholdersOf(EN_MESSAGES[key]).join(',')) {
          drifted.push(`${locale}: ${key}`);
        }
      }
    }

    expect(drifted).toEqual([]);
  });

  it('does not ship artificial locale markers as translations', () => {
    const marked: string[] = [];
    for (const locale of ZAVORTH_LOCALES) {
      const dictionary = DICTIONARIES[locale];
      for (const key of catalogueKeys) {
        const value = dictionary[key];
        if (value !== undefined && /^\[[^\]]+\]\s+/.test(value)) marked.push(`${locale}: ${key}`);
      }
    }
    expect(marked.slice(0, 20), `${marked.length} artificial locale markers found`).toEqual([]);
  });

  it('does not disguise copied prose with a repeated locale prefix', () => {
    const marked: string[] = [];
    for (const locale of ZAVORTH_LOCALES) {
      const prefixes = new Map<string, string[]>();
      for (const key of catalogueKeys) {
        const value = DICTIONARIES[locale][key];
        const prefix = value?.match(/^(.{1,40}?) \u00b7 /u)?.[1];
        if (!prefix) continue;
        prefixes.set(prefix, [...(prefixes.get(prefix) ?? []), key]);
      }
      for (const [prefix, keys] of prefixes) {
        if (keys.length >= 10) marked.push(`${locale}: ${prefix} (${keys.length} values)`);
      }
    }
    expect(marked).toEqual([]);
  });

  it('keeps technical credential identifiers stable in every locale', () => {
    for (const locale of ZAVORTH_LOCALES) {
      expect(DICTIONARIES[locale]['vault.keyPlaceholder'], locale).toBe('OPENAI_API_KEY');
      expect(DICTIONARIES[locale]['settings.env.namePlaceholder'], locale).toBe('ENV_NAME');
    }
  });

  it('keeps the product version format stable in every locale', () => {
    for (const locale of ZAVORTH_LOCALES) {
      expect(DICTIONARIES[locale]['settings.version'], locale).toBe('Zavorth Desktop {version}');
    }
  });

  it('keeps the product name in every locale', () => {
    for (const locale of ZAVORTH_LOCALES) {
      expect(DICTIONARIES[locale]['settings.about.title'], locale).toContain('Zavorth');
    }
  });

  it('names every palette the same way in every locale', () => {
    for (const locale of ZAVORTH_LOCALES) {
      const dictionary = DICTIONARIES[locale];
      for (const key of catalogueKeys) {
        if (!key.startsWith('theme.skin.')) continue;
        if (key.endsWith('.description')) continue;
        expect(dictionary[key], `${locale}: ${key}`).toBe(EN_MESSAGES[key]);
      }
    }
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

  it('resolves a translated Afrikaans message', () => {
    const t = createTranslator('af', DICTIONARIES.af);
    expect(t('action.approve')).toBe('Goedkeur');
  });

  it('resolves every declared key in English', () => {
    const t = createTranslator('en', DICTIONARIES.en);
    for (const key of Object.keys(DICTIONARIES.en) as Array<keyof typeof DICTIONARIES.en>) {
      expect(t(key)).not.toBe('');
    }
  });
});
