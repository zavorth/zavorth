import { DEFAULT_LOCALE } from './types.js';
import type { LocaleSource } from './types.js';
import { resolveLocaleTag } from './localization/localeContracts.js';
import { getSessionLocale } from './localization/session-locale.js';

const ENV_PRIORITY = [
  'ZAVORTH_LANG',
  'LC_ALL',
  'LC_MESSAGES',
  'LANG',
  'LANGUAGE',
  'USERLANGUAGE',
  'USER_LANGUAGE',
] as const;

/**
 * Normalize any input tag onto the canonical registry list. Unknown but
 * well-formed tags pass through untouched so on-demand (AI-translated)
 * resolution can still accept them; only empty input falls back to the
 * default locale.
 */
export function normalizeLocale(input: string | null | undefined): string {
  const raw = String(input || '')
    .trim()
    .toLowerCase()
    .replaceAll('_', '-');
  if (!raw) return DEFAULT_LOCALE;
  // `C`, `POSIX`, and `C.UTF-8` are process locales, not languages. Treating
  // them as tags leaks host configuration into persisted preferences (for
  // example "- **UI language:** c.utf-8" in USER.md on Linux CI).
  if (/^(?:c|posix)(?:[.-].*)?$/.test(raw)) return DEFAULT_LOCALE;

  return resolveLocaleTag(raw) ?? raw;
}

export function resolveFromEnv(env?: Record<string, string | undefined>): string {
  if (!env) return '';
  for (const key of ENV_PRIORITY) {
    const value = env[key];
    if (value && value.trim()) return value.trim();
  }
  return '';
}

export function resolveFromNavigator(): string {
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language;
  }
  return '';
}

/**
 * Resolution ladder: an explicit per-call request wins, then the ephemeral
 * session override, then the request cookie, the request header,
 * and the environment. Session overrides never touch persisted preferences.
 */
export function resolveLocale(source: LocaleSource, fallback: string = DEFAULT_LOCALE): string {
  const raw =
    source.explicitLocale ||
    getSessionLocale() ||
    source.cookie ||
    source.header ||
    resolveFromEnv(source.env);
  return normalizeLocale(raw) || fallback;
}
