/**
 * Universal Localization Contracts and Type Definitions.
 *
 * Defines strictly typed structures for all supported UI, channel,
 * engine, and administrative surfaces across the Zavorth runtime.
 */

export * from '../../i18n/contracts/localeSurfaceContracts.js';
export * from '../../i18n/contracts/localeServicesContracts.js';
export * from '../../i18n/contracts/localeCoreContracts.js';

import type {
  CommonTranslations,
  AppTranslations,
  ChatTranslations,
  ChannelTranslations,
  ProviderTranslations,
  MnemosTranslations,
  KanbanTranslations,
  AutoRepairTranslations,
  CodeGraphTranslations,
  DiffReviewTranslations,
  ApprovalTranslations,
  SettingsTranslations,
  ConnectionTranslations,
  BotTranslations,
  CommandsTranslations,
} from '../../i18n/contracts/localeSurfaceContracts.js';
import type {
  LegacyCatalogSection,
  PluginTipsSection,
  GatewayCatalogSection,
  ChannelApprovalSection,
} from '../../i18n/contracts/localeCoreContracts.js';
import type { ServicesTranslations } from '../../i18n/contracts/localeServicesContracts.js';

/**
 * The single locale registry for every surface (CLI, channels, desktop,
 * plugin OS, web control, AI gateway). Adding a language requires only a new
 * entry here plus its metadata records below; catalog content arrives through
 * build-time seeds or one-shot AI translation persisted at runtime.
 *
 * Tag policy: canonical tags are short lowercase BCP-47 (base plus optional
 * variant, e.g. 'en', 'pt', 'zh-hant'). Historical/regional forms such as
 * 'en-US', 'pt-BR' or 'zh-CN' never appear in this list — they resolve onto it
 * through LOCALE_ALIASES at lookup time.
 */
export const SUPPORTED_LOCALES = [
  'en',
  'pt',
  'es',
  'zh',
  'zh-hant',
  'ja',
  'de',
  'fr',
  'ru',
  'ko',
  'it',
  'ar',
  'tr',
  'uk',
  'af',
  'ga',
  'hu',
  'bg',
  'cs',
  'da',
  'fi',
  'he',
  'hi',
  'id',
  'ms',
  'nl',
  'no',
  'phi',
  'pl',
  'ro',
  'sk',
  'sv',
  'th',
  'vi',
  'bn',
  'el',
  'fa',
] as const;

export type SupportedLocale = typeof SUPPORTED_LOCALES[number];

/**
 * Historical and regional tags accepted as input and resolved onto the
 * canonical list. Keys are lowercase; script-aware Chinese variants map onto
 * 'zh-hant'. This table is the only place aliases may be declared.
 */
export const LOCALE_ALIASES: Record<string, SupportedLocale> = {
  'en-us': 'en',
  'en-gb': 'en',
  'en-ca': 'en',
  'en-au': 'en',
  'en-za': 'en',
  'en-in': 'en',
  'pt-br': 'pt',
  'pt-pt': 'pt',
  'es-es': 'es',
  'es-mx': 'es',
  'es-ar': 'es',
  'es-419': 'es',
  'fr-fr': 'fr',
  'fr-ca': 'fr',
  'de-de': 'de',
  'de-at': 'de',
  'de-ch': 'de',
  'it-it': 'it',
  'ja-jp': 'ja',
  'ko-kr': 'ko',
  'ru-ru': 'ru',
  'ru-by': 'ru',
  'ar-sa': 'ar',
  'ar-eg': 'ar',
  'ar-ae': 'ar',
  'zh-cn': 'zh',
  'zh-sg': 'zh',
  'zh-hans': 'zh',
  'zh-hans-cn': 'zh',
  'zh-tw': 'zh-hant',
  'zh-hk': 'zh-hant',
  'zh-mo': 'zh-hant',
  'zh-hant-tw': 'zh-hant',
  'zh-hant-hk': 'zh-hant',
  'uk-ua': 'uk',
  'tr-tr': 'tr',
  'pl-pl': 'pl',
  'th-th': 'th',
  'vi-vn': 'vi',
  'nl-nl': 'nl',
  'id-id': 'id',
  'hi-in': 'hi',
  'ms-my': 'ms',
  'bg-bg': 'bg',
  'cs-cz': 'cs',
  'da-dk': 'da',
  'fi-fi': 'fi',
  'he-il': 'he',
  'el-gr': 'el',
  'bn-bd': 'bn',
  'fa-ir': 'fa',
  'ro-ro': 'ro',
  'sk-sk': 'sk',
  'sv-se': 'sv',
  'hu-hu': 'hu',
  'af-za': 'af',
  'ga-ie': 'ga',
  'no-no': 'no',
  'nb-no': 'no',
  'nn-no': 'no',
  'fil-ph': 'phi',
  // Standard ISO/IANA language codes for Filipino/Tagalog: the registry
  // carries the locale under its own 'phi' tag, so the codes users actually
  // type (ZAVORTH_LANG=fil, LANG=tl_PH) must resolve onto it instead of
  // silently falling back to English.
  'fil': 'phi',
  'tl': 'phi',
};

/**
 * Colloquial language names accepted as locale input. Values are
 * canonical registry tags only — regional forms (pt-BR, pt-PT, en-US) resolve
 * onto the canonical pair through LOCALE_ALIASES, so every natural name maps
 * to exactly one registry locale and can never be ambiguous.
 */
export const NATURAL_LOCALE_ALIASES: Readonly<Record<string, SupportedLocale>> = {
  americano: 'en',
  brasileiro: 'pt',
  europeu: 'pt',
  ingles: 'en',
};

/**
 * Locales whose catalogs are curated in this repository: the English source
 * and its parity-gated counterpart (`npm run i18n:check`). Machine
 * translation never writes these; every other registry locale is
 * best-effort (AI-translated on demand, may be partial without breaking
 * anything). Phase U1 promotes 'pt' into the curated pair because the
 * unified failure-presentation copy ships human-translated PT.
 */
export const CURATED_LOCALES = ['en', 'pt'] as const;

export const RTL_LOCALES = new Set<SupportedLocale>(['ar', 'he', 'fa']);

/**
 * Registry-owned endonym overrides. Codes CLDR does not know (phi) and
 * native names whose canonical long form is preferred over the CLDR
 * short display (zh, id, ms), or whose CLDR name differs between server
 * and browser runtimes (ga), stay declared here; every other endonym
 * resolves from the runtime's Unicode CLDR data (Intl.DisplayNames).
 */
const MANUAL_LOCALE_ENDONYMS: Partial<Record<SupportedLocale, string>> = {
  phi: 'Filipino',
  ga: 'Gaeilge',
  zh: '简体中文',
  id: 'Bahasa Indonesia',
  ms: 'Bahasa Melayu',
};

function nativeEndonymFromRuntime(locale: SupportedLocale): string | null {
  try {
    const displayLocale = locale === 'zh-hant' ? 'zh-Hant' : locale;
    const display = new Intl.DisplayNames([displayLocale], { type: 'language' }).of(displayLocale);
    if (!display || display.toLowerCase() === locale) {
      return null;
    }
    return display;
  } catch {
    return null;
  }
}

function capitalizeEndonym(display: string): string {
  return display.charAt(0).toLocaleUpperCase() + display.slice(1);
}

/**
 * Native language names resolve from the runtime's Unicode CLDR data
 * (Intl.DisplayNames); the manual table above only fills codes CLDR does
 * not know, so the registry can never drift from the platform dictionary.
 */
export const LOCALE_ENDONYMS: Record<SupportedLocale, string> = Object.fromEntries(
  SUPPORTED_LOCALES.map((locale) => [
    locale,
    capitalizeEndonym(
      MANUAL_LOCALE_ENDONYMS[locale] ?? nativeEndonymFromRuntime(locale) ?? locale,
    ),
  ]),
) as Record<SupportedLocale, string>;

/** Case-insensitive, accent-insensitive natural-name key (NFD fold). */
function foldNaturalKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Reverse endonym index: every registry locale resolves by its
 * native name ("français" → fr, "日本語" → ja, "简体中文" → zh), derived from
 * LOCALE_ENDONYMS so the registry stays the single source of truth.
 */
const ENDONYM_LOOKUP: ReadonlyMap<string, SupportedLocale> = (() => {
  const index = new Map<string, SupportedLocale>();
  for (const [locale, endonym] of Object.entries(LOCALE_ENDONYMS)) {
    const key = foldNaturalKey(endonym);
    if (key && !index.has(key)) {
      index.set(key, locale as SupportedLocale);
    }
  }
  return index;
})();

/** Regional flag codes paired with each registry tag for display surfaces. */
export const LOCALE_FLAGS: Record<SupportedLocale, string> = {
  en: 'US',
  pt: 'PT',
  es: 'ES',
  zh: 'CN',
  'zh-hant': 'TW',
  ja: 'JP',
  de: 'DE',
  fr: 'FR',
  ru: 'RU',
  ko: 'KR',
  it: 'IT',
  ar: 'AR',
  tr: 'TR',
  uk: 'UA',
  af: 'ZA',
  ga: 'IE',
  hu: 'HU',
  bg: 'BG',
  cs: 'CZ',
  da: 'DK',
  fi: 'FI',
  he: 'IL',
  hi: 'IN',
  id: 'ID',
  ms: 'MY',
  nl: 'NL',
  no: 'NO',
  phi: 'PH',
  pl: 'PL',
  ro: 'RO',
  sk: 'SK',
  sv: 'SE',
  th: 'TH',
  vi: 'VN',
  bn: 'BD',
  el: 'GR',
  fa: 'IR',
};

/**
 * Resolve any accepted input tag (canonical, alias, plain base, colloquial
 * name, or native endonym) onto the canonical registry list.
 */
export function resolveLocaleTag(tag: string): SupportedLocale | null {
  const clean = tag.trim().toLowerCase().split('.')[0]?.replaceAll('_', '-') ?? '';
  if (!clean) {
    return null;
  }
  const aliased = LOCALE_ALIASES[clean];
  if (aliased) {
    return aliased;
  }
  if ((SUPPORTED_LOCALES as readonly string[]).includes(clean)) {
    return clean as SupportedLocale;
  }
  const base = clean.split('-')[0] ?? '';
  if ((SUPPORTED_LOCALES as readonly string[]).includes(base)) {
    return base as SupportedLocale;
  }
  const aliasedBase = LOCALE_ALIASES[base];
  if (aliasedBase) {
    return aliasedBase;
  }
  const natural = NATURAL_LOCALE_ALIASES[clean];
  if (natural) {
    return natural;
  }
  const endonym = ENDONYM_LOOKUP.get(foldNaturalKey(clean));
  if (endonym) {
    return endonym;
  }
  return null;
}

export interface LocalizationCatalog {
  common: CommonTranslations;
  app: AppTranslations;
  chat: ChatTranslations;
  channels: ChannelTranslations;
  providers: ProviderTranslations;
  mnemos: MnemosTranslations;
  kanban: KanbanTranslations;
  autoRepair: AutoRepairTranslations;
  codeGraph: CodeGraphTranslations;
  diffReview: DiffReviewTranslations;
  approvals: ApprovalTranslations;
  settings: SettingsTranslations;
  connections?: ConnectionTranslations;
  /** Migrated surface catalogs served previously by src/i18n YAML catalogs. */
  legacy?: LegacyCatalogSection;
  /** Migrated plugin load tips served previously by src/services/plugin-i18n. */
  pluginTips?: PluginTipsSection;
  /** Channel approval prompt/receipt copy resolved through the localization facade. */
  approval?: ChannelApprovalSection;
  /** Migrated AI-gateway HTTP surface catalogs from src/i18n/catalogs/gateway/messages (moved under the canonical catalog). */
  gateway?: GatewayCatalogSection;
  /**
   * Product chrome for the offline bin layer (help screen and native panels).
   * Flat dotted keys; served to bin/lib through the generated
   * bin/lib/i18n-strings.json table (scripts/generate-bin-i18n-table.ts).
   */
  native?: Readonly<Record<string, string>>;
  /** Autonomous living bot/persona interactions and pipeline command copy. */
  bot?: BotTranslations;
  /** Builtin command copy (slash/typed/natural-language command families). */
  commands?: CommandsTranslations;
  /** Unified service-layer copy (approval cards, self-modification receipts). */
  services?: ServicesTranslations;
  /**
   * Unified Command Architecture copy. `command` holds descriptions keyed by
   * the canonical catalog's descriptionKeys (`command.<root>.description`,
   * `command.<root>.<sub>`); `cli` holds terminal-shell and panel copy
   * (`cli.shell.*`, `cli.command.*`, `cli.panel.*`). Both are nested string
   * maps consumed through the localization facade.
   */
  command?: Readonly<Record<string, unknown>>;
  cli?: Readonly<Record<string, unknown>>;
}
