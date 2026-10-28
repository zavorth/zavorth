/**
 * Locale Contracts stub — development only.
 * The real implementation lives in src/i18n/localization/localeContracts.ts
 */

export const SUPPORTED_LOCALES = [
  'en', 'pt', 'es', 'zh', 'zh-hant', 'ja', 'de', 'fr', 'ru', 'ko',
  'it', 'ar', 'tr', 'uk', 'af', 'ga', 'hu', 'bg', 'cs', 'da', 'fi',
  'he', 'hi', 'id', 'ms', 'nl', 'no', 'phi', 'pl', 'ro', 'sk', 'sv',
] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_ENDONYMS: Record<SupportedLocale, string> = {
  en: 'English',
  pt: 'Português',
  es: 'Español',
  zh: '中文',
  'zh-hant': '繁體中文',
  ja: '日本語',
  de: 'Deutsch',
  fr: 'Français',
  ru: 'Русский',
  ko: '한국어',
  it: 'Italiano',
  ar: 'العربية',
  tr: 'Türkçe',
  uk: 'Українська',
  af: 'Afrikaans',
  ga: 'Gaeilge',
  hu: 'Magyar',
  bg: 'Български',
  cs: 'Čeština',
  da: 'Dansk',
  fi: 'Suomi',
  he: 'עברית',
  hi: 'हिन्दी',
  id: 'Bahasa Indonesia',
  ms: 'Bahasa Melayu',
  nl: 'Nederlands',
  no: 'Norsk',
  phi: 'Filipino',
  pl: 'Polski',
  ro: 'Română',
  sk: 'Slovenčina',
  sv: 'Svenska',
};

export const LOCALE_FLAGS: Record<SupportedLocale, string> = {
  en: '🇺🇸',
  pt: '🇧🇷',
  es: '🇪🇸',
  zh: '🇨🇳',
  'zh-hant': '🇹🇼',
  ja: '🇯🇵',
  de: '🇩🇪',
  fr: '🇫🇷',
  ru: '🇷🇺',
  ko: '🇰🇷',
  it: '🇮🇹',
  ar: '🇸🇦',
  tr: '🇹🇷',
  uk: '🇺🇦',
  af: '🇿🇦',
  ga: '🇮🇪',
  hu: '🇭🇺',
  bg: '🇧🇬',
  cs: '🇨🇿',
  da: '🇩🇰',
  fi: '🇫🇮',
  he: '🇮🇱',
  hi: '🇮🇳',
  id: '🇮🇩',
  ms: '🇲🇾',
  nl: '🇳🇱',
  no: '🇳🇴',
  phi: '🇵🇭',
  pl: '🇵🇱',
  ro: '🇷🇴',
  sk: '🇸🇰',
  sv: '🇸🇪',
};

export const RTL_LOCALES: ReadonlySet<SupportedLocale> = new Set(['ar', 'he']);

export interface GatewayCatalogSection {
  readonly common: Record<string, string>;
  readonly app: Record<string, string>;
  readonly chat: Record<string, string>;
  readonly channel: Record<string, string>;
  readonly provider: Record<string, string>;
  readonly mnemos: Record<string, string>;
  readonly kanban: Record<string, string>;
  readonly autoRepair: Record<string, string>;
  readonly codeGraph: Record<string, string>;
  readonly diffReview: Record<string, string>;
  readonly approval: Record<string, string>;
  readonly settings: Record<string, string>;
  readonly connection: Record<string, string>;
  readonly bot: Record<string, string>;
  readonly commands: Record<string, string>;
}

export interface LegacyCatalogSection {
  readonly [key: string]: string;
}

export interface PluginTipsSection {
  readonly [key: string]: string;
}

export interface ChannelApprovalSection {
  readonly [key: string]: string;
}