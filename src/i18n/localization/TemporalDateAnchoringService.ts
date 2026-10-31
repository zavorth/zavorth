import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../logger.js';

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

export class TemporalDateAnchoringService implements ITemporalDateAnchoringService {
  private readonly catalogs = new Map<string, readonly RelativeDatePatternDefinition[]>();
  private readonly catalogBaseDir: string;

  constructor(customCatalogDir?: string) {
    this.catalogBaseDir =
      customCatalogDir ||
      path.join(process.cwd(), 'src', 'services', 'localization', 'catalogs', 'temporal');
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
      localesToTry.push(locale.toLowerCase().split(/[-_]/)[0] || 'en');
    } else {
      localesToTry.push('en', 'pt', 'es');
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
                const replaceRegex = new RegExp(pattern.regex, 'gi');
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
            const replaceRegex = new RegExp(pattern.regex, 'gi');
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

  private loadPatternsForLocale(locale: string): readonly RelativeDatePatternDefinition[] {
    const cached = this.catalogs.get(locale);
    if (cached) {
      return cached;
    }

    const catalogPath = path.join(this.catalogBaseDir, `relativeDatePatterns.${locale}.json`);
    if (fs.existsSync(catalogPath)) {
      try {
        const raw = fs.readFileSync(catalogPath, 'utf8');
        const parsed: RelativeDateCatalog = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.patterns)) {
          this.catalogs.set(locale, parsed.patterns);
          return parsed.patterns;
        }
      } catch (error: unknown) {
        logger.warn(`[TemporalDateAnchoringService] Failed reading catalog from ${catalogPath}:`, error);
      }
    }

    // Embedded locale-specific patterns - enables zero-config operation
    const localePatterns: Record<string, readonly RelativeDatePatternDefinition[]> = {
      en: [
        { id: 'yesterday', regex: '\\byesterday\\b', type: 'fixed_offset', offsetDays: -1, format: '{date}' },
        { id: 'today', regex: '\\btoday\\b', type: 'fixed_offset', offsetDays: 0, format: '{date}' },
        { id: 'tomorrow', regex: '\\btomorrow\\b', type: 'fixed_offset', offsetDays: 1, format: '{date}' },
        { id: 'days_ago', regex: '\\b(\\d+)\\s*days?\\s*ago\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'on {date}' },
        { id: 'day_ago', regex: '\\b(\\d+)\\s*day\\s*ago\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'on {date}' },
        { id: 'weeks_ago', regex: '\\b(\\d+)\\s*weeks?\\s*ago\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'on {date}' },
        { id: 'months_ago', regex: '\\b(\\d+)\\s*months?\\s*ago\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'on {date}' },
        { id: 'years_ago', regex: '\\b(\\d+)\\s*years?\\s*ago\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'on {date}' },
      ],
      pt: [
        { id: 'ontem', regex: '\\bontem\\b', type: 'fixed_offset', offsetDays: -1, format: '{date}' },
        { id: 'hoje', regex: '\\bhoje\\b', type: 'fixed_offset', offsetDays: 0, format: '{date}' },
        { id: 'amanha', regex: '\\bamanh[ãa]\\b', type: 'fixed_offset', offsetDays: 1, format: '{date}' },
        { id: 'dias_atras', regex: '\\b(\\d+)\\s*dias?\\s*atr[aá]s\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'em {date}' },
        { id: 'semanas_atras', regex: '\\b(\\d+)\\s*semanas?\\s*atr[aá]s\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'em {date}' },
        { id: 'meses_atras', regex: '\\b(\\d+)\\s*meses?\\s*atr[aá]s\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'em {date}' },
        { id: 'anos_atras', regex: '\\b(\\d+)\\s*anos?\\s*atr[aá]s\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'em {date}' },
      ],
      es: [
        { id: 'ayer', regex: '\\bayer\\b', type: 'fixed_offset', offsetDays: -1, format: '{date}' },
        { id: 'hoy', regex: '\\bhoy\\b', type: 'fixed_offset', offsetDays: 0, format: '{date}' },
        { id: 'manana', regex: '\\bmañana\\b', type: 'fixed_offset', offsetDays: 1, format: '{date}' },
        { id: 'dias_atras', regex: '\\b(\\d+)\\s*días?\\s*atrás\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'en {date}' },
        { id: 'semanas_atras', regex: '\\b(\\d+)\\s*semanas?\\s*atrás\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'en {date}' },
        { id: 'meses_atras', regex: '\\b(\\d+)\\s*meses?\\s*atrás\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'en {date}' },
        { id: 'anos_atras', regex: '\\b(\\d+)\\s*años?\\s*atrás\\b', type: 'dynamic_days_ago', matchGroup: 1, format: 'en {date}' },
      ],
    };

    const patterns = localePatterns[locale] || localePatterns.en;
    this.catalogs.set(locale, patterns);
    return patterns;
  }
}
