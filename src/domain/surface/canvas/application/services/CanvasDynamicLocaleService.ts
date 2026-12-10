/**
 * CanvasDynamicLocaleService — dynamic locale resolution for the canvas
 * presentation layer beyond the static five-locale catalog. Resolution
 * order per locale: static catalog -> in-memory LRU -> on-disk JSON cache
 * -> port translation of the EN canonical strings -> EN fallback. Every
 * path is defensive: resolve, peek and clearCache NEVER throw.
 *
 * The EN canonical entry list is derived ONCE from
 * resolveCanvasLocaleFromCatalog('en'); no string values are hardcoded
 * here. The function-valued `integritySalvaged` key is never translated:
 * the EN canonical function is reused (rebound) for every locale,
 * including disk round-trips where it is stored as a marker and restored
 * on load.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
  hasCanvasLocaleInCatalog,
  resolveCanvasLocaleFromCatalog,
} from '../../presentation/canvasLocaleCatalog.js';
import type { CanvasLocaleStrings } from '../../presentation/localeStrings.js';
import { logger } from '../../../../../logger.js';

/** EN canonical strings — the single source every translation is derived from. */
const EN_CANONICAL = resolveCanvasLocaleFromCatalog('en');

/** Keys of CanvasLocaleStrings whose values are plain translatable strings. */
type CanvasLocaleStringKey = {
  [K in keyof CanvasLocaleStrings]: CanvasLocaleStrings[K] extends string ? K : never;
}[keyof CanvasLocaleStrings];

/** Translatable (string-valued) entries of the EN canonical — derived once. */
const EN_STRING_ENTRIES: ReadonlyArray<{ key: string; value: string }> = Object.entries(
  EN_CANONICAL,
).flatMap(([key, value]) => (typeof value === 'string' ? [{ key, value }] : []));

/** Translatable key list — derived once from EN_STRING_ENTRIES. */
const EN_STRING_KEYS: readonly CanvasLocaleStringKey[] = EN_STRING_ENTRIES.map(
  (entry) => entry.key as CanvasLocaleStringKey,
);

/** Disk marker standing in for the non-serializable integritySalvaged function. */
const INTEGRITY_SALVAGED_MARKER = '__CANVAS_LOCALE_FUNCTION__';

/** Default in-memory LRU capacity. */
const DEFAULT_MAX_MEMORY_ENTRIES = 32;

/** Translation request handed to the locale translation port. */
export interface CanvasLocaleTranslationRequest {
  /** Normalized BCP-47 tag the entries must be translated into. */
  targetLocale: string;
  /** Translatable entries derived from the EN canonical strings. */
  entries: ReadonlyArray<{ key: string; value: string }>;
}

/** Raw port outcome — 'ready' carries the translations, 'error' a reason. */
export interface CanvasLocaleTranslationResult {
  status: 'ready' | 'error';
  translations?: Record<string, string>;
  message?: string;
}

/** Port implemented by concrete locale-translation adapters. */
export interface ICanvasLocaleTranslationPort {
  translate(request: CanvasLocaleTranslationRequest): Promise<CanvasLocaleTranslationResult>;
}

/**
 * Canonicalizes a BCP-47 tag: trims, lowercases the language subtag,
 * uppercases the region subtag (2 letters or 3 digits), keeps every
 * other subtag (script, singleton, variant, private-use) as-is and drops
 * empty segments. An empty input yields the empty string — the caller
 * decides the fallback.
 */
export function normalizeCanvasLocaleTag(tag: string): string {
  if (typeof tag !== 'string') {
    return '';
  }
  const trimmed = tag.trim();
  if (trimmed.length === 0) {
    return '';
  }
  const segments = trimmed.split('-').filter((segment) => segment.length > 0);
  if (segments.length === 0) {
    return '';
  }
  return segments
    .map((segment, index) => {
      if (index === 0) {
        return segment.toLowerCase();
      }
      if (isRegionSubtag(segment)) {
        return segment.toUpperCase();
      }
      return segment;
    })
    .join('-');
}

/** Region subtags are exactly 2 letters (ISO 3166) or 3 digits (UN M49). */
function isRegionSubtag(segment: string): boolean {
  if (segment.length === 2) {
    return /^[A-Za-z]{2}$/.test(segment);
  }
  if (segment.length === 3) {
    return /^[0-9]{3}$/.test(segment);
  }
  return false;
}

/** Where a resolved locale came from. */
export type CanvasLocaleResolutionSource = 'catalog' | 'memory' | 'disk' | 'translated' | 'fallback';

export interface CanvasDynamicLocaleServiceOptions {
  translationPort: ICanvasLocaleTranslationPort;
  /** Disk cache dir for translated locales (JSON per locale). null = memory-only. Default: null. */
  cacheDir?: string | null;
  /** LRU capacity for the in-memory cache. Default 32. */
  maxMemoryEntries?: number;
}

export class CanvasDynamicLocaleService {
  private readonly translationPort: ICanvasLocaleTranslationPort | undefined;
  private readonly cacheDir: string | null;
  private readonly maxMemoryEntries: number;
  /** LRU via Map insertion order: hit = delete + re-set; oldest = first key. */
  private readonly memory = new Map<string, CanvasLocaleStrings>();

  constructor(options: CanvasDynamicLocaleServiceOptions) {
    this.translationPort = options?.translationPort;
    const requestedDir = typeof options?.cacheDir === 'string' ? options.cacheDir.trim() : '';
    this.cacheDir = requestedDir.length > 0 ? requestedDir : null;
    const requestedCapacity =
      typeof options?.maxMemoryEntries === 'number' && Number.isFinite(options.maxMemoryEntries)
        ? Math.floor(options.maxMemoryEntries)
        : DEFAULT_MAX_MEMORY_ENTRIES;
    this.maxMemoryEntries = Math.max(1, requestedCapacity);
  }

  /**
   * Resolution order: static 5-locale catalog -> memory LRU -> disk JSON ->
   * LLM translation of the EN canonical -> cache -> EN fallback. NEVER
   * throws.
   */
  async resolve(
    locale: string,
  ): Promise<{ strings: CanvasLocaleStrings; source: CanvasLocaleResolutionSource }> {
    try {
      const normalized = normalizeCanvasLocaleTag(locale);
      if (normalized.length === 0) {
        return { strings: EN_CANONICAL, source: 'fallback' };
      }
      if (hasCanvasLocaleInCatalog(normalized)) {
        return { strings: resolveCanvasLocaleFromCatalog(normalized), source: 'catalog' };
      }
      const fromMemory = this.readFromMemory(normalized);
      if (fromMemory !== null) {
        return { strings: fromMemory, source: 'memory' };
      }
      const fromDisk = this.readFromDisk(normalized);
      if (fromDisk !== null) {
        this.rememberInMemory(normalized, fromDisk);
        return { strings: fromDisk, source: 'disk' };
      }
      const translated = await this.resolveViaTranslation(normalized);
      if (translated !== null) {
        this.rememberInMemory(normalized, translated);
        this.writeToDisk(normalized, translated);
        return { strings: translated, source: 'translated' };
      }
      return { strings: EN_CANONICAL, source: 'fallback' };
    } catch {
      return { strings: EN_CANONICAL, source: 'fallback' };
    }
  }

  /** Sync cache-only lookup (memory + disk, NO translation). Returns null when absent. */
  peek(locale: string): CanvasLocaleStrings | null {
    try {
      const normalized = normalizeCanvasLocaleTag(locale);
      if (normalized.length === 0) {
        return null;
      }
      const fromMemory = this.memory.get(normalized);
      if (fromMemory) {
        return fromMemory;
      }
      return this.readFromDisk(normalized);
    } catch {
      return null;
    }
  }

  /** Clears the in-memory LRU and the on-disk JSON cache entries (best effort). */
  clearCache(): void {
    this.memory.clear();
    if (!this.cacheDir) {
      return;
    }
    try {
      for (const name of readdirSync(this.cacheDir)) {
        if (!name.endsWith('.json') && !name.endsWith('.json.tmp')) {
          continue;
        }
        const candidate = join(this.cacheDir, name);
        try {
          if (!statSync(candidate).isFile()) {
            continue;
          }
          rmSync(candidate, { force: true });
        } catch (error) { logger.debug('A single unreadable entry never breaks the whole cleanup.', error); }
      }
    } catch (error) { logger.debug('A missing/unreadable cacheDir never breaks clearCache.', error); }
  }

  /** Memory-LRU read: refreshes recency on hit. */
  private readFromMemory(normalized: string): CanvasLocaleStrings | null {
    const hit = this.memory.get(normalized);
    if (!hit) {
      return null;
    }
    this.memory.delete(normalized);
    this.memory.set(normalized, hit);
    return hit;
  }

  /** Memory-LRU write: re-set for recency, evict oldest beyond capacity. */
  private rememberInMemory(normalized: string, strings: CanvasLocaleStrings): void {
    this.memory.delete(normalized);
    this.memory.set(normalized, strings);
    while (this.memory.size > this.maxMemoryEntries) {
      const oldest = this.memory.keys().next();
      if (oldest.done) {
        break;
      }
      this.memory.delete(oldest.value);
    }
  }

  /** Disk read: corrupt/unreadable/foreign payloads degrade to null (fall through). */
  private readFromDisk(normalized: string): CanvasLocaleStrings | null {
    if (!this.cacheDir) {
      return null;
    }
    try {
      const file = join(this.cacheDir, `${normalized}.json`);
      if (!existsSync(file)) {
        return null;
      }
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown;
      const translations = parseLocaleDiskPayload(parsed, normalized);
      if (translations === null) {
        return null;
      }
      return buildLocaleStrings(translations);
    } catch {
      return null;
    }
  }

  /** Disk write: temp file + rename when possible, direct write otherwise. */
  private writeToDisk(normalized: string, strings: CanvasLocaleStrings): void {
    if (!this.cacheDir) {
      return;
    }
    try {
      mkdirSync(this.cacheDir, { recursive: true });
      const payload = serializeLocaleForDisk(normalized, strings);
      const file = join(this.cacheDir, `${normalized}.json`);
      const temp = `${file}.tmp`;
      writeFileSync(temp, payload);
      try {
        renameSync(temp, file);
      } catch {
        writeFileSync(file, payload);
      }
    } catch (error) { logger.debug('Disk cache write failures never break resolution.', error); }
  }

  /** Port translation: full-key validation; null on any failure (caller falls back). */
  private async resolveViaTranslation(normalized: string): Promise<CanvasLocaleStrings | null> {
    const port = this.translationPort;
    if (!port || typeof port.translate !== 'function') {
      return null;
    }
    let result: CanvasLocaleTranslationResult;
    try {
      result = await port.translate({
        targetLocale: normalized,
        entries: EN_STRING_ENTRIES,
      });
    } catch {
      return null;
    }
    const translations = extractValidatedTranslations(result);
    if (translations === null) {
      return null;
    }
    return buildLocaleStrings(translations);
  }
}

/** Validates a port outcome: every EN string key must resolve to a non-empty string. */
function extractValidatedTranslations(
  result: CanvasLocaleTranslationResult | null | undefined,
): Record<string, string> | null {
  if (!result || result.status !== 'ready') {
    return null;
  }
  const translations = result.translations;
  if (!isPlainRecord(translations)) {
    return null;
  }
  const validated: Record<string, string> = {};
  for (const key of EN_STRING_KEYS) {
    const value = translations[key];
    if (typeof value !== 'string' || value.trim().length === 0) {
      return null;
    }
    validated[key] = value;
  }
  return validated;
}

/** Validates a disk payload { locale, strings }: marker + full non-empty key set. */
function parseLocaleDiskPayload(raw: unknown, expectedLocale: string): Record<string, string> | null {
  if (!isPlainRecord(raw) || raw.locale !== expectedLocale) {
    return null;
  }
  const strings = raw.strings;
  if (!isPlainRecord(strings) || strings.integritySalvaged !== INTEGRITY_SALVAGED_MARKER) {
    return null;
  }
  const translations: Record<string, string> = {};
  for (const key of EN_STRING_KEYS) {
    const value = strings[key];
    if (typeof value !== 'string' || value.trim().length === 0) {
      return null;
    }
    translations[key] = value;
  }
  return translations;
}

/** Serializes for disk: string keys + the integritySalvaged marker. */
function serializeLocaleForDisk(locale: string, strings: CanvasLocaleStrings): string {
  const record: Record<string, string> = {};
  for (const key of EN_STRING_KEYS) {
    record[key] = strings[key];
  }
  record.integritySalvaged = INTEGRITY_SALVAGED_MARKER;
  return JSON.stringify({ locale, strings: record }, null, 2);
}

/** Builds locale strings from validated translations, rebinding the EN function. */
function buildLocaleStrings(translations: Record<string, string>): CanvasLocaleStrings {
  const strings = { integritySalvaged: EN_CANONICAL.integritySalvaged } as CanvasLocaleStrings;
  for (const key of EN_STRING_KEYS) {
    strings[key] = translations[key];
  }
  return strings;
}

/** Structural record check — no arrays, no null. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
