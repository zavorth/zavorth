import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Database } from '../../src/shared/infrastructure/storage/Database.js';
import {
  SCHEDULER_RUN_HISTORY_CAP,
  SchedulerRunRepository,
} from '../../src/shared/infrastructure/storage/SchedulerRunRepository.js';
import { config } from '../../src/shared/config/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('SchedulerRunRepository', () => {
  let tmpDirs: string[] = [];
  const originalDbPath = config.dbPath;

  beforeEach(() => {
    Database.instance = null;
    (asPartial(Database)).initPromise = null;
  });

  afterEach(() => {
    try {
      Database.instance?.close();
    } catch {
      // Ignore
    }
    Database.instance = null;
    (asPartial(Database)).initPromise = null;

    config.dbPath = originalDbPath;

    for (const dir of tmpDirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore
      }
    }
    tmpDirs = [];
  });

  const freshRepository = async (): Promise<SchedulerRunRepository> => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-scheduler-runs-'));
    tmpDirs.push(root);
    config.dbPath = path.join(root, 'zavorth.db');
    const db = await Database.getInstance();
    return new SchedulerRunRepository(db);
  };

  it('records a running dispatch and completes it with terminal evidence', async () => {
    const repository = await freshRepository();

    const runId = repository.recordRunStart({
      taskId: 'task-1',
      startedAt: '2026-10-04T09:00:00.000Z',
    });

    const running = repository.listRuns('task-1');
    expect(running).toHaveLength(1);
    expect(running[0]).toMatchObject({
      id: runId,
      taskId: 'task-1',
      status: 'running',
      deliveryStatus: 'pending',
      completedAt: null,
      sessionId: null,
    });

    repository.completeRun(runId, {
      status: 'success',
      completedAt: '2026-10-04T09:00:02.000Z',
      durationMs: 2_000,
      sessionId: 'sess-42',
      deliveryStatus: 'delivered',
      output: 'done',
      error: null,
    });

    const completed = repository.listRuns('task-1');
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({
      status: 'success',
      durationMs: 2_000,
      sessionId: 'sess-42',
      deliveryStatus: 'delivered',
      output: 'done',
    });
  });

  it('lists runs newest first and filters by task', async () => {
    const repository = await freshRepository();

    const first = repository.recordRunStart({ taskId: 'task-a', startedAt: '2026-10-04T09:00:00.000Z' });
    const second = repository.recordRunStart({ taskId: 'task-b', startedAt: '2026-10-04T09:00:01.000Z' });
    const third = repository.recordRunStart({ taskId: 'task-a', startedAt: '2026-10-04T09:00:02.000Z' });

    const all = repository.listRuns(undefined, 10);
    expect(all.map((run) => run.id)).toEqual([third, second, first]);

    const taskA = repository.listRuns('task-a', 10);
    expect(taskA.map((run) => run.id)).toEqual([third, first]);
  });

  it('prunes history to the bounded cap, dropping the oldest rows first', async () => {
    const repository = await freshRepository();
    const firstRunId = repository.recordRunStart({ taskId: 'task-old', startedAt: '2026-09-01T00:00:00.000Z' });

    for (let index = 0; index < SCHEDULER_RUN_HISTORY_CAP; index += 1) {
      repository.recordRunStart({
        taskId: 'task-loop',
        startedAt: new Date(Date.parse('2026-10-04T09:00:00.000Z') + index).toISOString(),
      });
    }

    const remaining = repository.listRuns(undefined, SCHEDULER_RUN_HISTORY_CAP + 10);
    expect(remaining).toHaveLength(SCHEDULER_RUN_HISTORY_CAP);
    expect(remaining.some((run) => run.id === firstRunId)).toBe(false);
    expect(repository.summarizeRuns().totalRuns).toBe(SCHEDULER_RUN_HISTORY_CAP);
  });

  it('lists only dead-lettered runs for requeue decisions', async () => {
    const repository = await freshRepository();

    const okRun = repository.recordRunStart({ taskId: 'task-ok', startedAt: '2026-10-05T09:00:00.000Z' });
    const deadRun = repository.recordRunStart({ taskId: 'task-bad', startedAt: '2026-10-05T09:00:01.000Z' });
    repository.completeRun(okRun, {
      status: 'success',
      completedAt: '2026-10-05T09:00:02.000Z',
      durationMs: 2_000,
      sessionId: null,
      deliveryStatus: 'delivered',
      output: 'ok',
      error: null,
    });
    repository.completeRun(deadRun, {
      status: 'timed_out',
      completedAt: '2026-10-05T09:00:03.000Z',
      durationMs: 2_000,
      sessionId: null,
      deliveryStatus: 'skipped',
      output: null,
      error: 'exceeded budget',
    });

    const dead = repository.listDeadLetterRuns(undefined, 10);
    expect(dead.map((run) => run.id)).toEqual([deadRun]);
    expect(dead[0]).toMatchObject({ status: 'timed_out', taskId: 'task-bad' });

    expect(repository.listDeadLetterRuns('task-ok', 10)).toEqual([]);
  });

  it('summarizes terminal and in-flight statuses across all tasks', async () => {
    const repository = await freshRepository();

    const running = repository.recordRunStart({ taskId: 'task-1', startedAt: '2026-10-04T09:00:00.000Z' });
    repository.recordRunStart({ taskId: 'task-2', startedAt: '2026-10-04T09:00:01.000Z' });
    const failed = repository.recordRunStart({ taskId: 'task-3', startedAt: '2026-10-04T09:00:02.000Z' });
    const timedOut = repository.recordRunStart({ taskId: 'task-4', startedAt: '2026-10-04T09:00:03.000Z' });

    repository.completeRun(running, {
      status: 'success',
      completedAt: '2026-10-04T09:00:04.000Z',
      durationMs: 4_000,
      sessionId: null,
      deliveryStatus: 'delivered',
      output: 'ok',
      error: null,
    });
    repository.completeRun(failed, {
      status: 'failed',
      completedAt: '2026-10-04T09:00:05.000Z',
      durationMs: 3_000,
      sessionId: null,
      deliveryStatus: 'skipped',
      output: null,
      error: 'boom',
    });
    repository.completeRun(timedOut, {
      status: 'timed_out',
      completedAt: '2026-10-04T09:00:06.000Z',
      durationMs: 3_000,
      sessionId: null,
      deliveryStatus: 'skipped',
      output: null,
      error: 'exceeded budget',
    });

    expect(repository.summarizeRuns()).toEqual({
      totalRuns: 4,
      successfulRuns: 1,
      failedRuns: 2,
      runningRuns: 1,
    });
  });
});
