import { describe, expect, it } from 'vitest'

import { DEFAULT_LOCALE, isLocale, isSupportedLocaleValue, localeConfigValue, normalizeLocale, parseBcp47Locale } from './languages'

describe('desktop i18n languages', () => {
  it('normalizes standard BCP-47 OS locale tags cleanly via Intl.Locale', () => {
    expect(normalizeLocale('en')).toBe('en')
    expect(normalizeLocale('EN-US')).toBe('en')
    expect(normalizeLocale('pt')).toBe('pt')
    expect(normalizeLocale('pt-BR')).toBe('pt')
    expect(normalizeLocale('pt_br')).toBe('pt')
    expect(normalizeLocale('pt-PT')).toBe('pt')
    expect(normalizeLocale('zh')).toBe('zh')
    expect(normalizeLocale('zh-CN')).toBe('zh')
    expect(normalizeLocale('zh-Hans')).toBe('zh')
    expect(normalizeLocale('zh-Hant')).toBe('zh-hant')
    expect(normalizeLocale('zh-TW')).toBe('zh-hant')
    expect(normalizeLocale('zh-HK')).toBe('zh-hant')
    expect(normalizeLocale('ja')).toBe('ja')
    expect(normalizeLocale('ja-JP')).toBe('ja')
    expect(normalizeLocale('ar')).toBe('ar')
    expect(normalizeLocale('AR-SA')).toBe('ar')
    expect(normalizeLocale('ru')).toBe('ru')
    expect(normalizeLocale('RU-RU')).toBe('ru')
    expect(normalizeLocale('de-DE')).toBe('de')
    expect(normalizeLocale('es-ES')).toBe('es')
  })

  it('falls back to English for empty or malformed non-locale values', () => {
    expect(normalizeLocale(null)).toBe(DEFAULT_LOCALE)
    expect(normalizeLocale('')).toBe(DEFAULT_LOCALE)
    expect(normalizeLocale('invalid-xyz-999')).toBe(DEFAULT_LOCALE)
  })

  it('distinguishes canonical registry locale ids from regional BCP-47 variants', () => {
    expect(isSupportedLocaleValue('zh-CN')).toBe(true)
    expect(isSupportedLocaleValue('zh-TW')).toBe(true)
    expect(isSupportedLocaleValue('ja-JP')).toBe(true)
    expect(isSupportedLocaleValue('ru-RU')).toBe(true)
    expect(isSupportedLocaleValue('pt-BR')).toBe(true)
    expect(isSupportedLocaleValue('de-DE')).toBe(true)

    expect(isLocale('zh-CN')).toBe(false)
    expect(isLocale('zh')).toBe(true)
    expect(isLocale('zh-hant')).toBe(true)
    expect(isLocale('pt')).toBe(true)
    expect(isLocale('ja')).toBe(true)
    expect(isLocale('ar')).toBe(true)
    expect(isLocale('ru')).toBe(true)
    expect(isLocale('de')).toBe(true)
    expect(isLocale('es')).toBe(true)
  })

  it('returns the persisted config value for supported locales', () => {
    expect(localeConfigValue('en')).toBe('en')
    expect(localeConfigValue('pt')).toBe('pt')
    expect(localeConfigValue('zh')).toBe('zh')
    expect(localeConfigValue('zh-hant')).toBe('zh-hant')
    expect(localeConfigValue('ja')).toBe('ja')
    expect(localeConfigValue('ar')).toBe('ar')
    expect(localeConfigValue('ru')).toBe('ru')
    expect(localeConfigValue('de')).toBe('de')
  })

  it('parses standard BCP-47 tags safely without fragile string heuristics', () => {
    expect(parseBcp47Locale('pt-BR')).toBe('pt')
    expect(parseBcp47Locale('en-GB')).toBe('en')
    expect(parseBcp47Locale('zh-Hant-TW')).toBe('zh-hant')
    expect(parseBcp47Locale('fil-PH')).toBe('phi')
    expect(parseBcp47Locale('unknown_lang')).toBe(null)
  })
})
