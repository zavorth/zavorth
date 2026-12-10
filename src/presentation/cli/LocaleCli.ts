/**
 * Zavorth CLI Locale Management Subcommand.
 *
 * Lightweight secondary CLI namespace for inspecting, setting, and generating
 * native localization catalogs via the universal localization engine.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { ZavorthLocalizationService } from '../../i18n/localization/ZavorthLocalizationService.js';
import { ZavorthOnDemandTranslationService } from '../../i18n/localization/ZavorthOnDemandTranslationService.js';
import type { TranslationProviderBridge } from '../../i18n/localization/ZavorthOnDemandTranslationService.js';
import { TranslationMemory } from '../../i18n/localization/translation-memory.js';
import { TranslationCoverageCollector } from '../../i18n/localization/coverage-metrics.js';
import { ZavorthLlmTranslationBridge } from '../../i18n/localization/ZavorthLlmTranslationBridge.js';
import { BUILTIN_CATALOGS, ENGLISH_CATALOG } from '../../i18n/catalogs/index.js';
import { envString } from '@zavorth/config/runtimeEnv';
import {
  identifyLocaleTag,
  looksLikeRawLocaleTag,
} from '../../i18n/localization/aiLocaleIdentifier.js';
import {
  SUPPORTED_LOCALES,
  LOCALE_ENDONYMS,
  RTL_LOCALES,
  resolveLocaleTag,
  type SupportedLocale,
} from '../../i18n/localization/localeContracts.js';
import { logger } from '../../logger.js';

/**
 * Every LLM call this namespace makes (locale identification, catalog
 * synthesis, single-leaf refinement) goes through one bridge wiring so
 * ZAVORTH_I18N_PROVIDER / ZAVORTH_I18N_MODEL always reach the runtime.
 */
function createLocaleCliTranslationBridge(): ZavorthLlmTranslationBridge {
  return new ZavorthLlmTranslationBridge(
    envString('ZAVORTH_I18N_PROVIDER') || undefined,
    envString('ZAVORTH_I18N_MODEL') || undefined,
  );
}

export async function runLocaleCli(argv: string[], printFn: (line: string) => void = (l) => process.stdout.write(`${l}\n`)): Promise<number> {
  const sub = String(argv[0] || 'list').toLowerCase();
  const target = String(argv[1] || '').trim();
  const localizationService = new ZavorthLocalizationService();

  const resolveCliTarget = async (
    raw: string,
    identificationBridge?: TranslationProviderBridge,
  ): Promise<string | null> => {
    const cleaned = raw.trim().toLowerCase();
    const direct = resolveLocaleTag(cleaned);
    if (direct) {
      return direct;
    }
    if (looksLikeRawLocaleTag(cleaned)) {
      return null;
    }
    const identified = await identifyLocaleTag(cleaned, {
      bridge: identificationBridge ?? createLocaleCliTranslationBridge(),
    });
    return identified?.canonical ?? null;
  };

  switch (sub) {
    case 'list':
    case 'ls': {
      printFn('\n\x1b[1m\x1b[36mZavorth Supported Locales\x1b[0m\n');
      printFn('IconCode        Name / Endonym             RTL');
      printFn('──────────────────────────────────────────────');
      for (const loc of SUPPORTED_LOCALES) {
        const endonym = LOCALE_ENDONYMS[loc] || loc;
        const isRtl = RTL_LOCALES.has(loc) ? '✓ (RTL)' : '—';
        const isCurrent = localizationService.getLocale() === loc ? ' \x1b[32m(current)\x1b[0m' : '';
        printFn(`${loc.padEnd(12)}${endonym.padEnd(27)}${isRtl}${isCurrent}`);
      }
      printFn('\nTip: Run `zavorth locale add <code_or_language>` to generate a new language catalog via AI.\n');
      return 0;
    }

    case 'get':
    case 'current': {
      printFn(localizationService.getLocale());
      return 0;
    }

    case 'set': {
      if (!target) {
        printFn('Error: Please provide a locale code or language name. Example: `zavorth locale set es`');
        return 1;
      }
      const normalized = await resolveCliTarget(target);
      if (!normalized) {
        printFn(`\x1b[31mCould not resolve "${target}" to a supported locale. Run \`zavorth locale list\` for options.\x1b[0m`);
        return 1;
      }
      localizationService.setLocale(normalized as SupportedLocale);
      printFn(`\x1b[32m✔ Active locale set to: ${normalized} (${LOCALE_ENDONYMS[normalized as SupportedLocale] || normalized})\x1b[0m`);
      return 0;
    }

    case 'add':
    case 'translate':
    case 'gen':
    case 'generate': {
      if (!target) {
        printFn('Error: Please specify the target language code or name. Example: `zavorth locale add sv`');
        return 1;
      }
      const englishBase = resolveEnglishBaseLocale();
      if (!englishBase) {
        printFn(`\x1b[31m✖ No translatable source locale could be resolved for "${target}". Run \`zavorth locale list\` for options.\x1b[0m`);
        return 1;
      }
      // One identification pass per input: the shared bridge observes every
      // provider call this command makes, identification included.
      const providerBridge = createLocaleCliTranslationBridge();
      const resolved = await resolveCliTarget(target, providerBridge);
      const registryTag = resolved ? resolveLocaleTag(resolved) : null;
      if (!registryTag) {
        printFn(`\x1b[31m✖ Could not resolve "${target}" to a supported translatable locale. Run \`zavorth locale list\` for options.\x1b[0m`);
        return 1;
      }
      if (registryTag === englishBase) {
        printFn(`\x1b[31m✖ "${target}" resolves to the English source locale itself; there is nothing to translate. Run \`zavorth locale list\` for other languages.\x1b[0m`);
        return 1;
      }
      const targetTag = registryTag;
      printFn(`\x1b[33m⏳ Generating localization catalog for "${targetTag}" via AI translation engine...\x1b[0m`);
      const storageDir = path.join(os.homedir(), '.zavorth', 'locales');
      const cacheBefore = snapshotLocaleCacheFiles(storageDir, targetTag);
      const onDemandService = new ZavorthOnDemandTranslationService({
        providerBridge,
        translationMemory: new TranslationMemory(),
        coverageCollector: new TranslationCoverageCollector(),
      });
      const catalog = await onDemandService.getOrTranslateCatalog(targetTag);
      const cacheAfter = snapshotLocaleCacheFiles(storageDir, targetTag);
      const baseline = localizationService.getCatalog(englishBase);
      const leafComparison = countCatalogLeafComparison(baseline, catalog);
      const route = providerBridge.getLastRoute();
      const outcome = classifyCatalogGenerationOutcome({
        totalLeaves: leafComparison.totalLeaves,
        identicalLeaves: leafComparison.identicalLeaves,
        changedCacheFiles: diffLocaleCacheFiles(cacheBefore, cacheAfter),
        preExistingCacheFiles: cacheBefore.size,
        providerCalls: route.calls,
        catalogBackedLocale: Object.prototype.hasOwnProperty.call(BUILTIN_CATALOGS, targetTag),
      });
      const isRtl = localizationService.isRtl(targetTag);
      if (outcome.kind === 'untranslated-fallback') {
        printFn(`\x1b[31m✖ No translation was produced (provider call unavailable or failed). The active catalog for ${targetTag} would still be English.\x1b[0m`);
        printObservedRoute(printFn, route, 'no provider call was made');
        return 1;
      }
      if (outcome.kind === 'catalog-served') {
        printFn(`\x1b[32m✔ ${targetTag} has a repository catalog; serving the shipped catalog (no AI translation needed).\x1b[0m`);
        printFn(`  Translated leaves: ${outcome.translatedLeaves}/${outcome.totalLeaves}`);
        printFn(`  RTL detected: ${isRtl ? 'Yes' : 'No'}`);
        printObservedRoute(printFn, route, 'repository catalog; no AI call needed');
        return 0;
      }
      if (outcome.kind === 'cache-served') {
        printFn(`\x1b[32m✔ Catalog already up to date (fingerprint cache hit) for "${targetTag}".\x1b[0m`);
        printFn(`  Translated leaves: ${outcome.translatedLeaves}/${outcome.totalLeaves}`);
        printFn(`  RTL detected: ${isRtl ? 'Yes' : 'No'}`);
        printObservedRoute(printFn, route, 'cache-served');
        return 0;
      }
      if (outcome.kind === 'memory-served') {
        printFn(`\x1b[32m✔ Catalog already available for "${targetTag}" (served from persistent translation memory; no provider call needed).\x1b[0m`);
        printFn(`  Translated leaves: ${outcome.translatedLeaves}/${outcome.totalLeaves}`);
        printFn(`  RTL detected: ${isRtl ? 'Yes' : 'No'}`);
        printObservedRoute(printFn, route, 'served from translation memory');
        return 0;
      }
      printFn(`\x1b[32m✔ Translated catalog for "${targetTag}" produced with AI validation.\x1b[0m`);
      printFn(`  Translated leaves: ${outcome.translatedLeaves}/${outcome.totalLeaves}`);
      printFn(`  Cache files created/updated: ${outcome.changedCacheFiles}`);
      printFn(`  RTL detected: ${isRtl ? 'Yes' : 'No'}`);
      printObservedRoute(printFn, route, 'no completed provider call');
      return 0;
    }

    case 'fix':
    case 'improve': {
      const localeArg = String(argv[1] || '').trim();
      const keyArg = String(argv[2] || '').trim();
      const styleNote = argv.slice(3).join(' ').trim();
      if (!localeArg || !keyArg) {
        printFn('Error: IconUsage: zavorth locale fix <locale> <key|excerpt> [style note]');
        printFn('Example: zavorth locale fix pt common.save "soa robótico, mais natural"');
        return 1;
      }
      const locale = resolveLocaleTag(localeArg);
      if (!locale || locale === 'en') {
        printFn(`\x1b[31m"${localeArg}" is not a translatable registry locale.\x1b[0m`);
        return 1;
      }
      const catalog = localizationService.getCatalog(locale);
      const sourceCatalog = localizationService.getCatalog('en');
      const leaf = findLeafByKeyOrExcerpt(catalog as unknown as Record<string, unknown>, keyArg);
      const sourceLeaf = findLeafByKeyOrExcerpt(sourceCatalog as unknown as Record<string, unknown>, keyArg);
      if (!leaf || !sourceLeaf) {
        printFn(`\x1b[31mNo catalog leaf matches "${keyArg}" in ${locale}.\x1b[0m`);
        return 1;
      }
      if (leaf.value === sourceLeaf.value) {
        printFn(`\x1b[33mThat key is currently serving English; nothing to refine.\x1b[0m`);
        return 0;
      }
      printFn(`\x1b[33mRefining ${locale} leaf "${leaf.path}" with your feedback...\x1b[0m`);
      const service = new ZavorthOnDemandTranslationService({
        providerBridge: createLocaleCliTranslationBridge(),
        translationMemory: new TranslationMemory(),
        coverageCollector: new TranslationCoverageCollector(),
      });
      const result = await service.refineTranslation({
        locale,
        source: sourceLeaf.value,
        current: leaf.value,
        styleNote: styleNote || undefined,
      });
      if (!result) {
        printFn(`\x1b[31mThe refinement failed validation; the current translation stays.\x1b[0m`);
        return 1;
      }
      printFn(`\x1b[36m  before: ${result.previous}\x1b[0m`);
      printFn(`\x1b[32m  after:  ${result.refined}\x1b[0m`);
      const updated = replaceLeafValue(catalog as unknown as Record<string, unknown>, leaf.path, result.refined);
      if (updated) {
        localizationService.registerDynamicCatalog(locale, updated as never);
        printFn(`\x1b[32m✔ Translation improved for the active session. Run with the desktop/runtime bridge to persist to the builtin catalog.\x1b[0m`);
      }
      return 0;
    }

    default: {
      printFn('IconUsage: zavorth locale <list|get|set|add|fix> [target]');
      printFn('Commands:');
      printFn('  list             List all supported native and cached locales');
      printFn('  get              Print the active system/configured locale');
      printFn('  set <locale>     Set the active locale preference');
      printFn('  add <locale>     Generate and cache a new language catalog via AI');
      printFn('  fix <locale> <key|excerpt> [note]   Refine one translation with your feedback');
      return 0;
    }
  }
}

interface CatalogLeaf {
  readonly path: string;
  readonly value: string;
}

/**
 * The English source-of-truth locale: the registry tag whose builtin catalog
 * is the fallback English catalog object itself. Derived from the registry —
 * never a hardcoded tag — so re-keying the source locale keeps every CLI
 * honesty check truthful.
 */
function resolveEnglishBaseLocale(): SupportedLocale | null {
  for (const locale of SUPPORTED_LOCALES) {
    if (BUILTIN_CATALOGS[locale] === ENGLISH_CATALOG) {
      return locale;
    }
  }
  return null;
}

/** Recursive leaf comparison of a candidate catalog against a baseline catalog. */
export interface CatalogLeafComparison {
  readonly totalLeaves: number;
  readonly identicalLeaves: number;
}

/**
 * Counts every string leaf in the baseline and how many of those paths hold
 * an identical value in the candidate. Missing candidate leaves count as
 * translated (not identical), so an all-English result is detectable.
 */
export function countCatalogLeafComparison(baseline: unknown, candidate: unknown): CatalogLeafComparison {
  let totalLeaves = 0;
  let identicalLeaves = 0;
  const walk = (baselineNode: unknown, candidateNode: unknown): void => {
    if (typeof baselineNode === 'string') {
      totalLeaves += 1;
      if (candidateNode === baselineNode) {
        identicalLeaves += 1;
      }
      return;
    }
    if (!baselineNode || typeof baselineNode !== 'object' || Array.isArray(baselineNode)) {
      return;
    }
    const baselineRecord = baselineNode as Record<string, unknown>;
    const candidateRecord =
      candidateNode && typeof candidateNode === 'object' && !Array.isArray(candidateNode)
        ? (candidateNode as Record<string, unknown>)
        : {};
    for (const key of Object.keys(baselineRecord)) {
      walk(baselineRecord[key], candidateRecord[key]);
    }
  };
  walk(baseline, candidate);
  return { totalLeaves, identicalLeaves };
}

/** Observable facts about one catalog-generation run, gathered after the service call. */
export interface CatalogGenerationEvidence {
  readonly totalLeaves: number;
  readonly identicalLeaves: number;
  /** Cache files created or modified during the run. */
  readonly changedCacheFiles: number;
  /** Cache files already on disk before the run. */
  readonly preExistingCacheFiles: number;
  /** Provider prompt invocations observed by the bridge. */
  readonly providerCalls: number;
  /** Whether this locale ships a repository-owned builtin catalog. */
  readonly catalogBackedLocale: boolean;
}

export type CatalogGenerationOutcome =
  | { readonly kind: 'untranslated-fallback' }
  | { readonly kind: 'catalog-served'; readonly translatedLeaves: number; readonly totalLeaves: number }
  | { readonly kind: 'cache-served'; readonly translatedLeaves: number; readonly totalLeaves: number }
  | { readonly kind: 'memory-served'; readonly translatedLeaves: number; readonly totalLeaves: number }
  | {
      readonly kind: 'translated';
      readonly translatedLeaves: number;
      readonly totalLeaves: number;
      readonly changedCacheFiles: number;
    };

/**
 * Classifies a catalog-generation run truthfully from observable evidence:
 * leaf equality against English, cache-file deltas, and observed provider
 * calls. Every branch maps to an exit code and message the CLI can stand
 * behind; nothing is inferred that was not observed.
 */
export function classifyCatalogGenerationOutcome(evidence: CatalogGenerationEvidence): CatalogGenerationOutcome {
  const { totalLeaves } = evidence;
  const translatedLeaves = totalLeaves - evidence.identicalLeaves;
  const everyLeafIsEnglish = totalLeaves > 0 && evidence.identicalLeaves === totalLeaves;

  if (everyLeafIsEnglish && evidence.changedCacheFiles === 0) {
    return { kind: 'untranslated-fallback' };
  }
  if (evidence.changedCacheFiles === 0) {
    if (evidence.catalogBackedLocale) {
      return { kind: 'catalog-served', translatedLeaves, totalLeaves };
    }
    if (evidence.providerCalls === 0 && evidence.preExistingCacheFiles > 0) {
      return { kind: 'cache-served', translatedLeaves, totalLeaves };
    }
    if (evidence.providerCalls === 0) {
      return { kind: 'memory-served', translatedLeaves, totalLeaves };
    }
    return { kind: 'translated', translatedLeaves, totalLeaves, changedCacheFiles: 0 };
  }
  return { kind: 'translated', translatedLeaves, totalLeaves, changedCacheFiles: evidence.changedCacheFiles };
}

interface LocaleCacheFileStat {
  readonly size: number;
  readonly mtimeMs: number;
}

/**
 * Snapshots the per-locale cache files (`<tag>.<section>.json` and
 * `<tag>.strings.json`) the on-demand translation service persists, keyed by
 * file name with size and mtime so later diffs detect new and rewritten files.
 */
function snapshotLocaleCacheFiles(storageDir: string, tag: string): Map<string, LocaleCacheFileStat> {
  const snapshot = new Map<string, LocaleCacheFileStat>();
  let entries: string[];
  try {
    entries = fs.readdirSync(storageDir);
  } catch {
    return snapshot;
  }
  const prefix = `${tag.toLowerCase()}.`;
  for (const entry of entries) {
    if (!entry.startsWith(prefix) || !entry.endsWith('.json')) {
      continue;
    }
    try {
      const stat = fs.statSync(path.join(storageDir, entry));
      snapshot.set(entry, { size: stat.size, mtimeMs: stat.mtimeMs });
    } catch (error) { logger.debug('File vanished mid-scan; a vanished file cannot count as changed.', error); }
  }
  return snapshot;
}

/** Counts cache files created or modified between two snapshots. */
function diffLocaleCacheFiles(
  before: ReadonlyMap<string, LocaleCacheFileStat>,
  after: ReadonlyMap<string, LocaleCacheFileStat>,
): number {
  let changed = 0;
  for (const [name, afterStat] of after) {
    const beforeStat = before.get(name);
    if (!beforeStat || beforeStat.size !== afterStat.size || beforeStat.mtimeMs !== afterStat.mtimeMs) {
      changed += 1;
    }
  }
  return changed;
}

/** Prints only the LLM route that was actually observed — never an assumed one. */
function printObservedRoute(
  printFn: (line: string) => void,
  route: { providerName?: string; modelName?: string; calls: number },
  zeroCallReason: string,
): void {
  if (route.calls > 0) {
    if (route.providerName) {
      printFn(`  LLM route: ${route.providerName}${route.modelName ? `/${route.modelName}` : ''}`);
    } else {
      printFn('  LLM route: none (provider call(s) attempted; none completed)');
    }
    return;
  }
  printFn(`  LLM route: none (${zeroCallReason})`);
}

function findLeafByKeyOrExcerpt(catalog: Record<string, unknown>, keyOrExcerpt: string): CatalogLeaf | null {
  const normalized = keyOrExcerpt.toLowerCase();
  const walk = (node: Record<string, unknown>, prefix: string): CatalogLeaf | null => {
    for (const [key, value] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof value === 'string') {
        if (path.toLowerCase() === normalized || value.toLowerCase() === normalized) {
          return { path, value };
        }
        continue;
      }
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const found = walk(value as Record<string, unknown>, path);
        if (found) {
          return found;
        }
      }
    }
    return null;
  };
  return walk(catalog, '');
}

function replaceLeafValue(
  catalog: Record<string, unknown>,
  dottedPath: string,
  refined: string,
): Record<string, unknown> | null {
  const clone = structuredClone(catalog) as Record<string, unknown>;
  const segments = dottedPath.split('.');
  let cursor: Record<string, unknown> = clone;
  for (let index = 0; index < segments.length - 1; index += 1) {
    const next = cursor[segments[index]];
    if (!next || typeof next !== 'object') {
      return null;
    }
    cursor = next as Record<string, unknown>;
  }
  const leaf = segments[segments.length - 1];
  if (typeof cursor[leaf] !== 'string') {
    return null;
  }
  cursor[leaf] = refined;
  return clone;
}
