/**
 * Cumulative translation-coverage metrics.
 *
 * Tracks the origin of every translation event per locale — curated-served,
 * translation-memory, validated AI, English fallback, and refusals — in two
 * buckets: catalog flows (catalog, section, string batches) and dynamic text.
 * Counters are cumulative and persist across restarts, so coverage regressions
 * stay visible over the lifetime of an installation.
 *
 * Threshold enforcement (plan §5 Fase 5 task 4): the `evaluate` snapshots are
 * compared against configurable minimum curated+TM percentages. Curated locales
 * are expected to be served from curated catalogs (their threshold guards
 * against wiring regressions, e.g. a curated locale suddenly resolving
 * through AI); registry locales are best-effort by policy. Enforcement only
 * applies once a locale accumulated enough events, so fresh machines with no
 * data are never blocked. Dynamic text is reported but never counted against
 * thresholds: it is ephemeral best-effort by design.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { logger } from '../../logger.js';
import {
  CURATED_LOCALES,
  resolveLocaleTag,
  type SupportedLocale,
} from './localeContracts.js';
import type { TranslationOutcomeKind } from './safety-tier-manager.js';

/** Flow bucket: catalog-side flows versus ephemeral dynamic text. */
export type CoverageBucket = 'catalog' | 'dynamic';

const OUTCOME_KINDS: readonly TranslationOutcomeKind[] = [
  'curated-served',
  'ai-validated',
  'tm-served',
  'invariant-served',
  'fallback-english',
  'refused',
];

/** Persisted per-locale counters, one set per bucket. */
export interface LocaleCoverageRecord {
  readonly catalog: Readonly<Record<TranslationOutcomeKind, number>>;
  readonly dynamic: Readonly<Record<TranslationOutcomeKind, number>>;
}

/** Derived per-locale snapshot with percentages over the catalog bucket. */
export interface LocaleCoverageSnapshot {
  readonly locale: string;
  readonly declared: boolean;
  readonly curatedLocale: boolean;
  readonly catalogEvents: number;
  readonly dynamicEvents: number;
  readonly byKind: Readonly<Record<TranslationOutcomeKind, number>>;
  readonly dynamicByKind: Readonly<Record<TranslationOutcomeKind, number>>;
  readonly curatedPercent: number;
  readonly tmPercent: number;
  readonly aiPercent: number;
  readonly invariantPercent: number;
  readonly fallbackPercent: number;
  readonly curatedPlusTmPercent: number;
}

/** Threshold policy applied to snapshots. */
export interface CoverageThresholds {
  /** Minimum catalog-bucket events before a locale is enforced. */
  readonly minEventsPerLocale: number;
  readonly curatedLocales: { readonly minCuratedPlusTmPercent: number };
  readonly registryLocales: { readonly minCuratedPlusTmPercent: number };
}

/** One threshold evaluation for a locale. */
export interface CoverageEvaluation {
  readonly locale: string;
  readonly curatedLocale: boolean;
  readonly applies: boolean;
  readonly eventsConsidered: number;
  readonly curatedPlusTmPercent: number;
  readonly thresholdPercent: number;
  readonly ok: boolean;
  readonly reason: string;
}

export interface CoverageCollectorOptions {
  /** Persistent counters file. Default: ~/.zavorth/coverage/i18n-coverage.json. */
  readonly storagePath?: string;
}

const CURATED_LOCALE_SET: ReadonlySet<string> = new Set(CURATED_LOCALES);

type MutableKindCounts = Record<TranslationOutcomeKind, number>;

function emptyKindCounts(): MutableKindCounts {
  const counts = {} as MutableKindCounts;
  for (const kind of OUTCOME_KINDS) counts[kind] = 0;
  return counts;
}

/**
 * Persistent, cumulative per-locale translation-coverage counters with
 * snapshot and threshold evaluation.
 */
export class TranslationCoverageCollector {
  private readonly storagePath: string;
  private readonly locales: Map<string, { catalog: MutableKindCounts; dynamic: MutableKindCounts }>;

  public constructor(options: CoverageCollectorOptions = {}) {
    this.storagePath =
      options.storagePath ?? path.join(os.homedir(), '.zavorth', 'coverage', 'i18n-coverage.json');
    this.locales = new Map();
    this.loadFromDisk();
  }

  /** Record one translation event. Counters persist immediately. */
  public record(locale: string, kind: TranslationOutcomeKind, bucket: CoverageBucket = 'catalog'): void {
    const key = locale.trim().toLowerCase();
    const record = this.ensureLocale(key);
    record[bucket][kind] += 1;
    this.persist();
  }

  /** Derived snapshot for every locale that ever recorded an event. */
  public getSnapshot(): Record<string, LocaleCoverageSnapshot> {
    const snapshot: Record<string, LocaleCoverageSnapshot> = {};
    for (const [locale, record] of this.locales) {
      const catalogEvents = OUTCOME_KINDS.reduce((sum, kind) => sum + record.catalog[kind], 0);
      const dynamicEvents = OUTCOME_KINDS.reduce((sum, kind) => sum + record.dynamic[kind], 0);
      const percent = (count: number): number =>
        catalogEvents === 0 ? 0 : Math.round((count / catalogEvents) * 1000) / 10;
      const canonical: SupportedLocale | null = resolveLocaleTag(locale);
      snapshot[locale] = {
        locale,
        declared: canonical !== null,
        curatedLocale: CURATED_LOCALE_SET.has(locale),
        catalogEvents,
        dynamicEvents,
        byKind: { ...record.catalog },
        dynamicByKind: { ...record.dynamic },
        curatedPercent: percent(record.catalog['curated-served']),
        tmPercent: percent(record.catalog['tm-served']),
        aiPercent: percent(record.catalog['ai-validated']),
        invariantPercent: percent(record.catalog['invariant-served']),
        fallbackPercent: percent(record.catalog['fallback-english']),
        curatedPlusTmPercent: percent(record.catalog['curated-served'] + record.catalog['tm-served']),
      };
    }
    return snapshot;
  }

  /** Evaluate every locale against the threshold policy. */
  public evaluate(thresholds: CoverageThresholds): readonly CoverageEvaluation[] {
    const evaluations: CoverageEvaluation[] = [];
    for (const [locale, snap] of Object.entries(this.getSnapshot())) {
      const thresholdPercent = snap.curatedLocale
        ? thresholds.curatedLocales.minCuratedPlusTmPercent
        : thresholds.registryLocales.minCuratedPlusTmPercent;
      const applies = snap.catalogEvents >= thresholds.minEventsPerLocale;
      const ok = !applies || snap.curatedPlusTmPercent >= thresholdPercent;
      const reason = !applies
        ? snap.catalogEvents === 0
          ? 'no data'
          : `below min events (${snap.catalogEvents}/${thresholds.minEventsPerLocale})`
        : ok
          ? 'enforced'
          : 'enforced — violation';
      evaluations.push({
        locale,
        curatedLocale: snap.curatedLocale,
        applies,
        eventsConsidered: snap.catalogEvents,
        curatedPlusTmPercent: snap.curatedPlusTmPercent,
        thresholdPercent,
        ok,
        reason,
      });
    }
    return evaluations;
  }

  /** Explicit maintenance: zero all counters (the accumulation is the value). */
  public reset(): void {
    this.locales.clear();
    this.persist();
  }

  private ensureLocale(locale: string): { catalog: MutableKindCounts; dynamic: MutableKindCounts } {
    let record = this.locales.get(locale);
    if (!record) {
      record = { catalog: emptyKindCounts(), dynamic: emptyKindCounts() };
      this.locales.set(locale, record);
    }
    return record;
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.storagePath)) return;
      const parsed: unknown = JSON.parse(fs.readFileSync(this.storagePath, 'utf8'));
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      const rawLocales = (parsed as Record<string, unknown>).locales;
      if (rawLocales === null || typeof rawLocales !== 'object' || Array.isArray(rawLocales)) return;
      for (const [locale, raw] of Object.entries(rawLocales as Record<string, unknown>)) {
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const buckets = raw as Record<string, unknown>;
        const record = this.ensureLocale(locale.trim().toLowerCase());
        for (const bucket of ['catalog', 'dynamic'] as const) {
          const counts = buckets[bucket];
          if (counts === null || typeof counts !== 'object' || Array.isArray(counts)) continue;
          for (const [kind, value] of Object.entries(counts as Record<string, unknown>)) {
            if ((OUTCOME_KINDS as readonly string[]).includes(kind) && typeof value === 'number' && value >= 0) {
              record[bucket][kind as TranslationOutcomeKind] = Math.floor(value);
            }
          }
        }
      }
    } catch (error: unknown) {
      // Corrupted files start empty; coverage rebuilds from new events.
      logger.debug('[CoverageMetrics] unreadable coverage file; starting empty', {
        path: this.storagePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.storagePath), { recursive: true });
      const locales: Record<string, unknown> = {};
      for (const [locale, record] of this.locales) {
        locales[locale] = { catalog: { ...record.catalog }, dynamic: { ...record.dynamic } };
      }
      fs.writeFileSync(this.storagePath, JSON.stringify({ version: 1, locales }, null, 2), 'utf8');
    } catch (error: unknown) {
      // Read-only filesystems keep coverage memory-resident only.
      logger.debug('[CoverageMetrics] persist skipped (read-only storage?)', {
        path: this.storagePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
