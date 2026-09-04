import { shellDictionaryEn, type ShellDictionaryKey } from './en.js';
import { shellDictionaryPtBr } from './pt-BR.js';
import type { I18nPort } from '../ports.js';

export type ShellDictionary = Record<string, string>;

const dictionaryRegistry = new Map<string, ShellDictionary>([
  ['en', shellDictionaryEn],
  ['pt-br', shellDictionaryPtBr],
  ['pt', shellDictionaryPtBr],
]);

export function registerShellDictionary(localeTag: string, dictionary: ShellDictionary): void {
  const normalized = localeTag.toLowerCase().replace(/_/g, '-').trim();
  if (!normalized) return;
  dictionaryRegistry.set(normalized, dictionary);
  const prefix = normalized.split('-')[0];
  if (prefix && !dictionaryRegistry.has(prefix)) {
    dictionaryRegistry.set(prefix, dictionary);
  }
}

export function listSupportedShellLocales(): string[] {
  return Array.from(dictionaryRegistry.keys());
}

function resolveDictionary(localeTag: string | null | undefined): ShellDictionary {
  if (!localeTag) return shellDictionaryEn;
  const normalized = localeTag.toLowerCase().replace(/_/g, '-').trim();
  const exact = dictionaryRegistry.get(normalized);
  if (exact) return exact;
  const prefix = normalized.split('-')[0];
  if (prefix) {
    const prefixed = dictionaryRegistry.get(prefix);
    if (prefixed) return prefixed;
  }
  return shellDictionaryEn;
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

export function translateShellKey(key: string, localeTag?: string | null): string {
  const dict = resolveDictionary(localeTag ?? detectShellLocaleTag());
  if (key in dict) return dict[key] ?? shellDictionaryEn[key as ShellDictionaryKey] ?? key;
  return shellDictionaryEn[key as ShellDictionaryKey] ?? key;
}

export function createShellI18nPort(localeTag?: string | null): I18nPort {
  return {
    translate: (key: string, fallback: string): string => {
      const activeTag = localeTag ?? detectShellLocaleTag();
      const dict = resolveDictionary(activeTag);
      if (key in dict) return dict[key] ?? fallback;
      if (key in shellDictionaryEn) return (shellDictionaryEn as Record<string, string>)[key] ?? fallback;
      return fallback;
    },
  };
}

