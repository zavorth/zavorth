import crypto from 'crypto';
import { Database } from '../../../shared/infrastructure/storage/Database.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
export type ZavorthEvalHistoryTrendEntry = {
  generatedAt: string;
  posture: 'healthy' | 'attention' | 'critical' | 'unknown';
  scorecards: number;
  datasets: number;
  regressions: number;
  telemetrySignals: number;
  traceCount: number;
  failureEvents: number;
  headline: string | null;
  windowHours: number;
  manifestHash: string;
};

export type ZavorthEvalHistorySnapshot = {
  file: string;
  available: boolean;
  entries: number;
  lastCapturedAt: string | null;
  latestPosture: 'healthy' | 'attention' | 'critical' | 'unknown';
  delta: {
    scorecards: number;
    datasets: number;
    regressions: number;
    telemetrySignals: number;
    traceCount: number;
    failureEvents: number;
  };
  trend: ZavorthEvalHistoryTrendEntry[];
  baseline: {
    available: boolean;
    generatedAt: string | null;
    posture: ZavorthEvalHistoryTrendEntry['posture'];
    manifestHash: string | null;
    comparableWindows: number;
    summary: string;
  };
  retention: {
    maxEntries: number;
    trendWindow: number;
    captureIntervalMs: number;
    compacted: boolean;
  };
  recommendation: string | null;
};

type EvalSnapshotLike = {
  generatedAt?: string;
  summary?: {
    posture?: string;
    scorecards?: number;
    datasets?: number;
    regressions?: number;
    telemetrySignals?: number;
  };
  narrative?: {
    headline?: string;
  };
  telemetry?: {
    traceCount?: number;
    failureEvents?: number;
  };
  windowHours?: number;
  datasets?: Array<{
    manifest?: {
      manifestHash?: string;
    };
  }>;
};

type StoredEvalHistoryEntry = ZavorthEvalHistoryTrendEntry & {
  capturedAt: string;
};

type ZavorthEvalHistorySqliteRuntime = {
  now?: () => Date;
  maxEntries?: number;
  captureIntervalMs?: number;
};

function normalizeText(value: unknown): string {
  return String(value || '').trim();
}

function toCount(value: unknown): number {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric) ? Math.max(0, Math.round(numeric)) : 0;
}

function normalizePosture(value: unknown): StoredEvalHistoryEntry['posture'] {
  const normalized = normalizeText(value).toLowerCase();
  if (normalized === 'healthy' || normalized === 'attention' || normalized === 'critical') {
    return normalized;
  }
  return 'unknown';
}

function normalizeTimestamp(value: unknown): string {
  const normalized = normalizeText(value);
  return Number.isFinite(Date.parse(normalized)) ? normalized : '';
}

function hashEntry(value: unknown): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(sortForHash(value)))
    .digest('hex');
}

function sortForHash(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => sortForHash(entry));
  }
  if (value && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((accumulator, key) => {
        accumulator[key] = sortForHash((value as Record<string, unknown>)[key]);
        return accumulator;
      }, {});
  }
  return value;
}

export class ZavorthEvalHistorySqliteService {
  private readonly now: () => Date;
  private readonly maxEntries: number;
  private readonly captureIntervalMs: number;

  constructor(runtime: ZavorthEvalHistorySqliteRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.maxEntries = Math.max(12, Math.min(runtime.maxEntries || 120, 400));
    this.captureIntervalMs = Math.max(60_000, Math.min(runtime.captureIntervalMs || 15 * 60_000, 24 * 60 * 60_000));
  }

  private getDb() {
    return Database.getInstanceSync().getRawDb();
  }

  public capture(snapshot: EvalSnapshotLike): ZavorthEvalHistorySnapshot {
    const entries = this.readEntries();
    const candidate = this.toStoredEntry(snapshot);
    const lastEntry = entries[entries.length - 1] || null;

    if (!lastEntry) {
      entries.push(candidate);
    } else {
      const lastMs = Date.parse(lastEntry.generatedAt);
      const candidateMs = Date.parse(candidate.generatedAt);
      const shouldAppend =
        !Number.isFinite(lastMs)
        || !Number.isFinite(candidateMs)
        || candidateMs - lastMs >= this.captureIntervalMs
        || lastEntry.posture !== candidate.posture
        || lastEntry.scorecards !== candidate.scorecards
        || lastEntry.datasets !== candidate.datasets
        || lastEntry.regressions !== candidate.regressions
        || lastEntry.telemetrySignals !== candidate.telemetrySignals
        || lastEntry.traceCount !== candidate.traceCount
        || lastEntry.failureEvents !== candidate.failureEvents;

      if (shouldAppend) {
        entries.push(candidate);
      } else {
        entries[entries.length - 1] = candidate;
      }
    }

    const compacted = entries.length > this.maxEntries;
    const normalizedEntries = entries.slice(-this.maxEntries);
    this.writeEntries(normalizedEntries);
    return this.buildSnapshot(normalizedEntries, compacted);
  }

  public readHistory(limit = 12): ZavorthEvalHistorySnapshot {
    const entries = this.readEntries();
    if (limit > 0 && entries.length > limit) {
      return this.buildSnapshot(entries.slice(-limit), true);
    }
    return this.buildSnapshot(entries, false);
  }

  private buildSnapshot(
    entries: StoredEvalHistoryEntry[],
    compacted: boolean,
  ): ZavorthEvalHistorySnapshot {
    const latest = entries[entries.length - 1] || null;
    const previous = entries.length > 1 ? entries[entries.length - 2] : null;
    const baseline = this.buildBaselineSnapshot(entries, latest);

    return {
      file: 'sqlite://eval_history_entries',
      available: entries.length > 0,
      entries: entries.length,
      lastCapturedAt: latest?.capturedAt || null,
      latestPosture: latest?.posture || 'unknown',
      delta: {
        scorecards: Number(latest?.scorecards || 0) - Number(previous?.scorecards || 0),
        datasets: Number(latest?.datasets || 0) - Number(previous?.datasets || 0),
        regressions: Number(latest?.regressions || 0) - Number(previous?.regressions || 0),
        telemetrySignals: Number(latest?.telemetrySignals || 0) - Number(previous?.telemetrySignals || 0),
        traceCount: Number(latest?.traceCount || 0) - Number(previous?.traceCount || 0),
        failureEvents: Number(latest?.failureEvents || 0) - Number(previous?.failureEvents || 0),
      },
      trend: entries.slice(-12).map((entry) => ({
        generatedAt: entry.generatedAt,
        posture: entry.posture,
        scorecards: entry.scorecards,
        datasets: entry.datasets,
        regressions: entry.regressions,
        telemetrySignals: entry.telemetrySignals,
        traceCount: entry.traceCount,
        failureEvents: entry.failureEvents,
        headline: entry.headline,
        windowHours: entry.windowHours,
        manifestHash: entry.manifestHash,
      })),
      baseline,
      retention: {
        maxEntries: this.maxEntries,
        trendWindow: 12,
        captureIntervalMs: this.captureIntervalMs,
        compacted,
      },
      recommendation: this.buildRecommendation(entries, latest, previous),
    };
  }

  private buildRecommendation(
    entries: StoredEvalHistoryEntry[],
    latest: StoredEvalHistoryEntry | null,
    previous: StoredEvalHistoryEntry | null,
  ): string | null {
    if (!latest) {
      return 'There is no historical eval baseline on this host yet.';
    }
    if (latest.posture === 'critical') {
      return 'Current posture is critical; use replay and doctor before promoting new changes.';
    }
    if (Number(latest.failureEvents || 0) > 0) {
      return 'Existem traces failures recentes; cruze a trend com scorecards e approvals.';
    }
    if (!previous) {
      return 'Baseline inicial capturado. Gere mais windows para ter trend comparavel.';
    }
    if (latest.regressions > previous.regressions) {
      return 'As regressions aumentaram nesta window; revise o delta before do next rollout.';
    }
    if (latest.posture === 'healthy' && latest.regressions <= previous.regressions) {
      return 'A trend is stable ou melhorando; este host already tem baseline reutilizavel.';
    }
    return 'Eval history updated; monitor the next windows to confirm the trend.';
  }

  private buildBaselineSnapshot(
    entries: StoredEvalHistoryEntry[],
    latest: StoredEvalHistoryEntry | null,
  ): ZavorthEvalHistorySnapshot['baseline'] {
    if (!latest || entries.length === 0) {
      return {
        available: false,
        generatedAt: null,
        posture: 'unknown',
        manifestHash: null,
        comparableWindows: 0,
        summary: 'without comparable historical baseline on this host.',
      };
    }
    const baseline = entries[0];
    const comparableWindows = entries.filter((entry) => {
      return entry.windowHours === latest.windowHours && Boolean(entry.manifestHash);
    }).length;
    return {
      available: true,
      generatedAt: baseline.generatedAt,
      posture: baseline.posture,
      manifestHash: baseline.manifestHash,
      comparableWindows,
      summary:
        comparableWindows > 1
          ? `${comparableWindows} window(s) comparaveis para window=${latest.windowHours}h.`
          : 'Baseline inicial capturado; ainda missing mais uma window comparavel.',
    };
  }

  private readEntries(): StoredEvalHistoryEntry[] {
    try {
      const db = this.getDb();
      const rows = db.prepare(`
        SELECT generated_at, captured_at, posture, scorecards, datasets, regressions,
               telemetry_signals, trace_count, failure_events, headline, window_hours, manifest_hash
        FROM eval_history_entries
        ORDER BY generated_at ASC
      `).all() as Array<{
        generated_at: string;
        captured_at: string;
        posture: string;
        scorecards: number;
        datasets: number;
        regressions: number;
        telemetry_signals: number;
        trace_count: number;
        failure_events: number;
        headline: string | null;
        window_hours: number;
        manifest_hash: string;
      }>;

      return rows.map((row) => ({
        generatedAt: row.generated_at,
        capturedAt: row.captured_at,
        posture: normalizePosture(row.posture),
        scorecards: toCount(row.scorecards),
        datasets: toCount(row.datasets),
        regressions: toCount(row.regressions),
        telemetrySignals: toCount(row.telemetry_signals),
        traceCount: toCount(row.trace_count),
        failureEvents: toCount(row.failure_events),
        headline: normalizeText(row.headline) || null,
        windowHours: toCount(row.window_hours),
        manifestHash: normalizeText(row.manifest_hash),
      })).filter((entry) => Boolean(entry.generatedAt));
    } catch (error: unknown) {
      logger.warn('[Zavorth Eval History SQLite] read failed', error);
      return [];
    }
  }

  private writeEntries(entries: StoredEvalHistoryEntry[]): void {
    try {
      const db = this.getDb();
      const deleteStmt = db.prepare('DELETE FROM eval_history_entries');
      const insertStmt = db.prepare(`
        INSERT INTO eval_history_entries (
          generated_at, captured_at, posture, scorecards, datasets, regressions,
          telemetry_signals, trace_count, failure_events, headline, window_hours, manifest_hash
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const transaction = db.transaction((entriesToWrite: StoredEvalHistoryEntry[]) => {
        deleteStmt.run();
        for (const entry of entriesToWrite) {
          insertStmt.run(
            entry.generatedAt,
            entry.capturedAt,
            entry.posture,
            entry.scorecards,
            entry.datasets,
            entry.regressions,
            entry.telemetrySignals,
            entry.traceCount,
            entry.failureEvents,
            entry.headline,
            entry.windowHours,
            entry.manifestHash,
          );
        }
      });

      transaction(entries);
    } catch (error: unknown) {
      logger.warn('[Zavorth Eval History SQLite] write failed', error);
    }
  }

  private toStoredEntry(snapshot: EvalSnapshotLike): StoredEvalHistoryEntry {
    const generatedAt = normalizeTimestamp(snapshot.generatedAt) || this.now().toISOString();
    const manifestHash = normalizeText(snapshot.datasets?.[0]?.manifest?.manifestHash)
      || hashEntry({
        generatedAt,
        windowHours: snapshot.windowHours,
        summary: snapshot.summary,
        headline: snapshot.narrative?.headline,
      });
    return {
      generatedAt,
      capturedAt: this.now().toISOString(),
      posture: normalizePosture(snapshot.summary?.posture),
      scorecards: toCount(snapshot.summary?.scorecards),
      datasets: toCount(snapshot.summary?.datasets),
      regressions: toCount(snapshot.summary?.regressions),
      telemetrySignals: toCount(snapshot.summary?.telemetrySignals),
      traceCount: toCount(snapshot.telemetry?.traceCount),
      failureEvents: toCount(snapshot.telemetry?.failureEvents),
      headline: normalizeText(snapshot.narrative?.headline) || null,
      windowHours: toCount(snapshot.windowHours),
      manifestHash,
    };
  }
}