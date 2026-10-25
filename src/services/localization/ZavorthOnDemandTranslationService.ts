import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import type { GatewayCatalogSection, LocalizationCatalog, SupportedLocale } from './localeContracts.js';
import { en } from '../../i18n/catalogs/en.js';
import { legacy_en } from '../../i18n/catalogs/legacy/en.js';

import { logger } from '../../logger.js';
import { ZavorthJsonSchemaRepairService } from '../../../src/domain/providers/infrastructure/llm/repair/ZavorthJsonSchemaRepairService.js';
import {
  diffPlaceholders,
} from './placeholder-validator.js';
import {
  SafetyTierManager,
  type SafetyTierPolicy,
  type TranslationConfidenceStats,
  type TranslationOutcomeKind,
} from './safety-tier-manager.js';
import {
  diffGlossaryTerms,
  formatGlossaryInvariant,
  getGlossaryVersion,
} from './glossary.js';
import {
  computeLeafFingerprints,
  decodePersistedSection,
  diffSectionLeaves,
  encodePersistedSection,
  flattenSectionLeaves,
  restoreSectionFromLeaves,
  type PersistedSectionEnvelope,
  type SectionDelta,
  type SectionLeaves,
} from './TranslationSectionStore.js';
import {
  createTranslationUnit,
  isInvariantUnit,
  maskTranslationUnit,
  maskedAliasesPreserved,
  protectedSegmentsPreserved,
  restoreTranslationUnit,
  TRANSLATION_UNIT_POLICY_VERSION,
  type TranslationUnit,
} from './translation-unit.js';
import type { TranslationMemory, TranslationMemoryMetadata } from './translation-memory.js';
import type { TranslationCoverageCollector } from './coverage-metrics.js';

export interface TranslationProviderBridge {
  completePrompt(prompt: string): Promise<string>;
}

const AI_CHUNK_SIZE = 30;

/** Legacy overlay sections that carry the operator-facing surfaces. */
const OPERATOR_LEGACY_SECTIONS = ['diagnostics', 'setupStudio'] as const;

interface DroppedTranslation {
  key: string;
  reason: string;
  missing?: readonly string[];
  added?: readonly string[];
  missingTerms?: readonly string[];
}

function describeDropReason(drop: DroppedTranslation): string {
  switch (drop.reason) {
    case 'missing-from-output':
      return 'key missing from the translation output';
    case 'protected-token-lost':
      return 'a protected token was removed or rewritten';
    case 'glossary-term-translated':
      return `a glossary term must stay untranslated${drop.missingTerms?.length ? ` (missing: ${drop.missingTerms.join(', ')})` : ''}`;
    default:
      return `placeholder drift${drop.missing?.length ? ` (missing: ${drop.missing.join(', ')})` : ''}${drop.added?.length ? ` (added: ${drop.added.join(', ')})` : ''}`;
  }
}

export interface OnDemandTranslationOptions {
  storageDir?: string;
  providerBridge?: TranslationProviderBridge;
  jsonRepairService?: ZavorthJsonSchemaRepairService;
  safetyTierManager?: SafetyTierManager;
  /** Persistent translation memory; when absent the flow runs memory-cache/AI only. */
  translationMemory?: TranslationMemory;
  /** Cumulative coverage metrics sink; records the source of every translation event. */
  coverageCollector?: TranslationCoverageCollector;
}

export class ZavorthOnDemandTranslationService {
  private readonly storageDir: string;
  private readonly providerBridge?: TranslationProviderBridge;
  private readonly jsonRepairService: ZavorthJsonSchemaRepairService;
  private readonly memoryCache: Map<string, LocalizationCatalog>;
  private readonly dynamicStringCache: Map<string, string>;
  private readonly stringsMemoryCache: Map<string, Map<string, string>>;
  private readonly sectionMemoryCache: Map<string, GatewayCatalogSection>;
  private readonly safetyTierManager: SafetyTierManager;
  private readonly translationMemory: TranslationMemory | null;
  private readonly coverageCollector: TranslationCoverageCollector | null;
  private readonly bestEffortAlerted: Set<string>;

  public constructor(options: OnDemandTranslationOptions = {}) {
    this.storageDir = options.storageDir || path.join(os.homedir(), '.zavorth', 'locales');
    this.providerBridge = options.providerBridge;
    this.jsonRepairService = options.jsonRepairService || new ZavorthJsonSchemaRepairService();
    this.memoryCache = new Map();
    this.dynamicStringCache = new Map();
    this.stringsMemoryCache = new Map();
    this.sectionMemoryCache = new Map();
    this.translationMemory = options.translationMemory ?? null;
    this.coverageCollector = options.coverageCollector ?? null;
    this.safetyTierManager =
      options.safetyTierManager ??
      new SafetyTierManager({
        translationMemoryAvailable: this.translationMemory
          ? (locale) => this.translationMemory !== null && this.translationMemory.hasEntries(locale)
          : undefined,
        onOutcome: this.coverageCollector
          ? (locale, kind, bucket) => {
              this.coverageCollector?.record(locale, kind, bucket);
            }
          : undefined,
      });
    this.bestEffortAlerted = new Set();

    this.ensureStorageDir();
  }

  private ensureStorageDir(): void {
    try {
      if (!fs.existsSync(this.storageDir)) {
        fs.mkdirSync(this.storageDir, { recursive: true });
      }
    } catch (error: unknown) {
      // Gracefully operate in memory if filesystem access is constrained
      logger.debug('[OnDemandTranslation] storage dir unavailable; staying memory-resident', {
        dir: this.storageDir,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Confidence counters for every translation event this service recorded. */
  public getTranslationConfidenceStats(): TranslationConfidenceStats {
    return this.safetyTierManager.getConfidenceStats();
  }

  private noteBestEffortTranslation(normalized: string, policy: SafetyTierPolicy): void {
    if (!policy.lowConfidence || this.bestEffortAlerted.has(normalized)) return;
    this.bestEffortAlerted.add(normalized);
    if (policy.declared) {
      logger.debug(
        '[OnDemandTranslation] registry locale without translation memory; using validated best-effort AI translation',
        { locale: normalized },
      );
    } else {
      logger.warn(
        '[OnDemandTranslation] undeclared locale; validated best-effort AI translation with low confidence',
        { locale: normalized, registryHint: 'declare the tag in localeContracts.ts to promote it' },
      );
    }
  }

  private translationMemoryMetadata(): Omit<TranslationMemoryMetadata, 'sourceFingerprint' | 'unitKind'> {
    return {
      policyVersion: TRANSLATION_UNIT_POLICY_VERSION,
      glossaryVersion: getGlossaryVersion(),
    };
  }


  public async getOrSynthesizeCatalog(targetLocale: string): Promise<LocalizationCatalog> {
    const normalized = targetLocale.toLowerCase().trim();
    const tierPolicy = this.safetyTierManager.resolveSafetyTier(normalized);
    this.noteBestEffortTranslation(normalized, tierPolicy);

    // Tier 1 (curated locales) holds repository-owned content by policy:
    // serve the curated catalog directly, refusing AI synthesis and bypassing
    // caches so legacy machine caches can never surface.
    if (tierPolicy.curatedLocale) {
      const curatedCatalog = en;
      this.memoryCache.set(normalized, curatedCatalog);
      this.safetyTierManager.recordTranslationOutcome(normalized, 'curated-served');
      logger.debug('[OnDemandTranslation] curated locale served from the curated catalog', {
        locale: normalized,
      });
      return curatedCatalog;
    }

    if (!tierPolicy.allowsAiSynthesis) {
      this.safetyTierManager.recordTranslationOutcome(normalized, 'refused');
      logger.debug('[OnDemandTranslation] locale refused by safety policy; returning English', {
        locale: normalized,
      });
      return en;
    }

    // 1. Check in-memory cache of the composed catalog.
    if (this.memoryCache.has(normalized)) {
      return this.memoryCache.get(normalized)!;
    }

    // 2. Compose the catalog section by section: each section resolves
    // through curated content, per-section disk cache, translation memory,
    // and chunked AI synthesis with per-leaf degradation. A section that
    // cannot be translated at all keeps its English source, so a single
    // bad section can no longer discard the whole catalog.
    const composed: Record<string, unknown> = { ...(en as unknown as Record<string, unknown>) };
    let translatedSections = 0;
    for (const [sectionName, rawSection] of Object.entries(en as unknown as Record<string, unknown>)) {
      if (typeof rawSection !== 'object' || rawSection === null || Array.isArray(rawSection)) {
        continue;
      }
      const section = await this.getOrTranslateSection(
        normalized,
        sectionName,
        rawSection as GatewayCatalogSection,
        { suppressOutcomeRecord: true },
      );
      if (section) {
        composed[sectionName] = section;
        translatedSections += 1;
      }
    }

    if (translatedSections === 0) {
      this.safetyTierManager.recordTranslationOutcome(normalized, 'fallback-english');
      return en;
    }

    // Operator surfaces (the model-runtime doctor and the setup studio) live
    // in the legacy overlay. They ship native translations for every
    // supported locale; a locale OUTSIDE the registry gets them through the
    // same one-shot AI translation, persisted like any other section.
    const legacySections = await this.getOrTranslateOperatorLegacySections(normalized);
    if (legacySections) {
      composed.legacy = { ...((composed.legacy as Record<string, unknown>) ?? {}), ...legacySections };
    }

    this.safetyTierManager.recordTranslationOutcome(normalized, 'ai-validated');
    const catalog = composed as unknown as LocalizationCatalog;
    this.memoryCache.set(normalized, catalog);
    return catalog;
  }

  public async getOrTranslateCatalog(targetLocale: string): Promise<LocalizationCatalog> {
    return this.getOrSynthesizeCatalog(targetLocale);
  }

  /**
   * Translates the operator-surface legacy sections for a locale outside the
   * curated registry. Each section is translated once and persisted; a
   * section that cannot be translated keeps its English source.
   */
  private async getOrTranslateOperatorLegacySections(
    targetLocale: string,
  ): Promise<Record<string, GatewayCatalogSection> | null> {
    const source = legacy_en as unknown as Record<string, unknown>;
    const translated: Record<string, GatewayCatalogSection> = {};
    for (const sectionName of OPERATOR_LEGACY_SECTIONS) {
      const rawSection = source[sectionName];
      if (!rawSection || typeof rawSection !== 'object') {
        continue;
      }
      const section = await this.getOrTranslateSection(
        targetLocale,
        `legacy.${sectionName}`,
        rawSection as GatewayCatalogSection,
        { suppressOutcomeRecord: true },
      );
      if (section) {
        translated[sectionName] = section;
      }
    }
    return Object.keys(translated).length > 0 ? translated : null;
  }

  /**
   * Resolve a single message-tree catalog section (for example the migrated
   * AI-gateway `gateway` namespace) for a locale: serve the persisted tree when
   * present, translate the source tree once through the provider bridge, and
   * persist the result so later calls resolve offline.
   */
  public async getOrTranslateSection(
    targetLocale: string,
    sectionName: string,
    sourceSection: GatewayCatalogSection,
    options: { readonly suppressOutcomeRecord?: boolean } = {},
  ): Promise<GatewayCatalogSection | null> {
    const normalized = targetLocale.toLowerCase().trim();
    const cacheKey = `${sectionName}:${normalized}`;
    const tierPolicy = this.safetyTierManager.resolveSafetyTier(normalized);
    this.noteBestEffortTranslation(normalized, tierPolicy);

    const recordOutcome = (kind: TranslationOutcomeKind): void => {
      if (!options.suppressOutcomeRecord) {
        this.safetyTierManager.recordTranslationOutcome(normalized, kind);
      }
    };

    // Tier 1 (curated locales) holds repository-owned content by policy:
    // serve the curated section when the catalog carries it and refuse AI
    // synthesis otherwise.
    if (tierPolicy.curatedLocale) {
      if (tierPolicy.canonical === 'en') {
        recordOutcome('curated-served');
        return sourceSection;
      }
      const curatedSection = lookupCuratedSection(tierPolicy.canonical, sectionName);
      if (curatedSection) {
        this.sectionMemoryCache.set(cacheKey, curatedSection);
        recordOutcome('curated-served');
        logger.debug('[OnDemandTranslation] curated locale section served from the curated catalog', {
          locale: normalized,
          sectionName,
        });
        return curatedSection;
      }
      recordOutcome('fallback-english');
      logger.debug(
        '[OnDemandTranslation] curated locale has no curated section; refusing AI synthesis; caller falls back to English',
        { locale: normalized, sectionName },
      );
      return null;
    }

    if (!tierPolicy.allowsAiSynthesis) {
      recordOutcome('refused');
      logger.debug('[OnDemandTranslation] locale refused by safety policy; caller falls back to English', {
        locale: normalized,
      });
      return null;
    }

    const cached = this.sectionMemoryCache.get(cacheKey);
    if (cached) return cached;

    const delta = this.readPersistedSectionDelta(normalized, sectionName, sourceSection);
    if (delta) {
      const reusableCount = Object.keys(delta.reusable).length;
      const pendingCount = Object.keys(delta.pending).length;

      if (pendingCount === 0) {
        if (reusableCount === 0) {
          return null;
        }
        const section = restoreSectionFromLeaves(sourceSection, delta.reusable);
        this.sectionMemoryCache.set(cacheKey, section);
        return section;
      }

      if (reusableCount > 0 || this.providerBridge) {
        const { resolved, providerFailed } = this.providerBridge
          ? await this.translateLeaves(normalized, delta.pending, { recordOutcomes: false })
          : { resolved: {} as Record<string, string>, providerFailed: false };
        if (providerFailed && reusableCount === 0) {
          return null;
        }
        const leaves: SectionLeaves = { ...delta.reusable, ...resolved };
        if (Object.keys(leaves).length === 0) {
          return null;
        }
        const section = restoreSectionFromLeaves(sourceSection, leaves);
        this.sectionMemoryCache.set(cacheKey, section);
        this.persistSection(normalized, sectionName, section, sourceSection);
        if (!providerFailed) {
          recordOutcome('ai-validated');
        }
        return section;
      }

      return null;
    }

    const synthesized = await this.synthesizeSectionViaProvider(normalized, sourceSection);
    if (!synthesized) {
      recordOutcome('fallback-english');
      return null;
    }

    recordOutcome('ai-validated');
    this.sectionMemoryCache.set(cacheKey, synthesized);
    this.persistSection(normalized, sectionName, synthesized, sourceSection);
    return synthesized;
  }

  private sectionDiskPath(normalized: string, sectionName: string): string {
    return path.join(this.storageDir, `${normalized}.${sectionName}.json`);
  }

  private readPersistedSectionDelta(
    normalized: string,
    sectionName: string,
    sourceSection: GatewayCatalogSection,
  ): SectionDelta | null {
    const diskPath = this.sectionDiskPath(normalized, sectionName);
    try {
      if (!fs.existsSync(diskPath)) return null;
      const parsed: unknown = JSON.parse(fs.readFileSync(diskPath, 'utf8'));
      const { envelope, legacySection } = decodePersistedSection(parsed);
      const sourceLeaves = flattenSectionLeaves(sourceSection);
      if (envelope) {
        return diffSectionLeaves(sourceLeaves, envelope);
      }
      if (legacySection && isLocalizedMessageTree(legacySection)) {
        const syntheticEnvelope: PersistedSectionEnvelope = {
          schema: 2,
          fingerprints: computeLeafFingerprints(sourceLeaves),
          section: legacySection,
        };
        return diffSectionLeaves(sourceLeaves, syntheticEnvelope);
      }
      logger.debug('[OnDemandTranslation] persisted section has an unreadable format; re-synthesizing', {
        path: diskPath,
      });
      return null;
    } catch (error: unknown) {
      // Corrupted section files are re-synthesized on the next call.
      logger.debug('[OnDemandTranslation] unreadable persisted section; re-synthesizing', {
        path: diskPath,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  private persistSection(
    normalized: string,
    sectionName: string,
    section: GatewayCatalogSection,
    sourceSection: GatewayCatalogSection,
  ): void {
    try {
      fs.mkdirSync(this.storageDir, { recursive: true });
      fs.writeFileSync(
        this.sectionDiskPath(normalized, sectionName),
        encodePersistedSection(section, flattenSectionLeaves(sourceSection)),
        'utf8',
      );
    } catch (error: unknown) {
      // Read-only filesystems keep synthesized sections memory-resident only.
      logger.debug('[OnDemandTranslation] section persist skipped (read-only storage?)', {
        path: this.sectionDiskPath(normalized, sectionName),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async synthesizeSectionViaProvider(
    normalized: string,
    sourceSection: GatewayCatalogSection,
  ): Promise<GatewayCatalogSection | null> {
    if (!this.providerBridge) return null;

    const sourceLeaves = flattenSectionLeaves(sourceSection);
    const { resolved, providerFailed, aiTranslatedCount } = await this.translateLeaves(normalized, sourceLeaves, {
      recordOutcomes: false,
    });
    if (providerFailed) {
      logger.warn('[OnDemandTranslation] section synthesis failed; falling back', {
        locale: normalized,
      });
      return null;
    }
    if (Object.keys(resolved).length === 0 || aiTranslatedCount === 0) {
      logger.warn('[OnDemandTranslation] section synthesis produced no validated translations; falling back', {
        locale: normalized,
      });
      return null;
    }
    return restoreSectionFromLeaves(sourceSection, resolved);
  }

  /**
   * Refines one translated leaf with the user's style note. The English
   * source, the current translation, and the feedback go into a single
   * provider prompt; the result passes the same placeholder and glossary
   * gates as batch synthesis. Returns the refined text plus the previous
   * translation, or null when the provider or the gates reject the change.
   */
  public async refineTranslation(params: {
    readonly locale: string;
    readonly source: string;
    readonly current: string;
    readonly styleNote?: string;
  }): Promise<{ refined: string; previous: string } | null> {
    const normalized = params.locale.toLowerCase().trim();
    const tierPolicy = this.safetyTierManager.resolveSafetyTier(normalized);
    this.noteBestEffortTranslation(normalized, tierPolicy);
    if (tierPolicy.curatedLocale || !tierPolicy.allowsAiSynthesis || !this.providerBridge) {
      return null;
    }

    const prompt = [
      `Improve the following ${normalized} UI translation while staying faithful to the English source.`,
      `English source: ${params.source}`,
      `Current translation: ${params.current}`,
      params.styleNote ? `User feedback on the current translation: ${params.styleNote}` : 'User feedback: the current translation reads unnatural; make it fluent.',
      `Requirements: preserve every placeholder such as {count} and protected tokens verbatim. ${formatGlossaryInvariant()}`,
      'Return ONLY the improved translation as plain text, without quotes or commentary.',
    ].join('\n');

    try {
      const raw = await this.providerBridge.completePrompt(prompt);
      const refined = raw.trim();
      if (!refined) {
        return null;
      }
      const placeholderDiff = diffPlaceholders(params.source, refined);
      const glossaryDiff = diffGlossaryTerms(params.source, refined);
      if (!placeholderDiff.ok || !glossaryDiff.ok) {
        logger.warn('[OnDemandTranslation] refined translation fails validation; keeping current', {
          locale: normalized,
        });
        this.safetyTierManager.recordTranslationOutcome(normalized, 'fallback-english');
        return null;
      }
      this.safetyTierManager.recordTranslationOutcome(normalized, 'user-improved');
      return { refined, previous: params.current };
    } catch (error: unknown) {
      logger.warn('[OnDemandTranslation] translation refinement failed', {
        locale: normalized,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  public async translateDynamicText(text: string, targetLocale: string): Promise<string> {
    const normalized = targetLocale.toLowerCase().trim();
    const unit = createTranslationUnit(text, { key: 'dynamic' });
    const cacheKey = `${normalized}:${unit.fingerprint}`;
    if (this.dynamicStringCache.has(cacheKey)) {
      return this.dynamicStringCache.get(cacheKey)!;
    }

    const tierPolicy = this.safetyTierManager.resolveSafetyTier(normalized);
    this.noteBestEffortTranslation(normalized, tierPolicy);

    if (isInvariantUnit(unit)) {
      this.safetyTierManager.recordTranslationOutcome(normalized, 'invariant-served', 'dynamic');
      this.dynamicStringCache.set(cacheKey, text);
      return text;
    }

    if (!this.providerBridge) {
      return text;
    }

    const memoryMatch = this.translationMemory?.lookupUnit(normalized, unit) ?? null;
    if (memoryMatch) {
      const placeholderDiff = diffPlaceholders(text, memoryMatch.translated);
      const glossaryDiff = diffGlossaryTerms(text, memoryMatch.translated);
      if (placeholderDiff.ok && glossaryDiff.ok) {
        this.safetyTierManager.recordTranslationOutcome(normalized, 'tm-served', 'dynamic');
        this.dynamicStringCache.set(cacheKey, memoryMatch.translated);
        logger.debug('[OnDemandTranslation] dynamic translation served from translation memory', {
          locale: normalized,
          matchType: memoryMatch.matchType,
        });
        return memoryMatch.translated;
      }
      logger.debug('[OnDemandTranslation] translation-memory hit failed validation; re-synthesizing', {
        locale: normalized,
        matchType: memoryMatch.matchType,
      });
    }

    const masked = maskTranslationUnit(unit);
    try {
      const prompt = `Translate the following user interface text into the language with ISO code "${targetLocale}". ${formatGlossaryInvariant()} Preserve every ZXUNIT token exactly. Output ONLY the translated text without commentary or quotation marks:\n${masked.text}`;
      const rawResponse = await this.providerBridge.completePrompt(prompt);
      const response = rawResponse.trim();
      const translated = maskedAliasesPreserved(response, masked)
        ? restoreTranslationUnit(response, masked)
        : protectedSegmentsPreserved(response, unit)
          ? response
          : null;
      if (translated === null) {
        this.safetyTierManager.recordTranslationOutcome(normalized, 'fallback-english', 'dynamic');
        logger.warn('[OnDemandTranslation] dynamic translation removed a protected token; returning original', {
          locale: targetLocale,
        });
        return text;
      }
      const placeholderDiff = diffPlaceholders(text, translated);
      const glossaryDiff = diffGlossaryTerms(text, translated);
      if (!placeholderDiff.ok || !glossaryDiff.ok) {
        this.safetyTierManager.recordTranslationOutcome(normalized, 'fallback-english', 'dynamic');
        logger.warn('[OnDemandTranslation] dynamic translation fails placeholder or glossary validation; returning original', {
          locale: targetLocale,
          missing: placeholderDiff.missing,
          added: placeholderDiff.added,
          missingTerms: glossaryDiff.missingTerms,
        });
        return text;
      }
      this.safetyTierManager.recordTranslationOutcome(normalized, 'ai-validated', 'dynamic');
      this.translationMemory?.storeUnit(normalized, unit, translated, this.translationMemoryMetadata());
      this.dynamicStringCache.set(cacheKey, translated);
      return translated;
    } catch (error: unknown) {
      logger.debug('[OnDemandTranslation] dynamic text translation failed; returning original', {
        locale: targetLocale,
        error: error instanceof Error ? error.message : String(error),
      });
      return text;
    }
  }

  /**
   * Resolve UI strings for a locale: serve the persisted catalog when present,
   * translate only the missing entries once through the provider bridge, and
   * persist the merged map so later calls resolve offline.
   */
  public async getOrTranslateStrings(
    targetLocale: string,
    sourceEntries: Record<string, string>,
  ): Promise<Record<string, string>> {
    const normalized = targetLocale.toLowerCase().trim();
    const tierPolicy = this.safetyTierManager.resolveSafetyTier(normalized);
    this.noteBestEffortTranslation(normalized, tierPolicy);

    // Tier 1 (curated locales) holds repository-owned content by policy:
    // the on-demand strings path refuses AI so machine text never enters a
    // curated locale; callers resolve curated strings through the catalogs.
    if (tierPolicy.curatedLocale || !tierPolicy.allowsAiSynthesis) {
      this.safetyTierManager.recordTranslationOutcome(normalized, 'refused');
      logger.debug('[OnDemandTranslation] strings path refused by safety policy; caller falls back per key', {
        locale: normalized,
      });
      return {};
    }

    const cached = this.stringsMemoryCache.get(normalized);
    const persisted = cached ?? this.readPersistedStrings(normalized);

    if (persisted) {
      this.stringsMemoryCache.set(normalized, persisted);
      const pendingEntries: Record<string, string> = {};
      for (const [key, value] of Object.entries(sourceEntries)) {
        if (!persisted.has(key)) pendingEntries[key] = value;
      }
      if (Object.keys(pendingEntries).length === 0) {
        return Object.fromEntries(persisted.entries());
      }
      const translations = await this.translateEntries(normalized, pendingEntries);
      const merged: Record<string, string> = {
        ...Object.fromEntries(persisted.entries()),
        ...translations,
      };
      this.stringsMemoryCache.set(normalized, new Map(Object.entries(merged)));
      this.persistStrings(normalized, merged);
      return merged;
    }

    const translations = await this.translateEntries(normalized, sourceEntries);
    if (Object.keys(translations).length > 0) {
      this.stringsMemoryCache.set(normalized, new Map(Object.entries(translations)));
      this.persistStrings(normalized, translations);
    }
    return translations;
  }

  private readPersistedStrings(normalized: string): Map<string, string> | null {
    const diskPath = path.join(this.storageDir, `${normalized}.strings.json`);
    try {
      if (!fs.existsSync(diskPath)) return null;
      const parsed = JSON.parse(fs.readFileSync(diskPath, 'utf8')) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const entries = Object.entries(parsed as Record<string, unknown>).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim().length > 0,
      );
      return new Map(entries);
    } catch (error: unknown) {
      logger.debug('[OnDemandTranslation] unreadable persisted strings; re-translating', {
        path: diskPath,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  private persistStrings(normalized: string, merged: Record<string, string>): void {
    const diskPath = path.join(this.storageDir, `${normalized}.strings.json`);
    try {
      fs.mkdirSync(this.storageDir, { recursive: true });
      fs.writeFileSync(diskPath, JSON.stringify(merged, null, 2), 'utf8');
    } catch (error: unknown) {
      // Read-only filesystems keep translations memory-resident only.
      logger.debug('[OnDemandTranslation] strings persist skipped (read-only storage?)', {
        path: diskPath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async translateEntries(
    normalized: string,
    sourceEntries: Record<string, string>,
  ): Promise<Record<string, string>> {
    const { resolved, providerFailed } = await this.translateLeaves(normalized, sourceEntries, {
      recordOutcomes: true,
    });
    if (providerFailed) {
      logger.warn('[OnDemandTranslation] entry batch translation failed; returning translated-so-far', {
        locale: normalized,
      });
    }
    return resolved;
  }

  private async translateLeaves(
    normalized: string,
    sourceEntries: Record<string, string>,
    options: { recordOutcomes: boolean } = { recordOutcomes: true },
  ): Promise<{ resolved: Record<string, string>; providerFailed: boolean; aiTranslatedCount: number }> {
    const recordOutcome = (kind: TranslationOutcomeKind): void => {
      if (options.recordOutcomes) {
        this.safetyTierManager.recordTranslationOutcome(normalized, kind);
      }
    };

    if (Object.keys(sourceEntries).length === 0) {
      return { resolved: {}, providerFailed: false, aiTranslatedCount: 0 };
    }

    const resolved: Record<string, string> = {};
    const aiPending: Record<string, string> = {};
    const unitsByKey = new Map<string, TranslationUnit>();
    const maskedByKey = new Map<string, ReturnType<typeof maskTranslationUnit>>();

    for (const [key, source] of Object.entries(sourceEntries)) {
      const unit = createTranslationUnit(source, { key });
      unitsByKey.set(key, unit);
      if (isInvariantUnit(unit)) {
        resolved[key] = source;
        recordOutcome('invariant-served');
        continue;
      }

      const match = this.translationMemory?.lookupUnit(normalized, unit) ?? null;
      if (match) {
        const placeholderDiff = diffPlaceholders(source, match.translated);
        const glossaryDiff = diffGlossaryTerms(source, match.translated);
        if (placeholderDiff.ok && glossaryDiff.ok) {
          resolved[key] = match.translated;
          recordOutcome('tm-served');
          continue;
        }
        logger.debug('[OnDemandTranslation] translation-memory hit failed validation; re-translating entry', {
          locale: normalized,
          key,
        });
      }
      aiPending[key] = source;
      maskedByKey.set(key, maskTranslationUnit(unit));
    }

    if (Object.keys(aiPending).length === 0 || !this.providerBridge) {
      return { resolved, providerFailed: false, aiTranslatedCount: Object.keys(resolved).length };
    }

    const pendingKeys = Object.keys(aiPending);
    const dropped: DroppedTranslation[] = [];

    for (let index = 0; index < pendingKeys.length; index += AI_CHUNK_SIZE) {
      const chunkKeys = pendingKeys.slice(index, index + AI_CHUNK_SIZE);
      try {
        const chunkDropped = await this.requestProviderTranslations(
          normalized,
          chunkKeys,
          aiPending,
          maskedByKey,
          unitsByKey,
          resolved,
          recordOutcome,
        );
        dropped.push(...chunkDropped);
      } catch (error: unknown) {
        logger.warn('[OnDemandTranslation] provider chunk failed; keeping validated translations', {
          locale: normalized,
          error: error instanceof Error ? error.message : String(error),
        });
        return { resolved, providerFailed: true, aiTranslatedCount: pendingKeys.filter((key) => key in resolved).length };
      }
    }

    if (dropped.length > 0 && this.providerBridge) {
      const recovered = await this.retryDroppedTranslations(
        normalized,
        dropped,
        aiPending,
        maskedByKey,
        unitsByKey,
        recordOutcome,
      );
      for (const [key, value] of Object.entries(recovered)) {
        resolved[key] = value;
      }
    }

    const aiTranslatedCount = pendingKeys.length === 0 ? Object.keys(resolved).length : pendingKeys.filter((key) => key in resolved).length;
    return { resolved, providerFailed: false, aiTranslatedCount };
  }

  private async requestProviderTranslations(
    normalized: string,
    chunkKeys: readonly string[],
    aiPending: Record<string, string>,
    maskedByKey: Map<string, ReturnType<typeof maskTranslationUnit>>,
    unitsByKey: Map<string, TranslationUnit>,
    resolvedOut: Record<string, string>,
    recordOutcome: (kind: TranslationOutcomeKind) => void,
  ): Promise<DroppedTranslation[]> {
    const requested: Record<string, string> = {};
    for (const key of chunkKeys) {
      requested[key] = maskedByKey.get(key)?.text ?? aiPending[key];
    }
    const payload = JSON.stringify(requested, null, 2);
    const prompt = `Translate every value of the following JSON object into the language with ISO code "${normalized}".
IMPORTANT INVARIANTS:
1. Keep every JSON key exactly unchanged; keys are stable identifiers, not prose.
2. Translate only natural-language prose; keep protected ZXUNIT tokens exactly as provided.
3. Preserve placeholders such as {count} verbatim.
4. ${formatGlossaryInvariant()}
5. Output ONLY the resulting JSON object without markdown fences or commentary.

SOURCE JSON:
${payload}`;

    const rawOutput = await this.providerBridge!.completePrompt(prompt);
    const repaired = this.jsonRepairService.repairJsonString(rawOutput);
    const parsed = JSON.parse(repaired) as Record<string, unknown>;
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value.trim()) clean[key] = value.trim();
    }

    const dropped: DroppedTranslation[] = [];
    const unknownKeys: string[] = [];

    for (const [key, value] of Object.entries(clean)) {
      if (!(key in aiPending)) {
        unknownKeys.push(key);
        continue;
      }
      const source = aiPending[key];
      const masked = maskedByKey.get(key);
      const unit = unitsByKey.get(key);
      const translated = !masked || !unit
        ? null
        : maskedAliasesPreserved(value, masked)
          ? restoreTranslationUnit(value, masked)
          : protectedSegmentsPreserved(value, unit)
            ? value
            : null;
      if (translated === null) {
        dropped.push({ key, reason: 'protected-token-lost' });
        continue;
      }
      const placeholderDiff = diffPlaceholders(source, translated);
      const glossaryDiff = diffGlossaryTerms(source, translated);
      if (placeholderDiff.ok && glossaryDiff.ok) {
        resolvedOut[key] = translated;
        if (unit) {
          this.translationMemory?.storeUnit(normalized, unit, translated, this.translationMemoryMetadata());
        }
        recordOutcome('ai-validated');
      } else {
        dropped.push({
          key,
          reason: placeholderDiff.ok ? 'glossary-term-translated' : 'placeholder-drift',
          missing: placeholderDiff.missing,
          added: placeholderDiff.added,
          missingTerms: glossaryDiff.missingTerms,
        });
      }
    }

    for (const key of chunkKeys) {
      if (!(key in clean) && !(key in resolvedOut)) {
        dropped.push({ key, reason: 'missing-from-output' });
      }
    }

    if (unknownKeys.length > 0) {
      logger.warn('[OnDemandTranslation] dropped provider-invented key(s); keys are stable identifiers', {
        locale: normalized,
        unknownCount: unknownKeys.length,
        unknownKeys: unknownKeys.slice(0, 5),
      });
    }

    return dropped;
  }

  private async retryDroppedTranslations(
    normalized: string,
    dropped: ReadonlyArray<DroppedTranslation>,
    aiPending: Record<string, string>,
    maskedByKey: Map<string, ReturnType<typeof maskTranslationUnit>>,
    unitsByKey: Map<string, TranslationUnit>,
    recordOutcome: (kind: TranslationOutcomeKind) => void,
  ): Promise<Record<string, string>> {
    const recovered: Record<string, string> = {};
    const requested: Record<string, string> = {};
    const reasons: Record<string, string> = {};
    for (const drop of dropped) {
      const key = drop.key;
      if (!(key in aiPending)) continue;
      requested[key] = maskedByKey.get(key)?.text ?? aiPending[key];
      reasons[key] = describeDropReason(drop);
    }
    if (Object.keys(requested).length === 0 || !this.providerBridge) return recovered;

    const prompt = `The following translations failed validation and must be corrected.
For each key the failure reason is listed. ${formatGlossaryInvariant()} Preserve placeholders such as {count} and every protected ZXUNIT token exactly.
Return ONLY a valid JSON object mapping each key to the corrected translation.

FAILURES:
${JSON.stringify(reasons, null, 2)}

SOURCE JSON:
${JSON.stringify(requested, null, 2)}`;

    try {
      const rawOutput = await this.providerBridge.completePrompt(prompt);
      const repaired = this.jsonRepairService.repairJsonString(rawOutput);
      const parsed = JSON.parse(repaired) as Record<string, unknown>;
      for (const [key, value] of Object.entries(parsed)) {
        if (!(key in aiPending) || typeof value !== 'string' || !value.trim()) continue;
        const source = aiPending[key];
        const masked = maskedByKey.get(key);
        const unit = unitsByKey.get(key);
        const translated = !masked || !unit
          ? null
          : maskedAliasesPreserved(value, masked)
            ? restoreTranslationUnit(value, masked)
            : protectedSegmentsPreserved(value, unit)
              ? value
              : null;
        if (translated === null) continue;
        const placeholderDiff = diffPlaceholders(source, translated);
        const glossaryDiff = diffGlossaryTerms(source, translated);
        if (!placeholderDiff.ok || !glossaryDiff.ok) continue;
        recovered[key] = translated;
        if (unit) {
          this.translationMemory?.storeUnit(normalized, unit, translated, this.translationMemoryMetadata());
        }
        recordOutcome('ai-validated');
      }
    } catch (error: unknown) {
      logger.warn('[OnDemandTranslation] violation retry failed; falling back to English per key', {
        locale: normalized,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const stillDropped: string[] = [];
    for (const drop of dropped) {
      if (!(drop.key in recovered)) {
        stillDropped.push(drop.key);
        recordOutcome('fallback-english');
      }
    }
    if (stillDropped.length > 0) {
      logger.warn(
        '[OnDemandTranslation] dropped translation(s) failing protected-token, placeholder or glossary validation; falling back to English per key',
        {
          locale: normalized,
          droppedCount: stillDropped.length,
          dropped: stillDropped.slice(0, 5),
        },
      );
    }
    return recovered;
  }
}

export function isLocalizedMessageTree(value: unknown): value is GatewayCatalogSection {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value).every(isLocalizedMessageTreeNode);
}

function isLocalizedMessageTreeNode(value: unknown): boolean {
  if (typeof value === 'string') return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value).every(isLocalizedMessageTreeNode);
}

const CURATED_SECTION_CATALOGS: Readonly<Partial<Record<SupportedLocale, LocalizationCatalog>>> = {
  en,

};

function lookupCuratedSection(locale: SupportedLocale | null, sectionName: string): GatewayCatalogSection | null {
  if (!locale) return null;
  const catalog = CURATED_SECTION_CATALOGS[locale];
  if (!catalog) return null;
  const section = (catalog as unknown as Readonly<Record<string, unknown>>)[sectionName];
  return isLocalizedMessageTree(section) ? section : null;
}
