import fs from 'node:fs';
import path from 'node:path';

import { logger } from '../../logger.js';
import enCatalog from '../catalogs/temporal/relativeDatePatterns.en.json';
import esCatalog from '../catalogs/temporal/relativeDatePatterns.es.json';
import ptCatalog from '../catalogs/temporal/relativeDatePatterns.pt.json';

export type RelativeDatePatternDefinition = {
  readonly id: string;
  readonly regex: string;
  readonly flags?: string;
  readonly offsetDays?: number;
  readonly format: string;
  readonly type?: 'fixed_offset' | 'dynamic_days_ago';
  readonly matchGroup?: number;
};

export type RelativeDateCatalog = {
  readonly locale: string;
  readonly version: string;
  readonly patterns: readonly RelativeDatePatternDefinition[];
};

export type DateAnchoringResult = {
  readonly text: string;
  readonly modified: boolean;
  readonly matchedPatterns: readonly string[];
};

export interface ITemporalDateAnchoringService {
  anchorDates(
    text: string,
    referenceDate: Date,
    locale?: string,
  ): DateAnchoringResult;
}

/**
 * The catalogs the product ships.
 *
 * They are part of the module, not files the process looks for: a catalog
 * that lives next to the code cannot drift away from it, and the anchored
 * text of a machine is the anchored text of a developer.
 */
const BUILTIN_CATALOGS: Readonly<Record<string, unknown>> = {
  en: enCatalog,
  es: esCatalog,
  pt: ptCatalog,
};

/** The locale every other locale falls back to. */
const FALLBACK_LOCALE = 'en';

/**
 * Whether a value is a pattern of a catalog.
 *
 * The catalogs are data: a pattern that does not describe itself is not a
 * pattern, and a pattern that cannot be applied is not a truth about the
 * text. Both are refused here, where the catalog enters the product.
 */
function isPatternDefinition(value: unknown): value is RelativeDatePatternDefinition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || candidate.id.length === 0) {
    return false;
  }
  if (typeof candidate.regex !== 'string' || candidate.regex.length === 0) {
    return false;
  }
  if (typeof candidate.format !== 'string' || !candidate.format.includes('{date}')) {
    return false;
  }
  if (candidate.offsetDays !== undefined && typeof candidate.offsetDays !== 'number') {
    return false;
  }
  if (candidate.matchGroup !== undefined && typeof candidate.matchGroup !== 'number') {
    return false;
  }
  return true;
}

/**
 * The patterns of a catalog, when the catalog holds them.
 *
 * A catalog that cannot be read is not a catalog: the caller falls back to
 * the catalog of the product instead of anchoring nothing.
 */
function patternsOfCatalog(raw: unknown): readonly RelativeDatePatternDefinition[] | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const candidate = raw as { patterns?: unknown };
  if (!Array.isArray(candidate.patterns)) {
    return null;
  }
  const patterns = candidate.patterns.filter(isPatternDefinition);
  return patterns.length > 0 ? patterns : null;
}

export class TemporalDateAnchoringService implements ITemporalDateAnchoringService {
  private readonly catalogs = new Map<string, readonly RelativeDatePatternDefinition[]>();
  /** The directory of catalogs that replace the ones of the product. */
  private readonly customCatalogDir: string | null;

  constructor(customCatalogDir?: string) {
    const custom = String(customCatalogDir || '').trim();
    this.customCatalogDir = custom ? path.resolve(custom) : null;
  }

  public anchorDates(
    text: string,
    referenceDate: Date,
    locale?: string,
  ): DateAnchoringResult {
    if (!text || typeof text !== 'string') {
      return { text: text || '', modified: false, matchedPatterns: [] };
    }

    const localesToTry: string[] = [];
    if (locale) {
      localesToTry.push(locale.toLowerCase().split(/[-_]/)[0] || FALLBACK_LOCALE);
    } else {
      localesToTry.push(FALLBACK_LOCALE, 'pt', 'es');
    }

    let result = text;
    let modified = false;
    const matchedPatterns: string[] = [];

    const toIsoDate = (d: Date) => d.toISOString().split('T')[0] as string;

    for (const curLocale of localesToTry) {
      const patterns = this.loadPatternsForLocale(curLocale);
      for (const pattern of patterns) {
        try {
          if (pattern.type === 'dynamic_days_ago') {
            const testRegex = new RegExp(pattern.regex, 'i');
            const match = testRegex.exec(result);
            if (match) {
              const groupIndex = pattern.matchGroup ?? 1;
              const capturedCountStr = match[groupIndex];
              if (capturedCountStr) {
                const count = Number.parseInt(capturedCountStr, 10);
                if (Number.isFinite(count) && count >= 0) {
                  const targetDate = toIsoDate(
                    new Date(referenceDate.getTime() - count * 24 * 60 * 60 * 1000),
                  );
                  const replacement = pattern.format.replace('{date}', targetDate);
                  const replaceRegex = new RegExp(pattern.regex, pattern.flags || 'gi');
                  result = result.replace(replaceRegex, replacement);
                  modified = true;
                  matchedPatterns.push(pattern.id);
                }
              }
            }
          } else {
            const testRegex = new RegExp(pattern.regex, 'i');
            if (testRegex.test(result)) {
              const offsetDays = pattern.offsetDays ?? 0;
              const targetDate = toIsoDate(
                new Date(referenceDate.getTime() + offsetDays * 24 * 60 * 60 * 1000),
              );
              const replacement = pattern.format.replace('{date}', targetDate);
              const replaceRegex = new RegExp(pattern.regex, pattern.flags || 'gi');
              result = result.replace(replaceRegex, replacement);
              modified = true;
              matchedPatterns.push(pattern.id);
            }
          }
        } catch (error: unknown) {
          logger.warn(
            `[TemporalDateAnchoringService] Failed to evaluate pattern ${pattern.id} for locale ${curLocale}:`,
            error,
          );
        }
      }
    }

    return {
      text: result,
      modified,
      matchedPatterns,
    };
  }

  /**
   * The patterns of a locale.
   *
   * The catalog of the operator wins over the catalog of the product: the
   * operator knows the words of their own language. A locale without a
   * catalog of its own falls back to English, so a text in an unknown
   * language is still anchored in the dates it names.
   */
  private loadPatternsForLocale(locale: string): readonly RelativeDatePatternDefinition[] {
    const cached = this.catalogs.get(locale);
    if (cached) {
      return cached;
    }

    const patterns =
      this.readCustomCatalog(locale) ??
      patternsOfCatalog(BUILTIN_CATALOGS[locale]) ??
      patternsOfCatalog(BUILTIN_CATALOGS[FALLBACK_LOCALE]) ??
      [];

    this.catalogs.set(locale, patterns);
    return patterns;
  }

  /** The patterns of a locale, when the operator ships a catalog for it. */
  private readCustomCatalog(locale: string): readonly RelativeDatePatternDefinition[] | null {
    if (!this.customCatalogDir) {
      return null;
    }
    const catalogPath = path.join(this.customCatalogDir, `relativeDatePatterns.${locale}.json`);
    if (!fs.existsSync(catalogPath)) {
      return null;
    }
    try {
      const raw = fs.readFileSync(catalogPath, 'utf8');
      return patternsOfCatalog(JSON.parse(raw));
    } catch (error: unknown) {
      logger.warn(`[TemporalDateAnchoringService] Failed reading catalog from ${catalogPath}:`, error);
      return null;
    }
  }
}
