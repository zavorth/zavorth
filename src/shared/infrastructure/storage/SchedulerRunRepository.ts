import { randomUUID } from 'crypto';
import type {
  ZavorthScheduledTaskDeliveryStatus,
  ZavorthScheduledTaskRunRecord,
  ZavorthScheduledTaskRunStatus,
  ZavorthScheduledTaskRunSummary,
} from '../../../contracts/scheduler/ZavorthScheduledTaskContract.js';
import { Database } from './Database.js';

export type ScheduledTaskRunStart = {
  taskId: string;
  startedAt: string;
  retryAttempt?: number;
};

export type ScheduledTaskRunCompletion = {
  status: Extract<ZavorthScheduledTaskRunStatus, 'success' | 'failed' | 'cancelled' | 'timed_out'>;
  completedAt: string;
  durationMs: number | null;
  sessionId: string | null;
  deliveryStatus: ZavorthScheduledTaskDeliveryStatus;
  output: string | null;
  error: string | null;
};

const RUN_STATUSES: ReadonlySet<string> = new Set([
  'running',
  'success',
  'failed',
  'cancelled',
  'timed_out',
]);

const DELIVERY_STATUSES: ReadonlySet<string> = new Set([
  'pending',
  'delivered',
  'failed',
  'skipped',
]);

/**
 * Bounded execution history for the unified scheduler: one row per dispatch
 * (tick or manual trigger), newest first for readers, and a hard cap so the
 * table can never grow unbounded on a hot schedule.
 */
export const SCHEDULER_RUN_HISTORY_CAP = 500;

interface RunRow {
  id: string;
  task_id: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
  session_id: string | null;
  delivery_status: string;
  retry_attempt: number;
  output: string | null;
  error: string | null;
}

function toRunRecord(row: RunRow): ZavorthScheduledTaskRunRecord {
  const status = RUN_STATUSES.has(row.status) ? (row.status as ZavorthScheduledTaskRunStatus) : 'failed';
  const deliveryStatus = DELIVERY_STATUSES.has(row.delivery_status)
    ? (row.delivery_status as ZavorthScheduledTaskDeliveryStatus)
    : 'pending';

  return {
    id: row.id,
    taskId: row.task_id,
    status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    durationMs: row.duration_ms,
    sessionId: row.session_id,
    deliveryStatus,
    retryAttempt: Number(row.retry_attempt || 0),
    output: row.output,
    error: row.error,
  };
}

export class SchedulerRunRepository {
  constructor(private db: Database) {}

  public recordRunStart(start: ScheduledTaskRunStart): string {
    const id = `run_${randomUUID()}`;
    const rawDb = this.db.getRawDb();
    rawDb
      .prepare(
        `INSERT INTO scheduled_task_runs (
          id, task_id, status, started_at, delivery_status, retry_attempt
        ) VALUES (?, ?, 'running', ?, 'pending', ?)`,
      )
      .run(id, start.taskId, start.startedAt, Number(start.retryAttempt || 0));
    this.pruneToCap();
    return id;
  }

  public completeRun(runId: string, completion: ScheduledTaskRunCompletion): void {
    this.db.getRawDb()
      .prepare(
        `UPDATE scheduled_task_runs
         SET status = ?, completed_at = ?, duration_ms = ?, session_id = ?,
             delivery_status = ?, output = ?, error = ?
         WHERE id = ?`,
      )
      .run(
        completion.status,
        completion.completedAt,
        completion.durationMs,
        completion.sessionId,
        completion.deliveryStatus,
        completion.output,
        completion.error,
        runId,
      );
  }

  public getRunById(runId: string): ZavorthScheduledTaskRunRecord | null {
    const row = this.db.getRawDb()
      .prepare(`SELECT * FROM scheduled_task_runs WHERE id = ?`)
      .get(runId) as RunRow | undefined;
    return row ? toRunRecord(row) : null;
  }

  public listRuns(taskId?: string, limit = 100): ZavorthScheduledTaskRunRecord[] {
    const boundedLimit = Math.max(1, Math.min(Number(limit) || 100, SCHEDULER_RUN_HISTORY_CAP));
    const rows = taskId
      ? this.db.getRawDb()
        .prepare(
          `SELECT * FROM scheduled_task_runs
           WHERE task_id = ? ORDER BY started_at DESC, rowid DESC LIMIT ?`,
        )
        .all(taskId, boundedLimit) as RunRow[]
      : this.db.getRawDb()
        .prepare(
          `SELECT * FROM scheduled_task_runs ORDER BY started_at DESC, rowid DESC LIMIT ?`,
        )
        .all(boundedLimit) as RunRow[];

    return rows.map(toRunRecord);
  }

  /**
   * Dead-letter view: terminal failed and timed-out runs, newest first. These
   * are the requeue candidates — nothing is discarded, the task stays paused
   * or schedulable and the owner re-triggers through the hub or a new run.
   */
  public listDeadLetterRuns(taskId?: string, limit = 100): ZavorthScheduledTaskRunRecord[] {
    const boundedLimit = Math.max(1, Math.min(Number(limit) || 100, SCHEDULER_RUN_HISTORY_CAP));
    const rows = taskId
      ? this.db.getRawDb()
        .prepare(
          `SELECT * FROM scheduled_task_runs
           WHERE task_id = ? AND status IN ('failed', 'timed_out')
           ORDER BY started_at DESC, rowid DESC LIMIT ?`,
        )
        .all(taskId, boundedLimit) as RunRow[]
      : this.db.getRawDb()
        .prepare(
          `SELECT * FROM scheduled_task_runs
           WHERE status IN ('failed', 'timed_out')
           ORDER BY started_at DESC, rowid DESC LIMIT ?`,
        )
        .all(boundedLimit) as RunRow[];

    return rows.map(toRunRecord);
  }

  public summarizeRuns(): ZavorthScheduledTaskRunSummary {
    const rows = this.db.getRawDb()
      .prepare(
        `SELECT status, COUNT(*) AS total FROM scheduled_task_runs GROUP BY status`,
      )
      .all() as Array<{ status: string; total: number }>;

    let successfulRuns = 0;
    let failedRuns = 0;
    let runningRuns = 0;
    let totalRuns = 0;

    for (const row of rows) {
      const total = Number(row.total || 0);
      totalRuns += total;
      if (row.status === 'success') successfulRuns += total;
      if (row.status === 'failed' || row.status === 'timed_out') failedRuns += total;
      if (row.status === 'running') runningRuns += total;
    }

    return { totalRuns, successfulRuns, failedRuns, runningRuns };
  }

  private pruneToCap(): void {
    this.db.getRawDb()
      .prepare(
        `DELETE FROM scheduled_task_runs WHERE id NOT IN (
          SELECT id FROM scheduled_task_runs
          ORDER BY started_at DESC, rowid DESC LIMIT ?
        )`,
      )
      .run(SCHEDULER_RUN_HISTORY_CAP);
  }
}
