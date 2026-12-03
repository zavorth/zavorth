import { describe, it, expect } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  LOCALE_ALIASES,
  LOCALE_ENDONYMS,
  NATURAL_LOCALE_ALIASES,
  SUPPORTED_LOCALES,
  resolveLocaleTag,
} from '../../../src/i18n/localization/localeContracts.js';
import { normalizeLocale } from '../../../src/i18n/localeDetector.js';
import { SafetyTierManager } from '../../../src/i18n/localization/safety-tier-manager.js';
import { ZavorthUserLocalePreferenceService } from '../../../src/i18n/localization/ZavorthUserLocalePreferenceService.js';
import {
  InMemorySessionLocaleStore,
  configureSessionLocaleStore,
  detectShellLocaleTag,
  setShellSessionLocale,
  clearShellSessionLocale,
} from '../../../src/i18n/localization/session-locale.js';

const controlShellLocales = {
  detectShellLocaleTag,
  setShellSessionLocale,
  clearShellSessionLocale,
};

const REGISTRY = new Set<string>(SUPPORTED_LOCALES);
const REGIONAL_KEYS = new Set(Object.keys(LOCALE_ALIASES));

describe('NATURAL_LOCALE_ALIASES map health', () => {
  it('maps every colloquial name to exactly one canonical registry locale', () => {
    const entries = Object.entries(NATURAL_LOCALE_ALIASES);
    expect(entries.length).toBeGreaterThan(0);
    for (const [key, value] of entries) {
      expect(REGISTRY.has(value)).toBe(true);
      expect(key).toBe(key.trim().toLowerCase());
      expect(key.length).toBeGreaterThan(0);
    }
    expect(new Set(Object.keys(NATURAL_LOCALE_ALIASES)).size).toBe(entries.length);
  });

  it('keeps colloquial keys disjoint from registry tags and regional aliases', () => {
    for (const key of Object.keys(NATURAL_LOCALE_ALIASES)) {
      expect(REGISTRY.has(key)).toBe(false);
      expect(REGIONAL_KEYS.has(key)).toBe(false);
    }
  });
});

describe('resolveLocaleTag natural aliases', () => {
  it('resolves the plan-named colloquial terms onto their canonical locales', () => {
    expect(resolveLocaleTag('brasileiro')).toBe('pt');
    expect(resolveLocaleTag('americano')).toBe('en');
    expect(resolveLocaleTag('europeu')).toBe('pt');
  });

  it('tolerates case, whitespace, accents, and locale suffixes', () => {
    expect(resolveLocaleTag('Brasileiro')).toBe('pt');
    expect(resolveLocaleTag('  BRASILEIRO  ')).toBe('pt');
    expect(resolveLocaleTag('Português')).toBe('pt');
    expect(resolveLocaleTag('brasileiro.UTF-8')).toBe('pt');
    expect(resolveLocaleTag('portugues')).toBe('pt');
    expect(resolveLocaleTag('ingles')).toBe('en');
    expect(resolveLocaleTag('english')).toBe('en');
  });

  it('keeps canonical tags and regional aliases at higher precedence', () => {
    expect(resolveLocaleTag('pt')).toBe('pt');
    expect(resolveLocaleTag('pt-BR')).toBe('pt');
    expect(resolveLocaleTag('pt-PT')).toBe('pt');
    expect(resolveLocaleTag('en')).toBe('en');
    expect(resolveLocaleTag('en-US')).toBe('en');
  });

  it('returns null for unknown colloquial terms', () => {
    expect(resolveLocaleTag('klingon')).toBeNull();
    expect(resolveLocaleTag('')).toBeNull();
  });
});

describe('natural aliases through the language entry points', () => {
  it('flows through the facade detector', () => {
    expect(normalizeLocale('brasileiro')).toBe('pt');
    expect(normalizeLocale('americano')).toBe('en');
    expect(normalizeLocale('klingon')).toBe('klingon');
  });

  it('classifies americano and brasileiro as Tier 1 catalog-backed natural aliases', () => {
    const manager = new SafetyTierManager();
    const americanoPolicy = manager.resolveSafetyTier('americano');
    expect(americanoPolicy.canonical).toBe('en');
    expect(americanoPolicy.catalogBackedLocale).toBe(true);
    expect(americanoPolicy.allowsAiSynthesis).toBe(true);

    const brasileiroPolicy = manager.resolveSafetyTier('brasileiro');
    expect(brasileiroPolicy.canonical).toBe('pt');
    expect(brasileiroPolicy.catalogBackedLocale).toBe(true);
    expect(brasileiroPolicy.tier).toBe(1);
    expect(brasileiroPolicy.allowsAiSynthesis).toBe(true);
  });

  it('learns natural signals as canonical tags in the preference ladder', async () => {
    const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-natural-aliases-'));
    try {
      const preferences = new ZavorthUserLocalePreferenceService({ storageDir });
      await expect(preferences.resolveUserLocale('user-a', 'brasileiro')).resolves.toBe('pt');

      const preferenceFile = path.join(storageDir, 'user-locales.json');
      const persisted = JSON.parse(fs.readFileSync(preferenceFile, 'utf8')) as Record<string, string>;
      expect(persisted['user-a']).toBe('pt');
    } finally {
      fs.rmSync(storageDir, { recursive: true, force: true });
    }
  });

  it('switches the control shell on natural names', async () => {
    configureSessionLocaleStore(new InMemorySessionLocaleStore({ ttlMs: null }));
    controlShellLocales.setShellSessionLocale('brasileiro');
    expect(controlShellLocales.detectShellLocaleTag()).toBe('pt');

    controlShellLocales.setShellSessionLocale('americano');
    expect(controlShellLocales.detectShellLocaleTag()).toBe('en');

    controlShellLocales.clearShellSessionLocale();
  });
});

describe('resolveLocaleTag endonym resolution (data-driven natural names)', () => {
  it('resolves every registry locale by its native name, case-insensitively', () => {
    for (const [locale, endonym] of Object.entries(LOCALE_ENDONYMS)) {
      expect(resolveLocaleTag(endonym)).toBe(locale);
      expect(resolveLocaleTag(endonym.toUpperCase())).toBe(locale);
    }
  });

  it('matches endonyms accent-insensitively (NFD fold)', () => {
    expect(resolveLocaleTag('francais')).toBe('fr');
    expect(resolveLocaleTag('espanol')).toBe('es');
    expect(resolveLocaleTag('portugues')).toBe('pt');
    expect(resolveLocaleTag('english')).toBe('en');
  });

  it('resolves multi-word and CJK endonyms', () => {
    expect(resolveLocaleTag('Bahasa Indonesia')).toBe('id');
    expect(resolveLocaleTag('简体中文')).toBe('zh');
    expect(resolveLocaleTag('繁體中文')).toBe('zh-hant');
    expect(resolveLocaleTag('日本語')).toBe('ja');
  });

  it('keeps the endonym index bijective and conflict-free under the fold', () => {
    const fold = (text: string): string =>
      text.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const seen = new Map<string, string>();
    for (const [locale, endonym] of Object.entries(LOCALE_ENDONYMS)) {
      const key = fold(endonym);
      expect(seen.get(key) ?? locale).toBe(locale);
      seen.set(key, locale);
      expect(REGISTRY.has(key)).toBe(false);
      expect(REGIONAL_KEYS.has(key)).toBe(false);
    }
    for (const [key, locale] of Object.entries(NATURAL_LOCALE_ALIASES)) {
      const endonymLocale = seen.get(fold(key));
      expect(endonymLocale ?? locale).toBe(locale);
    }
  });

  it('flows endonyms through the language entry points', () => {
    expect(normalizeLocale('français')).toBe('fr');
    expect(normalizeLocale('Deutsch')).toBe('de');
    expect(new SafetyTierManager().resolveSafetyTier('français').canonical).toBe('fr');
  });
});
