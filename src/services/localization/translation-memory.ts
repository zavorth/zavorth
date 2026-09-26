/**
 * Persistent translation memory for on-demand translation.
 *
 * Repeated phrases are machine-translated once and reused everywhere: every
 * validated AI translation is remembered per locale under ~/.zavorth/tm and
 * looked up before the provider is ever consulted. Lookups resolve in three
 * levels — exact source match, normalized match (case/whitespace/trailing
 * punctuation variants), and fuzzy match (normalized Levenshtein similarity
 * above a conservative threshold). Consumers must re-validate every hit
 * against the current placeholder and glossary rules before using it, so
 * stale or drifted entries can never surface broken text.
 *
 * Stewardship (plan rule §6.2.8 — the memory is precious): entries are never
 * discarded lightly. Expiration (pruneOldEntries) and glossary-driven
 * invalidation (revalidateAgainstGlossary) are explicit maintenance actions,
 * not automatic background deletion.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { logger } from '../../logger.js';
import { diffGlossaryTerms } from './glossary.js';
import type { TranslationUnit, TranslationUnitKind } from './translation-unit.js';

/** How a translation-memory lookup matched. */
export type TranslationMemoryMatchType = 'exact' | 'normalized' | 'fuzzy';

/** One lookup hit with its provenance. */
export interface TranslationMemoryMatch {
  readonly translated: string;
  readonly similarity: number;
  readonly matchType: TranslationMemoryMatchType;
  readonly useCount: number;
  readonly sourceFingerprint?: string;
}

/** One stored source→translation pair with usage metadata. */
export interface TranslationMemoryEntry {
  readonly source: string;
  readonly translated: string;
  readonly createdAt: number;
  readonly lastUsedAt: number;
  readonly useCount: number;
  readonly sourceFingerprint?: string;
  readonly policyVersion?: number;
  readonly glossaryVersion?: string;
  readonly unitKind?: TranslationUnitKind;
}

export interface TranslationMemoryMetadata {
  readonly sourceFingerprint?: string;
  readonly policyVersion?: number;
  readonly glossaryVersion?: string;
  readonly unitKind?: TranslationUnitKind;
}

export interface TranslationMemoryOptions {
  /** Directory holding one <locale>.json file per locale. Default: ~/.zavorth/tm. */
  readonly storageDir?: string;
  /** Minimum normalized Levenshtein similarity for fuzzy matches. Default: 0.92. */
  readonly fuzzyThreshold?: number;
  /** Clock injection for deterministic tests. Default: Date.now. */
  readonly now?: () => number;
}

/** Per-process operation counters (lookups, hits, stores). */
export interface TranslationMemoryRuntimeStats {
  readonly lookups: number;
  readonly exactHits: number;
  readonly normalizedHits: number;
  readonly fuzzyHits: number;
  readonly misses: number;
  readonly stored: number;
  /** Provider calls avoided by serving remembered translations. */
  readonly aiCallsAvoided: number;
}

/** Stored-state summary for one locale (used by maintenance reporting). */
export interface TranslationMemoryStorageReportEntry {
  readonly entries: number;
  readonly totalUses: number;
  readonly oldestLastUsedAt: number | null;
}

interface MutableEntry {
  source: string;
  translated: string;
  createdAt: number;
  lastUsedAt: number;
  useCount: number;
  sourceFingerprint?: string;
  policyVersion?: number;
  glossaryVersion?: string;
  unitKind?: TranslationUnitKind;
}

interface LocaleStore {
  entries: Map<string, MutableEntry>;
  normalizedIndex: Map<string, MutableEntry>;
  loaded: boolean;
}

/** Persistent per-locale translation memory with exact, normalized, and fuzzy lookup. */
export class TranslationMemory {
  private readonly storageDir: string;
  private readonly fuzzyThreshold: number;
  private readonly now: () => number;
  private readonly stores: Map<string, LocaleStore>;
  private readonly stats = {
    lookups: 0,
    exactHits: 0,
    normalizedHits: 0,
    fuzzyHits: 0,
    misses: 0,
    stored: 0,
  };

  public constructor(options: TranslationMemoryOptions = {}) {
    this.storageDir = options.storageDir ?? path.join(os.homedir(), '.zavorth', 'tm');
    this.fuzzyThreshold = options.fuzzyThreshold ?? 0.92;
    this.now = options.now ?? (() => Date.now());
    this.stores = new Map();
  }

  /**
   * Look up the best remembered translation for a source text. Hits update
   * usage metadata (useCount, lastUsedAt) and persist immediately.
   */
  public lookup(locale: string, source: string): TranslationMemoryMatch | null {
    const store = this.ensureStore(locale);
    this.stats.lookups += 1;

    const exact = store.entries.get(source);
    if (exact) {
      this.recordHit(locale, store, exact);
      this.stats.exactHits += 1;
      return this.toMatch(exact, 1, 'exact');
    }

    const normalized = store.normalizedIndex.get(normalizeText(source));
    if (normalized) {
      this.recordHit(locale, store, normalized);
      this.stats.normalizedHits += 1;
      return this.toMatch(normalized, similarityOf(source, normalized.source), 'normalized');
    }

    let best: { entry: MutableEntry; similarity: number } | null = null;
    const maxLengthBound = 1 / this.fuzzyThreshold - 1;
    for (const entry of store.entries.values()) {
      const lengthGap = Math.abs(source.length - entry.source.length);
      const maxLength = Math.max(source.length, entry.source.length);
      if (maxLength > 0 && lengthGap / maxLength > maxLengthBound) continue;
      const similarity = similarityOf(source, entry.source);
      if (similarity >= this.fuzzyThreshold && (!best || similarity > best.similarity)) {
        best = { entry, similarity };
      }
    }
    if (best) {
      this.recordHit(locale, store, best.entry);
      this.stats.fuzzyHits += 1;
      return this.toMatch(best.entry, best.similarity, 'fuzzy');
    }

    this.stats.misses += 1;
    return null;
  }

  /** Remember a validated translation for a source text (overwrites in place, keeps usage stats). */
  public store(
    locale: string,
    source: string,
    translated: string,
    metadata: TranslationMemoryMetadata = {},
  ): void {
    const store = this.ensureStore(locale);
    const existing = store.entries.get(source);
    const entry: MutableEntry = {
      source,
      translated,
      createdAt: existing?.createdAt ?? this.now(),
      lastUsedAt: existing?.lastUsedAt ?? this.now(),
      useCount: existing?.useCount ?? 0,
      sourceFingerprint: metadata.sourceFingerprint ?? existing?.sourceFingerprint,
      policyVersion: metadata.policyVersion ?? existing?.policyVersion,
      glossaryVersion: metadata.glossaryVersion ?? existing?.glossaryVersion,
      unitKind: metadata.unitKind ?? existing?.unitKind,
    };
    store.entries.set(source, entry);
    const normalizedKey = normalizeText(source);
    if (!store.normalizedIndex.has(normalizedKey)) {
      store.normalizedIndex.set(normalizedKey, entry);
    }
    this.stats.stored += 1;
    this.persistLocale(locale, store);
  }

  /** Store a validated translation together with its unit fingerprint. */
  public storeUnit(
    locale: string,
    unit: TranslationUnit,
    translated: string,
    metadata: Omit<TranslationMemoryMetadata, 'sourceFingerprint' | 'unitKind'> = {},
  ): void {
    this.store(locale, unit.source, translated, {
      ...metadata,
      sourceFingerprint: unit.fingerprint,
      unitKind: unit.kind,
    });
  }

  /** Prefer a fingerprint-validated hit; fall back to legacy text lookup. */
  public lookupUnit(locale: string, unit: TranslationUnit): TranslationMemoryMatch | null {
    const store = this.ensureStore(locale);
    for (const entry of store.entries.values()) {
      if (entry.sourceFingerprint !== unit.fingerprint) continue;
      this.recordHit(locale, store, entry);
      this.stats.exactHits += 1;
      return this.toMatch(entry, 1, 'exact');
    }
    return this.lookup(locale, unit.source);
  }

  /** Whether any entry exists for a locale (drives the Tier 2 probe). */
  public hasEntries(locale: string): boolean {
    return this.ensureStore(locale).entries.size > 0;
  }

  /** Number of stored entries for a locale. */
  public entryCount(locale: string): number {
    return this.ensureStore(locale).entries.size;
  }

  /**
   * Explicit maintenance: remove entries not used within `maxAgeMs`.
   * Returns the number of pruned entries. Never runs automatically.
   */
  public pruneOldEntries(maxAgeMs: number): number {
    const cutoff = this.now() - maxAgeMs;
    let pruned = 0;
    for (const [locale, store] of this.stores) {
      if (store.entries.size === 0) continue;
      const kept: MutableEntry[] = [];
      for (const entry of store.entries.values()) {
        if (entry.lastUsedAt < cutoff) {
          pruned += 1;
        } else {
          kept.push(entry);
        }
      }
      if (kept.length !== store.entries.size) {
        this.rebuildStore(store, kept);
        this.persistLocale(locale, store);
      }
    }
    return pruned;
  }

  /**
   * Explicit maintenance: drop entries whose translation lost a neverTranslate
   * glossary term (stale entries written before a glossary change). Returns
   * the number of invalidated entries. Never runs automatically.
   */
  public revalidateAgainstGlossary(): number {
    let removed = 0;
    for (const [locale, store] of this.stores) {
      if (store.entries.size === 0) continue;
      const kept: MutableEntry[] = [];
      for (const entry of store.entries.values()) {
        if (diffGlossaryTerms(entry.source, entry.translated).ok) {
          kept.push(entry);
        } else {
          removed += 1;
        }
      }
      if (kept.length !== store.entries.size) {
        this.rebuildStore(store, kept);
        this.persistLocale(locale, store);
      }
    }
    return removed;
  }

  /** Per-process operation counters. */
  public getRuntimeStats(): TranslationMemoryRuntimeStats {
    const hits = this.stats.exactHits + this.stats.normalizedHits + this.stats.fuzzyHits;
    return { ...this.stats, aiCallsAvoided: hits };
  }

  /** Stored-state summary per locale, reading whatever exists on disk. */
  public getStorageReport(): Record<string, TranslationMemoryStorageReportEntry> {
    const report: Record<string, TranslationMemoryStorageReportEntry> = {};
    try {
      if (!fs.existsSync(this.storageDir)) return report;
      for (const name of fs.readdirSync(this.storageDir)) {
        if (!name.endsWith('.json')) continue;
        const locale = name.slice(0, -'.json'.length);
        const store = this.ensureStore(locale);
        if (store.entries.size === 0) continue;
        let totalUses = 0;
        let oldestLastUsedAt: number | null = null;
        for (const entry of store.entries.values()) {
          totalUses += entry.useCount;
          if (oldestLastUsedAt === null || entry.lastUsedAt < oldestLastUsedAt) {
            oldestLastUsedAt = entry.lastUsedAt;
          }
        }
        report[locale] = { entries: store.entries.size, totalUses, oldestLastUsedAt };
      }
    } catch (error: unknown) {
      logger.debug('[TranslationMemory] storage report unavailable', {
        dir: this.storageDir,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return report;
  }

  private ensureStore(locale: string): LocaleStore {
    const key = locale.trim().toLowerCase();
    let store = this.stores.get(key);
    if (!store) {
      store = { entries: new Map(), normalizedIndex: new Map(), loaded: false };
      this.stores.set(key, store);
    }
    if (!store.loaded) {
      store.loaded = true;
      this.loadLocaleFromDisk(key, store);
    }
    return store;
  }

  private loadLocaleFromDisk(locale: string, store: LocaleStore): void {
    const filePath = this.localePath(locale);
    try {
      if (!fs.existsSync(filePath)) return;
      const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      const rawEntries = (parsed as Record<string, unknown>).entries;
      if (!Array.isArray(rawEntries)) return;
      const loaded: MutableEntry[] = [];
      for (const candidate of rawEntries) {
        if (candidate === null || typeof candidate !== 'object') continue;
        const record = candidate as Record<string, unknown>;
        if (
          typeof record.source !== 'string' ||
          typeof record.translated !== 'string' ||
          !record.source ||
          !record.translated
        ) {
          continue;
        }
        loaded.push({
          source: record.source,
          translated: record.translated,
          createdAt: typeof record.createdAt === 'number' ? record.createdAt : this.now(),
          lastUsedAt: typeof record.lastUsedAt === 'number' ? record.lastUsedAt : this.now(),
          useCount: typeof record.useCount === 'number' ? record.useCount : 0,
          sourceFingerprint: typeof record.sourceFingerprint === 'string' ? record.sourceFingerprint : undefined,
          policyVersion: typeof record.policyVersion === 'number' ? record.policyVersion : undefined,
          glossaryVersion: typeof record.glossaryVersion === 'string' ? record.glossaryVersion : undefined,
          unitKind:
            record.unitKind === 'invariant' || record.unitKind === 'mixed' || record.unitKind === 'prose'
              ? record.unitKind
              : undefined,
        });
      }
      this.rebuildStore(store, loaded);
    } catch (error: unknown) {
      // Corrupted files start empty; the memory rebuilds from new stores.
      logger.debug('[TranslationMemory] unreadable locale file; starting empty', {
        path: filePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private persistLocale(locale: string, store: LocaleStore): void {
    const filePath = this.localePath(locale);
    try {
      fs.mkdirSync(this.storageDir, { recursive: true });
      fs.writeFileSync(
        filePath,
        JSON.stringify({ entries: [...store.entries.values()] }, null, 2),
        'utf8',
      );
    } catch (error: unknown) {
      // Read-only filesystems keep the memory memory-resident only.
      logger.debug('[TranslationMemory] persist skipped (read-only storage?)', {
        path: filePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private recordHit(locale: string, store: LocaleStore, entry: MutableEntry): void {
    entry.useCount += 1;
    entry.lastUsedAt = this.now();
    this.persistLocale(locale, store);
  }

  private rebuildStore(store: LocaleStore, entries: readonly MutableEntry[]): void {
    store.entries = new Map(entries.map((entry) => [entry.source, entry]));
    store.normalizedIndex = new Map();
    for (const entry of entries) {
      const normalizedKey = normalizeText(entry.source);
      if (!store.normalizedIndex.has(normalizedKey)) {
        store.normalizedIndex.set(normalizedKey, entry);
      }
    }
  }

  private toMatch(
    entry: MutableEntry,
    similarity: number,
    matchType: TranslationMemoryMatchType,
  ): TranslationMemoryMatch {
    return {
      translated: entry.translated,
      similarity,
      matchType,
      useCount: entry.useCount,
      sourceFingerprint: entry.sourceFingerprint,
    };
  }

  private localePath(locale: string): string {
    return path.join(this.storageDir, `${locale.trim().toLowerCase()}.json`);
  }
}

/** Case, whitespace, and trailing-punctuation-insensitive source key. */
function normalizeText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.!?…]+$/, '');
}

function similarityOf(a: string, b: string): number {
  if (a === b) return 1;
  const maxLength = Math.max(a.length, b.length);
  if (maxLength === 0) return 1;
  return 1 - levenshteinDistance(a, b) / maxLength;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current: number[] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}
