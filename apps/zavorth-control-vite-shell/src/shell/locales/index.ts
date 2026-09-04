import { shellDictionaryEn, type ShellDictionaryKey } from './en.js';
import { shellDictionaryPtBr } from './pt-BR.js';
import type { I18nPort } from '../ports.js';

function resolveLocaleTag(tag: string | null | undefined): 'pt-BR' | 'en' {
  if (!tag) return 'en';
  const normalized = tag.toLowerCase().replace('_', '-');
  if (normalized === 'pt-br' || normalized === 'pt' || normalized.startsWith('pt-')) return 'pt-BR';
  return 'en';
}

export function detectShellLocaleTag(): string {
  try {
    const stored = window.localStorage?.getItem('zavorth.control.locale');
    if (stored && stored !== 'system') return stored;
  } catch {
    // Fall through to navigator detection.
  }
  try {
    return window.navigator?.language ?? 'en';
  } catch {
    return 'en';
  }
}

export function translateShellKey(key: ShellDictionaryKey, localeTag?: string | null): string {
  const resolved = resolveLocaleTag(localeTag ?? detectShellLocaleTag());
  if (resolved === 'pt-BR') return shellDictionaryPtBr[key] ?? shellDictionaryEn[key];
  return shellDictionaryEn[key];
}

export function createShellI18nPort(localeTag?: string | null): I18nPort {
  return {
    translate: (key: string, fallback: string): string => {
      const candidate = key as ShellDictionaryKey;
      if (candidate in shellDictionaryEn) return translateShellKey(candidate, localeTag);
      return fallback;
    },
  };
}
