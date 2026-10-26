import {
  ScheduledTaskImportService,
} from '../../../../../src/domain/execution/application/services/ScheduledTaskImportService.js';
import type { ScheduledTask } from '../../../../../src/shared/infrastructure/storage/SchedulerRepository.js';

function buildEngine() {
  const created: ScheduledTask[] = [];
  const paused: Array<{ id: string; reason: string | null }> = [];
  const engine = {
    scheduleTask: jest.fn().mockImplementation(
      (command: string, schedule: string, userId: string, options: Record<string, unknown>) => {
        if (command === 'legacy-invalid-command') {
          throw new Error('legacy engine rejection');
        }
        const task = {
          id: `engine-task-${created.length + 1}`,
          command,
          schedule,
          created_at: new Date().toISOString(),
          last_run: null,
          next_run: new Date().toISOString(),
          created_by: userId,
          status: 'active',
          intent_text: String(options.intentText || ''),
          delivery: String(options.delivery || 'app'),
        } as ScheduledTask;
        created.push(task);
        return task;
      },
    ),
    pauseTask: jest.fn().mockImplementation((id: string, reason?: string | null) => {
      paused.push({ id, reason: reason ?? null });
      return { id } as ScheduledTask;
    }),
  };
  return { engine, created, paused };
}

function buildRecorder() {
  const starts: Array<Record<string, unknown>> = [];
  const completions: Array<Record<string, unknown>> = [];
  return {
    recorder: {
      recordRunStart: jest.fn().mockImplementation((input: Record<string, unknown>) => {
        starts.push(input);
        return `imported-run-${starts.length}`;
      }),
      completeRun: jest.fn().mockImplementation((runId: string, completion: Record<string, unknown>) => {
        completions.push({ runId, ...completion });
      }),
    },
    starts,
    completions,
  };
}

/**
 * Fixture: per-profile legacy jobs.json record (retired desktop-facing cron
 * surface, snake_case shape mirrored from apps/zavorth-desktop types).
 */
const legacyProfileJobsFixture = [
  {
    id: 'job-morning-digest',
    name: 'Morning digest',
    prompt: 'Summarize overnight notifications',
    schedule: { kind: 'cron', expr: '0 8 * * *', display: 'daily at 08:00' },
    enabled: true,
    deliver: 'telegram',
    state: 'active',
    last_run_at: '2026-08-30T08:00:00.000Z',
    next_run_at: '2026-08-31T08:00:00.000Z',
    model: null,
    provider: null,
    no_agent: false,
  },
  {
    id: 'job-every-two-hours',
    name: 'Refresher',
    prompt: 'Refresh the workspace index',
    schedule: { kind: 'every', expr: '2h' },
    enabled: false,
  },
  {
    id: 'job-interval-string',
    name: 'Milliseconds interval',
    script: 'node scripts/reports.js',
    schedule: '1800000',
    enabled: true,
  },
  {
    id: 'job-one-shot',
    name: 'One shot',
    prompt: 'Run once next monday',
    schedule: { kind: 'at', expr: '2026-10-05T09:00:00.000Z' },
    enabled: true,
  },
];

describe('ScheduledTaskImportService legacy cron jobs', () => {
  it('imports every recurring shape and preserves disabled intent as paused', async () => {
    const { engine, created, paused } = buildEngine();
    const service = new ScheduledTaskImportService({ engine });

    const result = await service.importLegacyCronJobs({
      jobs: legacyProfileJobsFixture,
      sourceLabel: 'profile:default/cron/jobs.json',
    });

    expect(result.legacyFilesPreserved).toBe(true);
    expect(result.outcomes).toEqual([
      {
        legacyId: 'job-morning-digest',
        status: 'imported',
        taskId: 'engine-task-1',
      },
      {
        legacyId: 'job-every-two-hours',
        status: 'imported',
        taskId: 'engine-task-2',
      },
      {
        legacyId: 'job-interval-string',
        status: 'imported',
        taskId: 'engine-task-3',
      },
      {
        legacyId: 'job-one-shot',
        status: 'failed',
        reason: 'one-shot schedule "2026-10-05T09:00:00.000Z" is not a recurring schedule',
      },
    ]);

    expect(created[0]).toMatchObject({
      command: 'Summarize overnight notifications',
      schedule: JSON.stringify({ kind: 'cron', cron: '0 8 * * *' }),
      intent_text: 'Morning digest',
      delivery: 'telegram',
    });
    expect(created[1]).toMatchObject({
      command: 'Refresh the workspace index',
      schedule: JSON.stringify({ kind: 'interval', intervalMs: 7_200_000 }),
    });
    expect(created[2]).toMatchObject({
      command: 'node scripts/reports.js',
      schedule: JSON.stringify({ kind: 'interval', intervalMs: 1_800_000 }),
    });
    expect(paused).toEqual([
      { id: 'engine-task-2', reason: 'imported as disabled from the legacy cron store' },
    ]);
  });

  it('skips legacy ids the caller already imported and reports honestly', async () => {
    const { engine } = buildEngine();
    const service = new ScheduledTaskImportService({ engine });

    const result = await service.importLegacyCronJobs({
      jobs: legacyProfileJobsFixture,
      sourceLabel: 'profile:default/cron/jobs.json',
      skipLegacyIds: new Set(['job-morning-digest']),
    });

    expect(result.outcomes[0]).toEqual({
      legacyId: 'job-morning-digest',
      status: 'skipped-already-imported',
    });
    // The one-shot record fails schedule normalization before reaching the
    // engine, so only the two recurring jobs are scheduled.
    expect(engine.scheduleTask).toHaveBeenCalledTimes(2);
  });

  it('reports a shape mismatch at the file boundary instead of guessing', async () => {
    const { engine } = buildEngine();
    const service = new ScheduledTaskImportService({ engine });

    const result = await service.importLegacyCronJobs({
      jobs: [{ prompt: 'no id on this record' }],
      sourceLabel: 'corrupt-jobs.json',
    });

    expect(result.outcomes).toHaveLength(1);
    expect(result.outcomes[0].status).toBe('failed');
    if (result.outcomes[0].status === 'failed') {
      expect(result.outcomes[0].reason).toContain('cron-jobs record shape');
    }
    expect(engine.scheduleTask).not.toHaveBeenCalled();
  });
});

/**
 * Fixture: retired JSON scheduler store shapes (PersistentJobStore jobs.json
 * plus runs.json), sampled from a real store captured on disk.
 */
const schedulerStoreFixture = {
  jobs: [
    {
      id: 'job_1786933170611_6i71',
      name: 'Automated Test Runner (Updated)',
      description: 'Runs the test suite and reports failures',
      prompt: 'Execute npm test and report failures',
      schedule: { kind: 'every', expr: '30m', timezone: 'UTC' },
      sessionTarget: 'isolated',
      delivery: [{ channel: 'desktop' }],
      enabled: true,
      createdAt: '2026-08-17T02:00:00.000Z',
      updatedAt: '2026-08-17T02:00:00.000Z',
      lastRunAt: '2026-08-17T02:19:30.648Z',
      nextRunAt: '2026-08-17T02:49:30.648Z',
    },
  ],
  runs: [
    {
      id: 'run_job_1786933170611_6i71_1786933170648',
      jobId: 'job_1786933170611_6i71',
      jobName: 'Automated Test Runner (Updated)',
      startedAt: '2026-08-17T02:19:30.648Z',
      completedAt: '2026-08-17T02:19:30.687Z',
      durationMs: 39,
      status: 'success',
      output: 'Executed prompt: Execute npm test and report failures',
      deliveryStatus: 'delivered',
    },
    {
      jobId: 'job_1786933170611_6i71',
      startedAt: '2026-08-17T02:22:32.456Z',
      status: 'running',
    },
    {
      jobId: 'job_missing_from_store',
      startedAt: '2026-08-17T03:00:00.000Z',
      status: 'failed',
      error: 'boom',
    },
  ],
};

describe('ScheduledTaskImportService scheduler store', () => {
  it('imports jobs and carries run history over, re-linking to the new task ids', async () => {
    const { engine } = buildEngine();
    const { recorder, starts, completions } = buildRecorder();
    const service = new ScheduledTaskImportService({ engine, runRecorder: recorder });

    const result = await service.importSchedulerStore({
      jobs: schedulerStoreFixture.jobs,
      runs: schedulerStoreFixture.runs,
      sourceLabel: '.zavorth/scheduler',
    });

    expect(result.outcomes).toEqual([
      {
        legacyId: 'job_1786933170611_6i71',
        status: 'imported',
        taskId: 'engine-task-1',
      },
    ]);
    expect(result.runsImported).toBe(3);
    expect(result.runsSkipped).toBe(0);

    expect(starts[0]).toMatchObject({ taskId: 'engine-task-1' });
    expect(completions[0]).toMatchObject({
      runId: 'imported-run-1',
      status: 'success',
      durationMs: 39,
      output: 'Executed prompt: Execute npm test and report failures',
      deliveryStatus: 'delivered',
    });

    // An orphaned in-flight legacy run imports as cancelled with the reason
    // on the record â€” never as a live run, never silently dropped.
    expect(completions[1]).toMatchObject({
      status: 'cancelled',
      error: 'legacy run was still in flight when the store was imported',
    });

    // Runs for jobs that failed to import keep their legacy job id so no
    // history is lost while the owner verifies the migration.
    expect(starts[2]).toMatchObject({ taskId: 'job_missing_from_store' });
    expect(completions[2]).toMatchObject({ status: 'failed', error: 'boom' });
  });

  it('keeps working without a run recorder by reporting skipped runs honestly', async () => {
    const { engine } = buildEngine();
    const service = new ScheduledTaskImportService({ engine });

    const result = await service.importSchedulerStore({
      jobs: schedulerStoreFixture.jobs,
      runs: schedulerStoreFixture.runs,
      sourceLabel: '.zavorth/scheduler',
    });

    expect(result.outcomes[0].status).toBe('imported');
    expect(result.runsImported).toBe(0);
    expect(result.runsSkipped).toBe(3);
  });
});

describe('ScheduledTaskImportService schedule normalization', () => {
  it('rejects engine failures per item without aborting the rest of the file', async () => {
    const { engine, created } = buildEngine();
    const service = new ScheduledTaskImportService({ engine });

    const result = await service.importLegacyCronJobs({
      jobs: [
        { id: 'a', prompt: 'legacy-invalid-command', schedule: '0 9 * * *' },
        { id: 'b', prompt: 'good command', schedule: '0 9 * * *' },
      ],
      sourceLabel: 'mixed.json',
    });

    expect(result.outcomes[0]).toMatchObject({ legacyId: 'a', status: 'failed' });
    expect(result.outcomes[1]).toMatchObject({ legacyId: 'b', status: 'imported' });
    expect(created).toHaveLength(1);
  });

  it('treats a job without executable content as a failure with a clear reason', async () => {
    const { engine } = buildEngine();
    const service = new ScheduledTaskImportService({ engine });

    const result = await service.importLegacyCronJobs({
      jobs: [{ id: 'empty', name: 'No prompt', schedule: '0 9 * * *', enabled: true }],
      sourceLabel: 'empty.json',
    });

    expect(result.outcomes[0]).toMatchObject({
      status: 'failed',
      reason: 'job has neither prompt nor script to execute',
    });
  });
});
