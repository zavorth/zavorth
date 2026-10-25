import { describe, expect, it } from 'vitest'

import {
  DEFAULT_LOCALE,
  isLocale,
  isSupportedLocaleValue,
  localeConfigValue,
  normalizeLocale,
  parseLocaleTag,
} from './languages'

describe('desktop i18n languages (Universal Intl.Locale parsing)', () => {
  it('normalizes OS locale tags across Windows, macOS, Linux/POSIX and Android', () => {
    // Windows / Android standard formats
    expect(normalizeLocale('en')).toBe('en')
    expect(normalizeLocale('EN-US')).toBe('en')
    expect(normalizeLocale('pt-BR')).toBe('pt')
    expect(normalizeLocale('es-ES')).toBe('es')
    expect(normalizeLocale('de-DE')).toBe('de')
    expect(normalizeLocale('fr-FR')).toBe('fr')
    expect(normalizeLocale('ja-JP')).toBe('ja')
    expect(normalizeLocale('ko-KR')).toBe('ko')
    expect(normalizeLocale('uk-UA')).toBe('uk')
    expect(normalizeLocale('tr-TR')).toBe('tr')

    // Linux / POSIX formats with encodings and modifiers
    expect(normalizeLocale('pt_BR.UTF-8')).toBe('pt')
    expect(normalizeLocale('de_DE@euro')).toBe('de')
    expect(normalizeLocale('ru_RU.CP1251')).toBe('ru')
    expect(normalizeLocale('zh_CN.gbk')).toBe('zh')

    // Chinese scripts and regional variants
    expect(normalizeLocale('zh')).toBe('zh')
    expect(normalizeLocale('zh-Hans-CN')).toBe('zh')
    expect(normalizeLocale('zh-Hant')).toBe('zh-hant')
    expect(normalizeLocale('zh-TW')).toBe('zh-hant')
    expect(normalizeLocale('zh_HK.UTF-8')).toBe('zh-hant')
    expect(normalizeLocale('zh-MO')).toBe('zh-hant')

    // Filipino ISO aliases
    expect(normalizeLocale('fil-PH')).toBe('phi')
    expect(normalizeLocale('tl')).toBe('phi')

    // Norwegian aliases (Bokmål / Nynorsk)
    expect(normalizeLocale('nb-NO')).toBe('no')
    expect(normalizeLocale('nn-NO')).toBe('no')

    // Natural endonyms and names
    expect(normalizeLocale('Русский')).toBe('ru')
    expect(normalizeLocale('Deutsch')).toBe('de')
    expect(normalizeLocale('Português')).toBe('pt')
    expect(normalizeLocale('Español')).toBe('es')
  })

  it('falls back to English for null, empty, or unparseable gibberish', () => {
    expect(normalizeLocale(null)).toBe(DEFAULT_LOCALE)
    expect(normalizeLocale('')).toBe(DEFAULT_LOCALE)
    expect(normalizeLocale('   ')).toBe(DEFAULT_LOCALE)
    expect(normalizeLocale('xyz123_invalid_gibberish')).toBe(DEFAULT_LOCALE)
  })

  it('verifies supported locale values and exact locale IDs for all 37 languages', () => {
    expect(isSupportedLocaleValue('pt_BR.UTF-8')).toBe(true)
    expect(isSupportedLocaleValue('de-DE')).toBe(true)
    expect(isSupportedLocaleValue('zh-TW')).toBe(true)
    expect(isSupportedLocaleValue('uk-UA')).toBe(true)
    expect(isSupportedLocaleValue('tr-TR')).toBe(true)
    expect(isSupportedLocaleValue('xyz_fake_random')).toBe(false)

    expect(isLocale('en')).toBe(true)
    expect(isLocale('pt')).toBe(true)
    expect(isLocale('es')).toBe(true)
    expect(isLocale('de')).toBe(true)
    expect(isLocale('fr')).toBe(true)
    expect(isLocale('it')).toBe(true)
    expect(isLocale('ja')).toBe(true)
    expect(isLocale('ko')).toBe(true)
    expect(isLocale('ru')).toBe(true)
    expect(isLocale('zh')).toBe(true)
    expect(isLocale('zh-hant')).toBe(true)
    expect(isLocale('ar')).toBe(true)
    expect(isLocale('tr')).toBe(true)
    expect(isLocale('uk')).toBe(true)
    expect(isLocale('pl')).toBe(true)
    expect(isLocale('nl')).toBe(true)
    expect(isLocale('sv')).toBe(true)
    expect(isLocale('no')).toBe(true)
    expect(isLocale('da')).toBe(true)
    expect(isLocale('fi')).toBe(true)
    expect(isLocale('cs')).toBe(true)
    expect(isLocale('sk')).toBe(true)
    expect(isLocale('hu')).toBe(true)
    expect(isLocale('ro')).toBe(true)
    expect(isLocale('bg')).toBe(true)
    expect(isLocale('el')).toBe(true)
    expect(isLocale('he')).toBe(true)
    expect(isLocale('fa')).toBe(true)
    expect(isLocale('hi')).toBe(true)
    expect(isLocale('bn')).toBe(true)
    expect(isLocale('th')).toBe(true)
    expect(isLocale('vi')).toBe(true)
    expect(isLocale('id')).toBe(true)
    expect(isLocale('ms')).toBe(true)
    expect(isLocale('phi')).toBe(true)
    expect(isLocale('af')).toBe(true)
    expect(isLocale('ga')).toBe(true)
  })

  it('returns canonical config values for all supported languages', () => {
    expect(localeConfigValue('en')).toBe('en')
    expect(localeConfigValue('pt')).toBe('pt')
    expect(localeConfigValue('de')).toBe('de')
    expect(localeConfigValue('uk')).toBe('uk')
    expect(localeConfigValue('tr')).toBe('tr')
  })
})
