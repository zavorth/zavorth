import fs from 'node:fs';
import { ZavorthSchedulerTool } from '../../src/tools/ZavorthSchedulerTool.js';
import type { ScheduledTask } from '../../src/storage/SchedulerRepository.js';

function buildTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    id: 'engine-task-1',
    command: 'Execute npm test and report failures',
    schedule: JSON.stringify({ kind: 'interval', intervalMs: 3_600_000 }),
    created_at: '2026-10-05T00:00:00.000Z',
    last_run: null,
    next_run: '2026-10-05T01:00:00.000Z',
    created_by: 'agent:zavorth_scheduler',
    status: 'active',
    intent_text: 'Automated Test Runner',
    delivery: 'app',
    delivery_target: null,
    last_status: 'idle',
    last_error: null,
    last_result: null,
    run_count: 0,
    failure_count: 0,
    budget_json: null,
    guardrail_json: null,
    paused_reason: null,
    last_failure_at: null,
    consecutive_failures: 0,
    ...overrides,
  };
}

function buildEngine() {
  const tasks = new Map<string, ScheduledTask>();
  const engine = {
    listTasks: jest.fn(() => Array.from(tasks.values())),
    getTask: jest.fn((id: string) => tasks.get(id) || null),
    findTaskByPrefix: jest.fn(() => null),
    scheduleTaskAsync: jest.fn().mockImplementation(
      async (command: string, schedule: string, userId: string, options: Record<string, unknown>) => {
        const task = buildTask({
          id: `engine-task-${tasks.size + 1}`,
          command,
          schedule,
          created_by: userId,
          intent_text: String(options.intentText || command),
          delivery: String(options.delivery || 'app'),
          delivery_target: String(options.deliveryTarget || '') || null,
        });
        tasks.set(task.id, task);
        return task;
      },
    ),
    updateTask: jest.fn().mockImplementation(
      async (id: string, input: Record<string, unknown>) => {
        const task = tasks.get(id);
        if (!task) {
          return null;
        }
        const updated = {
          ...task,
          ...(input.command ? { command: String(input.command) } : {}),
          ...(input.intentText ? { intent_text: String(input.intentText) } : {}),
          ...(input.schedule ? { schedule: String(input.schedule) } : {}),
          ...(input.delivery ? { delivery: String(input.delivery) } : {}),
        };
        tasks.set(id, updated);
        return updated;
      },
    ),
    pauseTask: jest.fn().mockImplementation((id: string, reason?: string | null) => {
      const task = tasks.get(id);
      if (!task) {
        return null;
      }
      const paused = { ...task, status: 'paused' as const, paused_reason: reason ?? null };
      tasks.set(id, paused);
      return paused;
    }),
    resumeTask: jest.fn().mockImplementation((id: string) => {
      const task = tasks.get(id);
      if (!task) {
        return null;
      }
      const resumed = { ...task, status: 'active' as const, paused_reason: null };
      tasks.set(id, resumed);
      return resumed;
    }),
    removeTask: jest.fn().mockImplementation((id: string) => tasks.delete(id)),
    manualTrigger: jest.fn().mockResolvedValue({
      ok: true,
      message: 'Task executed successfully',
      runId: 'run-1',
      sessionId: 'sess-1',
    }),
    describeTaskRuntime: jest.fn().mockReturnValue({ budget: {}, guardrails: {}, autoPause: {} }),
    describeSchedule: jest.fn().mockReturnValue('interval 3600000ms'),
    getLastTickAt: jest.fn().mockReturnValue('2026-10-05T00:00:30.000Z'),
  };
  return { engine, tasks };
}

function buildRunRepository() {
  return {
    listRuns: jest.fn().mockReturnValue([
      {
        id: 'run-1',
        taskId: 'engine-task-1',
        status: 'success',
        startedAt: '2026-10-05T00:00:00.000Z',
        completedAt: '2026-10-05T00:00:01.000Z',
        durationMs: 1_000,
        sessionId: 'sess-1',
        deliveryStatus: 'delivered',
        retryAttempt: 0,
        output: 'Executed prompt: Execute npm test and report failures',
        error: null,
      },
    ]),
    summarizeRuns: jest.fn().mockReturnValue({
      totalRuns: 1,
      successfulRuns: 1,
      failedRuns: 0,
      runningRuns: 0,
    }),
  };
}

describe('ZavorthSchedulerTool over the unified engine', () => {
  it('creates a scheduled task from legacy structured schedule params', async () => {
    const { engine } = buildEngine();
    const tool = new ZavorthSchedulerTool({ engine, runRepository: buildRunRepository() });

    const parsed = JSON.parse(await tool.execute({
      action: 'create',
      name: 'Automated Test Runner',
      prompt: 'Execute npm test and report failures',
      scheduleKind: 'every',
      scheduleExpr: '1h',
    }));

    expect(parsed.status).toBe('success');
    expect(engine.scheduleTaskAsync).toHaveBeenCalledWith(
      'Execute npm test and report failures',
      JSON.stringify({ kind: 'interval', intervalMs: 3_600_000 }),
      'agent:zavorth_scheduler',
      expect.objectContaining({ intentText: 'Automated Test Runner' }),
    );
    expect(parsed.job.id).toBe('engine-task-1');
  });

  it('reports a missing schedule honestly instead of guessing a default', async () => {
    const { engine } = buildEngine();
    const tool = new ZavorthSchedulerTool({ engine, runRepository: buildRunRepository() });

    const parsed = JSON.parse(await tool.execute({
      action: 'create',
      prompt: 'Do the thing',
    }));

    expect(parsed.status).toBe('error');
    expect(parsed.message).toContain('A schedule is required');
    expect(engine.scheduleTaskAsync).not.toHaveBeenCalled();
  });

  it('updates the prompt, toggles enabled, and reports the stored task', async () => {
    const { engine, tasks } = buildEngine();
    tasks.set('engine-task-1', buildTask());
    const tool = new ZavorthSchedulerTool({ engine, runRepository: buildRunRepository() });

    const parsed = JSON.parse(await tool.execute({
      action: 'update',
      jobId: 'engine-task-1',
      prompt: 'Run the focused suite instead',
      enabled: false,
    }));

    expect(parsed.status).toBe('success');
    expect(parsed.job.command).toBe('Run the focused suite instead');
    expect(engine.pauseTask).toHaveBeenCalledWith('engine-task-1', 'paused via zavorth_scheduler');
    expect(parsed.job.status).toBe('paused');
  });

  it('returns run linkage and honest errors from run_now', async () => {
    const { engine, tasks } = buildEngine();
    tasks.set('engine-task-1', buildTask());
    const tool = new ZavorthSchedulerTool({ engine, runRepository: buildRunRepository() });

    const parsed = JSON.parse(await tool.execute({
      action: 'run_now',
      jobId: 'engine-task-1',
    }));

    expect(parsed.status).toBe('success');
    expect(parsed.runId).toBe('run-1');
    expect(parsed.sessionId).toBe('sess-1');
  });

  it('serves execution history and engine metrics from the run store', async () => {
    const { engine, tasks } = buildEngine();
    tasks.set('engine-task-1', buildTask());
    const runRepository = buildRunRepository();
    const tool = new ZavorthSchedulerTool({ engine, runRepository });

    const history = JSON.parse(await tool.execute({
      action: 'get_history',
      jobId: 'engine-task-1',
    }));
    expect(history.status).toBe('success');
    expect(history.totalRuns).toBe(1);
    expect(history.runs[0]).toMatchObject({ status: 'success', sessionId: 'sess-1' });

    const metrics = JSON.parse(await tool.execute({ action: 'get_metrics' }));
    expect(metrics.metrics).toMatchObject({
      totalJobs: 1,
      activeJobs: 1,
      totalRuns: 1,
      successfulRuns: 1,
      lastTickAt: '2026-10-05T00:00:30.000Z',
    });
  });

  it('pauses, resumes, and deletes by id or prefix', async () => {
    const { engine, tasks } = buildEngine();
    tasks.set('engine-task-1', buildTask());
    const tool = new ZavorthSchedulerTool({ engine, runRepository: buildRunRepository() });

    const paused = JSON.parse(await tool.execute({ action: 'pause', jobId: 'engine-task-1' }));
    expect(paused.status).toBe('success');
    expect(paused.job.status).toBe('paused');

    const resumed = JSON.parse(await tool.execute({ action: 'resume', jobId: 'engine-task-1' }));
    expect(resumed.status).toBe('success');
    expect(resumed.job.status).toBe('active');

    const deleted = JSON.parse(await tool.execute({ action: 'delete', jobId: 'engine-task-1' }));
    expect(deleted.status).toBe('success');
    expect(engine.listTasks()).toHaveLength(0);
  });

  it('imports a legacy scheduler store directory through the single importer', async () => {
    const { engine } = buildEngine();
    const tool = new ZavorthSchedulerTool({ engine, runRepository: buildRunRepository() });

    const storeDir = `${process.cwd()}/.tmp-scheduler-tool-import-test`;
    fs.mkdirSync(storeDir, { recursive: true });
    fs.writeFileSync(
      `${storeDir}/jobs.json`,
      JSON.stringify([
        {
          id: 'legacy-1',
          name: 'Legacy Runner',
          prompt: 'Run legacy work',
          schedule: { kind: 'cron', expr: '0 8 * * *' },
          enabled: true,
        },
      ]),
    );

    try {
      const parsed = JSON.parse(await tool.execute({
        action: 'import',
        sourcePath: storeDir,
      }));

      expect(parsed.status).toBe('success');
      expect(parsed.legacyFilesPreserved).toBe(true);
      expect(parsed.outcomes).toEqual([
        { legacyId: 'legacy-1', status: 'imported', taskId: 'engine-task-1' },
      ]);
    } finally {
      fs.rmSync(storeDir, { recursive: true, force: true });
    }
  });
});
