export type SupportedLocale = string;

export type LocaleNamespace =
  | 'common'
  | 'cli'
  | 'errors'
  | 'zavorthControl'
  | 'desktop'
  | 'telegram'
  | 'services'
  | 'onboarding'
  | 'quickstart'
  | 'trust-loop'
  | 'execution';

export type InterpolationVars = Record<string, string | number>;

export interface NestedDict {
  [key: string]: string | NestedDict;
}

export type I18nRuntime = {
  locale?: string | null;
  config?: { zavorthLocale?: string | null };
};

export type TranslationOptions = {
  vars?: InterpolationVars;
  fallback?: string;
  locale?: string | null;
};

export type LocaleSource = {
  explicitLocale?: string | null;
  env?: Record<string, string | undefined>;
  cookie?: string | null;
  header?: string | null;
};

import { SUPPORTED_LOCALES } from '../services/localization/localeContracts.js';

export const DEFAULT_LOCALE = 'en';

/** Derived from the unified registry — never re-declared here. */
export const KNOWN_LOCALES: readonly string[] = SUPPORTED_LOCALES;

export const NAMESPACE_LIST: readonly LocaleNamespace[] = [
  'common', 'cli', 'errors', 'zavorthControl',
  'desktop', 'telegram', 'services', 'onboarding', 'quickstart',
  'trust-loop', 'execution',
] as const;
