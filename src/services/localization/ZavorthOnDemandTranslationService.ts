import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import type { GatewayCatalogSection, LocalizationCatalog, SupportedLocale } from './localeContracts.js';
import { en } from './catalogs/en.js';
import { pt } from './catalogs/pt.js';
import { logger } from '../../logger.js';
import { ZavorthJsonSchemaRepairService } from '../llm/repair/ZavorthJsonSchemaRepairService.js';
import {
  collectPlaceholderViolations,
  diffPlaceholders,
  type PlaceholderViolation,
} from './placeholder-validator.js';
import {
  SafetyTierManager,
  type SafetyTierPolicy,
  type TranslationConfidenceStats,
} from './safety-tier-manager.js';
import {
  collectGlossaryViolations,
  diffGlossaryTerms,
  formatGlossaryInvariant,
  getGlossaryVersion,
  type GlossaryViolation,
} from './glossary.js';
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
  private readonly rejectedDiskCaches: Set<string>;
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
    this.rejectedDiskCaches = new Set();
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
      const curatedCatalog = tierPolicy.canonical === 'en' ? en : pt;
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

    // 1. Check in-memory cache
    if (this.memoryCache.has(normalized)) {
      return this.memoryCache.get(normalized)!;
    }

    // 2. Check local disk cache (~/.zavorth/locales/<lang>.json); cached
    // catalogs are re-validated so a placeholder-corrupting legacy cache can
    // never surface broken text, it is re-synthesized (or replaced by English).
    const diskPath = path.join(this.storageDir, `${normalized}.json`);
    const rejectedKey = `catalog:${normalized}`;
    if (fs.existsSync(diskPath) && !this.rejectedDiskCaches.has(rejectedKey)) {
      try {
        const raw = fs.readFileSync(diskPath, 'utf8');
        const parsed: unknown = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          logger.debug('[OnDemandTranslation] cached catalog is not an object; re-synthesizing', {
            path: diskPath,
          });
        } else {
          const placeholderViolations = collectPlaceholderViolations(
            en as unknown as Readonly<Record<string, unknown>>,
            parsed,
          );
          const glossaryViolations = collectGlossaryViolations(
            en as unknown as Readonly<Record<string, unknown>>,
            parsed,
          );
          if (placeholderViolations.length > 0 || glossaryViolations.length > 0) {
            this.rejectedDiskCaches.add(rejectedKey);
            logger.warn('[OnDemandTranslation] cached catalog fails translation validation; re-synthesizing', {
              path: diskPath,
              placeholderViolationCount: placeholderViolations.length,
              glossaryViolationCount: glossaryViolations.length,
              violations: [
                ...placeholderViolations.slice(0, 5).map(summarizeViolation),
                ...glossaryViolations.slice(0, 5).map(summarizeGlossaryViolation),
              ].slice(0, 5),
            });
          } else {
            const catalog = parsed as LocalizationCatalog;
            this.memoryCache.set(normalized, catalog);
            return catalog;
          }
        }
      } catch (error: unknown) {
        // Corrupted files are re-synthesized (or replaced by the English fallback).
        logger.debug('[OnDemandTranslation] corrupted catalog cache; re-synthesizing', {
          path: diskPath,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // 3. Fallback AI Synthesis (only if provider bridge is available)
    if (this.providerBridge) {
      const synthesized = await this.synthesizeCatalogViaProvider(normalized);
      if (synthesized) {
        this.memoryCache.set(normalized, synthesized);
        this.safetyTierManager.recordTranslationOutcome(normalized, 'ai-validated');
        try {
          fs.writeFileSync(diskPath, JSON.stringify(synthesized, null, 2), 'utf8');
        } catch (error: unknown) { const err = error instanceof Error ? error : new Error(String(error)); logger.debug('[OnDemandTranslation] Failed to persist synthesized translation', { path: diskPath, error: err.message }); }
        return synthesized;
      }
    }

    // Default fallback to base English catalog
    this.safetyTierManager.recordTranslationOutcome(normalized, 'fallback-english');
    return en;
  }

  public async getOrTranslateCatalog(targetLocale: string): Promise<LocalizationCatalog> {
    return this.getOrSynthesizeCatalog(targetLocale);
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
  ): Promise<GatewayCatalogSection | null> {
    const normalized = targetLocale.toLowerCase().trim();
    const cacheKey = `${sectionName}:${normalized}`;
    const tierPolicy = this.safetyTierManager.resolveSafetyTier(normalized);
    this.noteBestEffortTranslation(normalized, tierPolicy);

    // Tier 1 (curated locales) holds repository-owned content by policy:
    // serve the curated section when the catalog carries it and refuse AI
    // synthesis otherwise.
    if (tierPolicy.curatedLocale) {
      if (tierPolicy.canonical === 'en') {
        this.safetyTierManager.recordTranslationOutcome(normalized, 'curated-served');
        return sourceSection;
      }
      const curatedSection = lookupCuratedSection(tierPolicy.canonical, sectionName);
      if (curatedSection) {
        this.sectionMemoryCache.set(cacheKey, curatedSection);
        this.safetyTierManager.recordTranslationOutcome(normalized, 'curated-served');
        logger.debug('[OnDemandTranslation] curated locale section served from the curated catalog', {
          locale: normalized,
          sectionName,
        });
        return curatedSection;
      }
      this.safetyTierManager.recordTranslationOutcome(normalized, 'fallback-english');
      logger.debug(
        '[OnDemandTranslation] curated locale has no curated section; refusing AI synthesis; caller falls back to English',
        { locale: normalized, sectionName },
      );
      return null;
    }

    if (!tierPolicy.allowsAiSynthesis) {
      this.safetyTierManager.recordTranslationOutcome(normalized, 'refused');
      logger.debug('[OnDemandTranslation] locale refused by safety policy; caller falls back to English', {
        locale: normalized,
      });
      return null;
    }

    const cached = this.sectionMemoryCache.get(cacheKey);
    if (cached) return cached;

    const persisted = this.readPersistedSection(normalized, sectionName, sourceSection);
    if (persisted) {
      this.sectionMemoryCache.set(cacheKey, persisted);
      return persisted;
    }

    const synthesized = await this.synthesizeSectionViaProvider(normalized, sourceSection);
    if (!synthesized) {
      this.safetyTierManager.recordTranslationOutcome(normalized, 'fallback-english');
      return null;
    }

    this.safetyTierManager.recordTranslationOutcome(normalized, 'ai-validated');
    this.sectionMemoryCache.set(cacheKey, synthesized);
    this.persistSection(normalized, sectionName, synthesized);
    return synthesized;
  }

  private sectionDiskPath(normalized: string, sectionName: string): string {
    return path.join(this.storageDir, `${normalized}.${sectionName}.json`);
  }

  private readPersistedSection(
    normalized: string,
    sectionName: string,
    sourceSection: GatewayCatalogSection,
  ): GatewayCatalogSection | null {
    const diskPath = this.sectionDiskPath(normalized, sectionName);
    const rejectedKey = `section:${sectionName}:${normalized}`;
    if (this.rejectedDiskCaches.has(rejectedKey)) return null;
    try {
      if (!fs.existsSync(diskPath)) return null;
      const parsed: unknown = JSON.parse(fs.readFileSync(diskPath, 'utf8'));
      if (!isLocalizedMessageTree(parsed)) return null;
      const placeholderViolations = collectPlaceholderViolations(sourceSection, parsed);
      const glossaryViolations = collectGlossaryViolations(sourceSection, parsed);
      if (placeholderViolations.length > 0 || glossaryViolations.length > 0) {
        this.rejectedDiskCaches.add(rejectedKey);
        logger.warn('[OnDemandTranslation] cached section fails translation validation; re-synthesizing', {
          path: diskPath,
          placeholderViolationCount: placeholderViolations.length,
          glossaryViolationCount: glossaryViolations.length,
          violations: [
            ...placeholderViolations.slice(0, 5).map(summarizeViolation),
            ...glossaryViolations.slice(0, 5).map(summarizeGlossaryViolation),
          ].slice(0, 5),
        });
        return null;
      }
      return parsed;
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
  ): void {
    try {
      fs.mkdirSync(this.storageDir, { recursive: true });
      fs.writeFileSync(
        this.sectionDiskPath(normalized, sectionName),
        JSON.stringify(section, null, 2),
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

    const payload = JSON.stringify(sourceSection, null, 2);
    const prompt = `Translate all UI string values in the following JSON message catalog into language code "${normalized}".
IMPORTANT INVARIANTS:
1. Preserve all JSON keys exactly as they are; keys are stable identifiers, not prose.
2. Translate string values naturally as user-interface text.
3. Preserve placeholders such as {count} and tags such as <endpoint> verbatim.
4. ${formatGlossaryInvariant()}
5. Output ONLY the valid JSON object without markdown code fences or conversational text.

SOURCE JSON:
${payload}`;

    try {
      const rawOutput = await this.providerBridge.completePrompt(prompt);
      const repaired = this.jsonRepairService.repairJsonString(rawOutput);
      const parsed: unknown = JSON.parse(repaired);
      if (!isLocalizedMessageTree(parsed)) {
        logger.warn('[OnDemandTranslation] provider output failed message-tree validation; falling back', {
          locale: normalized,
        });
        return null;
      }
      const placeholderViolations = collectPlaceholderViolations(sourceSection, parsed);
      if (placeholderViolations.length > 0) {
        logger.warn('[OnDemandTranslation] provider output corrupts placeholders; falling back', {
          locale: normalized,
          violationCount: placeholderViolations.length,
          violations: placeholderViolations.slice(0, 5).map(summarizeViolation),
        });
        return null;
      }
      const glossaryViolations = collectGlossaryViolations(sourceSection, parsed);
      if (glossaryViolations.length > 0) {
        logger.warn('[OnDemandTranslation] provider output translates glossary term(s); falling back', {
          locale: normalized,
          violationCount: glossaryViolations.length,
          violations: glossaryViolations.slice(0, 5).map(summarizeGlossaryViolation),
        });
        return null;
      }
      return parsed;
    } catch (error: unknown) {
      logger.warn('[OnDemandTranslation] section synthesis failed; falling back', {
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
    if (Object.keys(sourceEntries).length === 0) {
      return {};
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
        this.safetyTierManager.recordTranslationOutcome(normalized, 'invariant-served');
        continue;
      }

      const match = this.translationMemory?.lookupUnit(normalized, unit) ?? null;
      if (match) {
        const placeholderDiff = diffPlaceholders(source, match.translated);
        const glossaryDiff = diffGlossaryTerms(source, match.translated);
        if (placeholderDiff.ok && glossaryDiff.ok) {
          resolved[key] = match.translated;
          this.safetyTierManager.recordTranslationOutcome(normalized, 'tm-served');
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
      return resolved;
    }
    const providerEntries = Object.fromEntries(
      Object.keys(aiPending).map((key) => [key, maskedByKey.get(key)?.text ?? aiPending[key]]),
    );
    const payload = JSON.stringify(providerEntries, null, 2);
    const prompt = `Translate every value of the following JSON object into the language with ISO code "${normalized}".
IMPORTANT INVARIANTS:
1. Keep every JSON key exactly unchanged; keys are stable identifiers, not prose.
2. Translate only natural-language prose; keep protected ZXUNIT tokens exactly as provided.
3. Preserve placeholders such as {count} verbatim.
4. ${formatGlossaryInvariant()}
5. Output ONLY the resulting JSON object without markdown fences or commentary.

SOURCE JSON:
${payload}`;
    try {
      const rawOutput = await this.providerBridge.completePrompt(prompt);
      const repaired = this.jsonRepairService.repairJsonString(rawOutput);
      const parsed = JSON.parse(repaired) as Record<string, unknown>;
      const clean: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === 'string' && value.trim()) clean[key] = value.trim();
      }

      const valid: Record<string, string> = {};
      const dropped: Array<{
        key: string;
        missing?: readonly string[];
        added?: readonly string[];
        missingTerms?: readonly string[];
        protectedAliasLost?: boolean;
      }> = [];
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
          dropped.push({ key, protectedAliasLost: true });
          this.safetyTierManager.recordTranslationOutcome(normalized, 'fallback-english');
          continue;
        }
        const placeholderDiff = diffPlaceholders(source, translated);
        const glossaryDiff = diffGlossaryTerms(source, translated);
        if (placeholderDiff.ok && glossaryDiff.ok) {
          valid[key] = translated;
          const unit = unitsByKey.get(key);
          if (unit) {
            this.translationMemory?.storeUnit(normalized, unit, translated, this.translationMemoryMetadata());
          }
          this.safetyTierManager.recordTranslationOutcome(normalized, 'ai-validated');
        } else {
          dropped.push({
            key,
            missing: placeholderDiff.missing,
            added: placeholderDiff.added,
            missingTerms: glossaryDiff.missingTerms,
          });
          this.safetyTierManager.recordTranslationOutcome(normalized, 'fallback-english');
        }
      }
      if (unknownKeys.length > 0) {
        logger.warn('[OnDemandTranslation] dropped provider-invented key(s); keys are stable identifiers', {
          locale: normalized,
          unknownCount: unknownKeys.length,
          unknownKeys: unknownKeys.slice(0, 5),
        });
      }
      if (dropped.length > 0) {
        logger.warn(
          '[OnDemandTranslation] dropped translation(s) failing protected-token, placeholder or glossary validation; falling back to English per key',
          {
            locale: normalized,
            droppedCount: dropped.length,
            dropped: dropped.slice(0, 5),
          },
        );
      }
      return { ...resolved, ...valid };
    } catch (error: unknown) {
      logger.warn('[OnDemandTranslation] entry batch translation failed; returning untranslated', {
        locale: normalized,
        error: error instanceof Error ? error.message : String(error),
      });
      return resolved;
    }
  }

  private async synthesizeCatalogViaProvider(targetLocale: string): Promise<LocalizationCatalog | null> {
    if (!this.providerBridge) return null;

    const baseJsonString = JSON.stringify(en, null, 2);
    const prompt = `Translate all UI string values in the following JSON catalog into language code "${targetLocale}".
IMPORTANT INVARIANTS:
1. Preserve all JSON keys exactly as they are.
2. ${formatGlossaryInvariant()}
3. Output ONLY the valid JSON object without markdown code fences or conversational text.

SOURCE JSON:
${baseJsonString}`;

    try {
      const rawOutput = await this.providerBridge.completePrompt(prompt);
      const repaired = this.jsonRepairService.repairJsonString(rawOutput);
      const parsed: unknown = JSON.parse(repaired);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        logger.warn('[OnDemandTranslation] provider output is not a catalog object; falling back', {
          locale: targetLocale,
        });
        return null;
      }
      const placeholderViolations = collectPlaceholderViolations(
        en as unknown as Readonly<Record<string, unknown>>,
        parsed,
      );
      if (placeholderViolations.length > 0) {
        logger.warn('[OnDemandTranslation] provider output corrupts placeholders; falling back', {
          locale: targetLocale,
          violationCount: placeholderViolations.length,
          violations: placeholderViolations.slice(0, 5).map(summarizeViolation),
        });
        return null;
      }
      const glossaryViolations = collectGlossaryViolations(
        en as unknown as Readonly<Record<string, unknown>>,
        parsed,
      );
      if (glossaryViolations.length > 0) {
        logger.warn('[OnDemandTranslation] provider output translates glossary term(s); falling back', {
          locale: targetLocale,
          violationCount: glossaryViolations.length,
          violations: glossaryViolations.slice(0, 5).map(summarizeGlossaryViolation),
        });
        return null;
      }
      return parsed as LocalizationCatalog;
    } catch (error: unknown) {
      logger.warn('[OnDemandTranslation] catalog synthesis failed; falling back', {
        locale: targetLocale,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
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

function lookupCuratedSection(locale: SupportedLocale | null, sectionName: string): GatewayCatalogSection | null {
  if (locale !== 'pt') return null;
  const section = (pt as unknown as Readonly<Record<string, unknown>>)[sectionName];
  return isLocalizedMessageTree(section) ? section : null;
}

function summarizeViolation(violation: PlaceholderViolation): Record<string, unknown> {
  return {
    key: violation.key,
    missing: violation.missing,
    added: violation.added,
    source: excerpt(violation.source),
    translated: excerpt(violation.translated),
  };
}

function excerpt(text: string): string {
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

function summarizeGlossaryViolation(violation: GlossaryViolation): Record<string, unknown> {
  return {
    key: violation.key,
    missingTerms: violation.missingTerms,
    source: excerpt(violation.source),
    translated: excerpt(violation.translated),
  };
}
