/**
 * Dynamic AI translation for the CLI copy sections.
 *
 * Curated locales (English base, Portuguese) hold repository-owned copy.
 * Every other locale is an equal citizen: its `cli`/`command` sections are
 * translated on demand by the LLM bridge (falling back to the English
 * seeds the catalogs already carry) and registered as a dynamic catalog,
 * which `resolveInLocale` ranks ahead of the builtin one. The on-demand
 * service persists translations to disk, so later starts translate only
 * what is missing. Best-effort: no provider or a failure degrades to
 * English, never crashes the CLI.
 */

import { getI18nService } from '../../../../i18n/ZavorthI18nService.js';
import type { LocalizationCatalog } from '../../../../services/localization/localeContracts.js';
import { CURATED_LOCALES } from '../../../../services/localization/localeContracts.js';

/** Flatten a nested section into `dotted.key -> string` for the translator. */
function flattenSection(value: unknown, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  if (typeof value === 'string') {
    if (prefix) out[prefix] = value;
    return out;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      flattenSection(child, prefix ? `${prefix}.${key}` : key, out);
    }
  }
  return out;
}

/** Rebuild a nested section from the translator's flat result. */
function nestSection(flat: Record<string, string>): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split('.');
    let cursor = root;
    for (let index = 0; index < parts.length - 1; index += 1) {
      const part = parts[index];
      if (!cursor[part] || typeof cursor[part] !== 'object') {
        cursor[part] = {};
      }
      cursor = cursor[part] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = value;
  }
  return root;
}

function pickPrefixed(flat: Record<string, string>, prefix: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(flat)) {
    if (key.startsWith(`${prefix}.`)) {
      out[key] = value;
    }
  }
  return out;
}

async function buildOnDemand(): Promise<{
  translate: (locale: string, entries: Record<string, string>) => Promise<Record<string, string>>;
  register: (locale: string, catalog: LocalizationCatalog) => void;
} | null> {
  try {
    const { ZavorthOnDemandTranslationService } = await import(
      '../../../../services/localization/ZavorthOnDemandTranslationService.js'
    );
    const { ZavorthLlmTranslationBridge } = await import(
      '../../../../services/localization/ZavorthLlmTranslationBridge.js'
    );
    const { TranslationMemory } = await import(
      '../../../../services/localization/translation-memory.js'
    );
    const { TranslationCoverageCollector } = await import(
      '../../../../services/localization/coverage-metrics.js'
    );
    const onDemand = new ZavorthOnDemandTranslationService({
      providerBridge: new ZavorthLlmTranslationBridge(),
      translationMemory: new TranslationMemory(),
      coverageCollector: new TranslationCoverageCollector(),
    });
    // The facade's own service instance: resolveInLocale ranks dynamic
    // catalogs first, so registering there is what makes t() resolve them.
    const store = getI18nService().getLocalizationService();
    return {
      translate: (locale, entries) => onDemand.getOrTranslateStrings(locale, entries),
      register: (locale, catalog) => store.registerDynamicCatalog(locale, catalog),
    };
  } catch {
    return null;
  }
}

/**
 * Translate and register the active locale's CLI copy. Returns what
 * happened: curated (the policy-curated locale, AI refused),
 * translated (merged catalog content + new AI strings), unchanged (the
 * locale's catalog already carries non-English copy — AI never touches
 * repository-owned content), or unavailable (no provider).
 */
export async function primeCliTranslations(locale?: string): Promise<{
  locale: string;
  status: 'curated' | 'translated' | 'unavailable' | 'unchanged';
  keys: number;
}> {
  const i18n = getI18nService();
  const target = (locale || i18n.getLocale()).toLowerCase();
  if (CURATED_LOCALES.includes(target as typeof CURATED_LOCALES[number])) {
    return { locale: target, status: 'curated', keys: 0 };
  }

  const english = {
    ...flattenSection(i18n.getNamespaceSection('cli', 'en'), 'cli'),
    ...flattenSection(i18n.getNamespaceSection('command', 'en'), 'command'),
  };
  if (Object.keys(english).length === 0) {
    return { locale: target, status: 'unchanged', keys: 0 };
  }

  // Content the locale's builtin catalog already owns is repository-quality:
  // keep it, translate only the keys that are missing or still carry the
  // English seed. A locale whose catalog is majority non-English owns its
  // copy (cognates like "Backup" are legitimate pt words, not untranslated
  // seeds) and is skipped entirely; a skeleton that is majority the English
  // seed is a translation target.
  const own = {
    ...flattenSection(i18n.getNamespaceSection('cli', target), 'cli'),
    ...flattenSection(i18n.getNamespaceSection('command', target), 'command'),
  };
  const seeds = Object.keys(english);
  const differing = seeds.filter((key) => own[key] && own[key] !== english[key]).length;
  if (differing * 2 >= seeds.length) {
    return { locale: target, status: 'unchanged', keys: seeds.length };
  }
  const pending: Record<string, string> = {};
  for (const key of seeds) {
    const ownValue = own[key];
    if (!ownValue || ownValue === english[key]) {
      pending[key] = english[key];
    }
  }

  const services = await buildOnDemand();
  if (!services) {
    return { locale: target, status: 'unavailable', keys: 0 };
  }
  let translated: Record<string, string>;
  try {
    translated = await services.translate(target, pending);
  } catch {
    return { locale: target, status: 'unavailable', keys: 0 };
  }
  const merged: Record<string, string> = { ...own, ...translated };
  if (Object.keys(merged).length === 0) {
    return { locale: target, status: 'unavailable', keys: 0 };
  }
  const catalog = {
    cli: nestSection(pickPrefixed(merged, 'cli')),
    command: nestSection(pickPrefixed(merged, 'command')),
  } as unknown as LocalizationCatalog;
  services.register(target, catalog);
  return { locale: target, status: 'translated', keys: Object.keys(merged).length };
}
