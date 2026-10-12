import { z } from 'zod';
import { parseCronExpression } from './scheduling/CronScheduleEngine.js';
import type { ScheduledTask } from '../../../../shared/infrastructure/storage/SchedulerRepository.js';
import type { SchedulerRunRecorder } from './SchedulerService.js';

/**
 * Engine port the importer writes through. Both the sync structured-path
 * scheduler and async (LLM-resolved) schedulers satisfy this shape.
 */
export type ScheduledTaskImportEngine = {
  scheduleTask(
    command: string,
    schedule: string,
    userId: string,
    options?: {
      intentText?: string | null;
      delivery?: string | null;
      deliveryTarget?: string | null;
      riskLevel?: string | null;
      scopeTags?: readonly string[] | null;
    },
  ): ScheduledTask | Promise<ScheduledTask>;
  pauseTask(id: string, reason?: string | null): ScheduledTask | null;
};

/**
 * Legacy cron job record as written by the retired cron surfaces
 * (per-profile jobs.json and the pre-profile cron-jobs.json). The importer
 * validates the boundary shape — unknown fields pass through untouched and
 * are simply not carried into the engine.
 */
export const legacyCronJobSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().nullish(),
    prompt: z.string().nullish(),
    script: z.string().nullish(),
    enabled: z.boolean().nullish(),
    schedule: z
      .union([
        z.string(),
        z.object({
          kind: z.string().nullish(),
          expr: z.string().nullish(),
          display: z.string().nullish(),
        }),
      ])
      .nullish(),
    deliver: z.string().nullish(),
    risk_level: z.string().nullish(),
    scope_tags: z.array(z.string()).nullish(),
    requires_approval: z.boolean().nullish(),
    frozen: z.boolean().nullish(),
  })
  .passthrough();

export type LegacyCronJobRecord = z.infer<typeof legacyCronJobSchema>;

/**
 * Legacy execution history record as written by the retired JSON job store
 * (runs.json). Terminal statuses import verbatim; a run still marked
 * running is an orphan of an interrupted process and imports as cancelled
 * with an explanatory error, never as a live run.
 */
export const legacyRunRecordSchema = z.object({
  id: z.string().min(1).nullish(),
  jobId: z.string().min(1).nullish(),
  startedAt: z.string().min(1),
  completedAt: z.string().nullish(),
  durationMs: z.number().nullish(),
  status: z.enum(['running', 'success', 'failed', 'cancelled', 'timed_out']).nullish(),
  output: z.string().nullish(),
  error: z.string().nullish(),
  deliveryStatus: z.enum(['pending', 'delivered', 'failed', 'skipped']).nullish(),
  retryAttempt: z.number().nullish(),
});

export type LegacyRunRecord = z.infer<typeof legacyRunRecordSchema>;

export type ScheduledTaskImportOutcome =
  | { legacyId: string; status: 'imported'; taskId: string }
  | { legacyId: string; status: 'skipped-already-imported' }
  | { legacyId: string; status: 'failed'; reason: string };

export type ScheduledTaskImportResult = {
  sourceLabel: string;
  outcomes: ScheduledTaskImportOutcome[];
  runsImported: number;
  runsSkipped: number;
  /** Legacy stores are never written or removed by the importer. */
  legacyFilesPreserved: true;
};

const HUMAN_INTERVAL_PATTERN = /^(\d+(?:\.\d+)?)\s*(h|m|s)$/i;

function parseHumanIntervalMs(expr: string): number | null {
  const match = HUMAN_INTERVAL_PATTERN.exec(expr.trim().toLowerCase());
  if (!match) {
    return null;
  }
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  const unitMs = match[2] === 'h' ? 3_600_000 : match[2] === 'm' ? 60_000 : 1_000;
  return Math.round(value * unitMs);
}

function canonicalCron(expr: string): string {
  return JSON.stringify({ kind: 'cron', cron: expr });
}

/**
 * Recognizes the canonical schedule contract as stored by the engine and the
 * retired autonomy plane. Anything else (malformed JSON, unsupported kinds)
 * yields null so the caller falls through to the other legacy encodings.
 */
function parseCanonicalScheduleJson(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const kind = String((parsed as Record<string, unknown>).kind || '').trim();
    if (!['interval', 'calendar_day', 'calendar_week', 'one_shot', 'cron'].includes(kind)) {
      return null;
    }
    return JSON.stringify(parsed);
  } catch {
    return null;
  }
}

function canonicalInterval(intervalMs: number): string {
  return JSON.stringify({ kind: 'interval', intervalMs });
}

type CanonicalScheduleResolution =
  | { schedule: string }
  | { unsupported: string };

function toCanonicalSchedule(schedule: LegacyCronJobRecord['schedule']): CanonicalScheduleResolution {
  if (typeof schedule === 'string') {
    const trimmed = schedule.trim();
    if (!trimmed) {
      return { unsupported: 'empty schedule' };
    }
    // Canonical schedule JSON is the engine's own storage format; accept it
    // as-is instead of making every legacy store re-encode it.
    const canonical = parseCanonicalScheduleJson(trimmed);
    if (canonical) {
      return { schedule: canonical };
    }
    if (parseCronExpression(trimmed)) {
      return { schedule: canonicalCron(trimmed) };
    }
    if (/^\d+$/.test(trimmed)) {
      const intervalMs = Number(trimmed);
      return intervalMs > 0
        ? { schedule: canonicalInterval(intervalMs) }
        : { unsupported: `non-positive interval ${trimmed}` };
    }
    if (Number.isFinite(Date.parse(trimmed))) {
      return { unsupported: `one-shot schedule "${trimmed}" is not a recurring schedule` };
    }
    return { unsupported: `unrecognized schedule "${trimmed}"` };
  }

  const kind = String(schedule?.kind || '').trim().toLowerCase();
  const expr = String(schedule?.expr || '').trim();

  if (kind === 'cron' || (!kind && expr && parseCronExpression(expr))) {
    if (parseCronExpression(expr)) {
      return { schedule: canonicalCron(expr) };
    }
    return { unsupported: `invalid cron expression "${expr}"` };
  }

  if (kind === 'every' || kind === 'interval' || (!kind && HUMAN_INTERVAL_PATTERN.test(expr))) {
    const intervalMs = /^\d+$/.test(expr)
      ? Number(expr)
      : parseHumanIntervalMs(expr);
    if (intervalMs && intervalMs > 0) {
      return { schedule: canonicalInterval(intervalMs) };
    }
    return { unsupported: `invalid interval "${expr}"` };
  }

  if (kind === 'at' || kind === 'once') {
    return { unsupported: `one-shot schedule "${expr || kind}" is not a recurring schedule` };
  }

  if (!expr) {
    return { unsupported: 'missing schedule expression' };
  }

  return { unsupported: `unrecognized schedule kind "${kind}" with expr "${expr}"` };
}

function legacyJobPrompt(job: LegacyCronJobRecord): string | null {
  const prompt = String(job.prompt || '').trim();
  if (prompt) {
    return prompt;
  }
  const script = String(job.script || '').trim();
  return script || null;
}

/**
 * One-shot importer that carries legacy scheduled work into the unified
 * scheduler engine. It never writes to, renames, or removes a legacy store:
 * the owner verifies the import from the engine surfaces and decides what
 * happens to the original files.
 */
export class ScheduledTaskImportService {
  constructor(private readonly deps: {
    engine: ScheduledTaskImportEngine;
    runRecorder?: SchedulerRunRecorder | null;
  }) {}

  /**
   * Imports records in the legacy cron-jobs shape (both the per-profile
   * jobs.json and the pre-profile cron-jobs.json). Disabled legacy jobs
   * import as paused tasks so the engine state matches the legacy intent.
   */
  public async importLegacyCronJobs(input: {
    jobs: unknown;
    sourceLabel: string;
    skipLegacyIds?: ReadonlySet<string>;
  }): Promise<ScheduledTaskImportResult> {
    const parsed = z.array(legacyCronJobSchema).safeParse(input.jobs);
    if (!parsed.success) {
      return {
        sourceLabel: input.sourceLabel,
        outcomes: [
          {
            legacyId: '<file>',
            status: 'failed',
            reason: `legacy store does not match the cron-jobs record shape: ${parsed.error.issues[0]?.message || 'unknown'}`,
          },
        ],
        runsImported: 0,
        runsSkipped: 0,
        legacyFilesPreserved: true,
      };
    }

    const outcomes: ScheduledTaskImportOutcome[] = [];

    for (const job of parsed.data) {
      const legacyId = String(job.id).trim();
      if (input.skipLegacyIds?.has(legacyId)) {
        outcomes.push({ legacyId, status: 'skipped-already-imported' });
        continue;
      }

      const command = legacyJobPrompt(job);
      if (!command) {
        outcomes.push({
          legacyId,
          status: 'failed',
          reason: 'job has neither prompt nor script to execute',
        });
        continue;
      }

      const resolved = toCanonicalSchedule(job.schedule);
      if ('unsupported' in resolved) {
        outcomes.push({ legacyId, status: 'failed', reason: resolved.unsupported });
        continue;
      }

      try {
        const task = await this.deps.engine.scheduleTask(command, resolved.schedule, 'import:cron-legacy', {
          intentText: String(job.name || '').trim() || command,
          delivery: job.deliver ? String(job.deliver).trim().toLowerCase() : 'app',
          riskLevel: job.risk_level ?? null,
          scopeTags: job.scope_tags ?? null,
        });
        const importHold = job.requires_approval === true
          ? 'imported pending approval: enable after review'
          : job.frozen === true
            ? 'imported frozen: enable after review'
            : job.enabled === false
              ? 'imported as disabled from the legacy cron store'
              : null;
        if (importHold) {
          this.deps.engine.pauseTask(task.id, importHold);
        }
        outcomes.push({ legacyId, status: 'imported', taskId: task.id });
      } catch (error: unknown) {
        outcomes.push({
          legacyId,
          status: 'failed',
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return {
      sourceLabel: input.sourceLabel,
      outcomes,
      runsImported: 0,
      runsSkipped: 0,
      legacyFilesPreserved: true,
    };
  }

  /**
   * Imports records from the retired JSON scheduler store (jobs.json plus
   * runs.json). Jobs import through the same single path as legacy cron
   * records; imported jobs keep their history linked by mapping each legacy
   * job id to the new engine task id before the runs are carried over.
   */
  public async importSchedulerStore(input: {
    jobs: unknown;
    runs?: unknown;
    sourceLabel: string;
    skipLegacyIds?: ReadonlySet<string>;
  }): Promise<ScheduledTaskImportResult> {
    const jobsResult = await this.importLegacyCronJobs({
      jobs: toLegacyCronShapes(input.jobs),
      sourceLabel: input.sourceLabel,
      skipLegacyIds: input.skipLegacyIds,
    });

    const taskIdByLegacyId = new Map<string, string>();
    for (const outcome of jobsResult.outcomes) {
      if (outcome.status === 'imported') {
        taskIdByLegacyId.set(outcome.legacyId, outcome.taskId);
      }
    }

    const runsResult = this.importRunHistory({
      runs: input.runs,
      sourceLabel: input.sourceLabel,
      taskIdByLegacyId,
    });

    return {
      sourceLabel: input.sourceLabel,
      outcomes: jobsResult.outcomes,
      runsImported: runsResult.imported,
      runsSkipped: runsResult.skipped,
      legacyFilesPreserved: true,
    };
  }

  /**
   * Imports single-record routine files (one JSON object per file) as written
   * by the retired autonomy plane, through the same single path as every
   * other legacy store.
   */
  public async importRoutineRecords(input: {
    records: unknown[];
    sourceLabel: string;
    skipLegacyIds?: ReadonlySet<string>;
  }): Promise<ScheduledTaskImportResult> {
    return this.importLegacyCronJobs({
      jobs: input.records.map(normalizeLegacyRecord),
      sourceLabel: input.sourceLabel,
      skipLegacyIds: input.skipLegacyIds,
    });
  }

  private importRunHistory(input: {
    runs: unknown;
    sourceLabel: string;
    taskIdByLegacyId: Map<string, string>;
  }): { imported: number; skipped: number } {
    if (!input.runs || !this.deps.runRecorder) {
      return { imported: 0, skipped: Array.isArray(input.runs) ? input.runs.length : 0 };
    }

    const parsed = z.array(legacyRunRecordSchema).safeParse(input.runs);
    if (!parsed.success) {
      return { imported: 0, skipped: Array.isArray(input.runs) ? input.runs.length : 0 };
    }

    let imported = 0;
    let skipped = 0;

    for (const run of parsed.data) {
      const legacyJobId = String(run.jobId || '').trim();
      const taskId = (legacyJobId && input.taskIdByLegacyId.get(legacyJobId)) || legacyJobId || null;
      if (!taskId) {
        skipped += 1;
        continue;
      }

      const wasInFlight = !run.status || run.status === 'running';
      const runId = this.deps.runRecorder.recordRunStart({
        taskId,
        startedAt: run.startedAt,
        retryAttempt: run.retryAttempt ?? 0,
      });
      this.deps.runRecorder.completeRun(runId, {
        status: wasInFlight
          ? 'cancelled'
          : (run.status as 'success' | 'failed' | 'cancelled' | 'timed_out'),
        completedAt: run.completedAt || run.startedAt,
        durationMs: run.durationMs ?? null,
        sessionId: null,
        deliveryStatus: run.deliveryStatus || 'skipped',
        output: run.output ?? null,
        error: wasInFlight
          ? 'legacy run was still in flight when the store was imported'
          : (run.error ?? null),
      });
      imported += 1;
    }

    return { imported, skipped };
  }
}

/**
 * Normalizes one legacy store record into the cron-jobs record shape. Handles
 * the retired JSON scheduler store jobs (schedule object with a delivery
 * array) and the autonomy plane routine files (camelCase fields,
 * taskDescription prompts) alike.
 */
function normalizeLegacyRecord(entry: unknown): unknown {
  const record = (entry || {}) as Record<string, unknown>;
  if (!entry || typeof entry !== 'object') {
    return entry;
  }
  const deliveryFromList = Array.isArray(record.delivery) && record.delivery.length > 0
    ? String(((record.delivery[0] as Record<string, unknown>) || {}).channel || '').trim().toLowerCase()
    : '';
  const schedule = record.schedule && typeof record.schedule === 'object'
    ? record.schedule
    : undefined;
  const scopeTags = Array.isArray(record.scopeTags)
    ? record.scopeTags.map(tag => String(tag))
    : Array.isArray(record.scope_tags)
      ? record.scope_tags.map(tag => String(tag))
      : undefined;
  const riskLevel = record.riskLevel ?? record.risk_level ?? undefined;

  return {
    ...record,
    prompt: record.prompt ?? record.taskDescription ?? null,
    schedule: typeof record.schedule === 'string' || (record.schedule && typeof record.schedule === 'object')
      ? record.schedule
      : { kind: '', expr: '' },
    deliver: deliveryFromList
      || (typeof record.channel === 'string' ? record.channel.trim().toLowerCase() : '')
      || undefined,
    risk_level: typeof riskLevel === 'string' ? riskLevel.toLowerCase() : undefined,
    scope_tags: scopeTags,
    requires_approval: record.requiresApproval === true ? true : undefined,
    frozen: record.frozen === true ? true : undefined,
  };
}

function toLegacyCronShapes(jobs: unknown): unknown {
  return Array.isArray(jobs) ? jobs.map(normalizeLegacyRecord) : normalizeLegacyRecord(jobs);
}
