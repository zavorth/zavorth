import { ZavorthControlSchedulerRoutes } from '../../src/services/ZavorthControlSchedulerRoutes.js';
import type { ScheduledTask } from '../../src/storage/SchedulerRepository.js';

function buildTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    id: 'task-1',
    command: 'Summarize overnight notifications',
    schedule: JSON.stringify({ kind: 'cron', cron: '0 8 * * *' }),
    created_at: '2026-10-04T00:00:00.000Z',
    last_run: '2026-10-04T08:00:00.000Z',
    next_run: '2026-10-05T08:00:00.000Z',
    created_by: 'operator',
    status: 'active',
    intent_text: 'Morning digest',
    delivery: 'app',
    delivery_target: null,
    last_status: 'completed',
    last_error: null,
    last_result: 'done',
    run_count: 1,
    failure_count: 0,
    budget_json: null,
    guardrail_json: null,
    paused_reason: null,
    last_failure_at: null,
    consecutive_failures: 0,
    ...overrides,
  };
}

function buildHarness() {
  const tasks = new Map<string, ScheduledTask>();
  const engine = {
    listTasks: jest.fn(() => Array.from(tasks.values())),
    getTask: jest.fn((id: string) => tasks.get(id) || null),
    findTaskByPrefix: jest.fn(() => null),
    scheduleTaskAsync: jest.fn().mockImplementation(
      async (command: string, schedule: string, userId: string, options: Record<string, unknown>) => {
        const task = buildTask({
          id: `task-${tasks.size + 1}`,
          command,
          schedule,
          created_by: userId,
          intent_text: String(options.intentText || command),
        });
        tasks.set(task.id, task);
        return task;
      },
    ),
    updateTask: jest.fn().mockImplementation(async (id: string, input: Record<string, unknown>) => {
      const task = tasks.get(id);
      if (!task) {
        return null;
      }
      const updated = {
        ...task,
        ...(input.command ? { command: String(input.command) } : {}),
        ...(input.intentText ? { intent_text: String(input.intentText) } : {}),
      };
      tasks.set(id, updated);
      return updated;
    }),
    pauseTask: jest.fn().mockImplementation((id: string) => {
      const task = tasks.get(id);
      if (!task) {
        return null;
      }
      const paused = { ...task, status: 'paused' as const };
      tasks.set(id, paused);
      return paused;
    }),
    resumeTask: jest.fn().mockImplementation((id: string) => {
      const task = tasks.get(id);
      if (!task) {
        return null;
      }
      const resumed = { ...task, status: 'active' as const };
      tasks.set(id, resumed);
      return resumed;
    }),
    removeTask: jest.fn().mockImplementation((id: string) => tasks.delete(id)),
    manualTrigger: jest.fn(),
    parseSchedule: jest.fn().mockReturnValue({
      kind: 'cron',
      normalized: JSON.stringify({ kind: 'cron', cron: '0 8 * * *' }),
      label: 'daily at 08:00',
      cron: '0 8 * * *',
    }),
    describeSchedule: jest.fn().mockReturnValue('daily at 08:00'),
  };

  const runRepository = {
    listRuns: jest.fn().mockReturnValue([
      {
        id: 'run-1',
        taskId: 'task-1',
        status: 'success',
        startedAt: '2026-10-04T08:00:00.000Z',
        completedAt: '2026-10-04T08:00:02.000Z',
        durationMs: 2_000,
        sessionId: 'sess-9',
        deliveryStatus: 'delivered',
        retryAttempt: 0,
        output: 'digest ready',
        error: null,
      },
    ]),
    listDeadLetterRuns: jest.fn().mockReturnValue([]),
  };

  const routes = new ZavorthControlSchedulerRoutes({
    engine,
    runRepository,
    blueprintService: {
      listBlueprints: () => [
        {
          id: 'git_hygiene',
          name: 'Git hygiene',
          description: 'Commit hygiene sweep',
          category: 'dev',
          prompt: 'Run the git hygiene sweep',
          defaultCron: '0 3 * * *',
        },
      ],
      getBlueprint: (id: string) => (
        id === 'git_hygiene'
          ? {
            id: 'git_hygiene',
            name: 'Git hygiene',
            description: 'Commit hygiene sweep',
            category: 'dev',
            prompt: 'Run the git hygiene sweep',
            defaultCron: '0 3 * * *',
          }
          : null
      ),
    },
    listDeliveryTargets: () => [
      { id: 'local', name: 'Local', home_target_set: true, home_env_var: null },
    ],
    budgetOverview: () => ({
      mode: 'operator',
      frozen: false,
      dayKey: '2026-10-05',
      counters: { shellCommands: 4 },
      limits: { shellCommands: 30 },
      activeLeasesCount: 1,
    }),
  });

  return { routes, engine, runRepository, tasks };
}

function buildDeps() {
  const written: Array<{ body: unknown; statusCode: number }> = [];
  return {
    deps: {
      writeJson: (res: unknown, body: unknown, statusCode?: number) => {
        written.push({ body, statusCode: statusCode ?? 200 });
      },
      readJsonBody: jest.fn().mockResolvedValue({}),
    },
    written,
  };
}

function buildInput(pathname: string, method = 'GET', search = '') {
  const { deps, written } = buildDeps();
  return {
    input: {
      req: { method, headers: {}, url: pathname },
      res: {},
      url: new URL(`http://127.0.0.1:3000${pathname}${search}`),
      pathname,
      deps: deps as never,
    },
    written,
  };
}

describe('ZavorthControlSchedulerRoutes', () => {
  it('serves the legacy jobs array shape from the unified engine', async () => {
    const { routes, tasks } = buildHarness();
    tasks.set('task-1', buildTask());
    const { input, written } = buildInput('/api/cron/jobs');

    const handled = await routes.handleRequest(input as never);

    expect(handled).toBe(true);
    expect(written[0].statusCode).toBe(200);
    expect(written[0].body).toEqual([
      expect.objectContaining({
        id: 'task-1',
        name: 'Morning digest',
        prompt: 'Summarize overnight notifications',
        enabled: true,
        state: 'active',
        schedule: expect.objectContaining({ kind: 'cron', expr: '0 8 * * *' }),
        last_run_at: '2026-10-04T08:00:00.000Z',
        next_run_at: '2026-10-05T08:00:00.000Z',
      }),
    ]);
  });

  it('creates tasks and keeps the single job row envelope', async () => {
    const { routes } = buildHarness();
    const { input, written } = buildInput('/api/cron/jobs', 'POST');
    (input.deps.readJsonBody as ReturnType<typeof jest.fn>).mockResolvedValue({
      name: 'Evening report',
      prompt: 'Write the evening report',
      schedule: '0 18 * * *',
      deliver: 'app',
    });

    await routes.handleRequest(input as never);

    expect(written[0].statusCode).toBe(201);
    expect(written[0].body).toEqual(expect.objectContaining({
      id: 'task-1',
      name: 'Evening report',
      enabled: true,
    }));
  });

  it('rejects unknown task ids with 404 instead of empty rows', async () => {
    const { routes } = buildHarness();
    const { input, written } = buildInput('/api/cron/jobs/missing', 'GET');

    await routes.handleRequest(input as never);

    expect(written[0].statusCode).toBe(404);
    expect(written[0].body).toEqual(expect.objectContaining({ ok: false }));
  });

  it('pauses, resumes, and reports trigger failures honestly', async () => {
    const { routes, tasks, engine } = buildHarness();
    tasks.set('task-1', buildTask());
    engine.manualTrigger.mockResolvedValue({ ok: false, message: 'Scheduler is not running', runId: null, sessionId: null });

    const pause = buildInput('/api/cron/jobs/task-1/pause', 'POST');
    await routes.handleRequest(pause.input as never);
    expect(pause.written[0].body).toEqual(expect.objectContaining({ state: 'paused', enabled: false }));

    const resume = buildInput('/api/cron/jobs/task-1/resume', 'POST');
    await routes.handleRequest(resume.input as never);
    expect(resume.written[0].body).toEqual(expect.objectContaining({ state: 'active', enabled: true }));

    const trigger = buildInput('/api/cron/jobs/task-1/trigger', 'POST');
    await routes.handleRequest(trigger.input as never);
    expect(trigger.written[0].statusCode).toBe(409);
    expect(trigger.written[0].body).toEqual(expect.objectContaining({ error: 'Scheduler is not running' }));
  });

  it('projects run history into the session-shaped rows the timeline renders', async () => {
    const { routes, tasks } = buildHarness();
    tasks.set('task-1', buildTask());
    const { input, written } = buildInput('/api/cron/jobs/task-1/runs', 'GET', '?limit=5');

    await routes.handleRequest(input as never);

    expect(written[0].body).toEqual({
      runs: [
        expect.objectContaining({
          id: 'sess-9',
          is_active: false,
          preview: 'digest ready',
          source: 'scheduled',
          title: 'Morning digest',
          run_id: 'run-1',
          run_status: 'success',
          duration_ms: 2_000,
          delivery_status: 'delivered',
          error: null,
        }),
      ],
    });
  });

  it('serves the daily allowance overview for the budget meter', async () => {
    const { routes } = buildHarness();
    const { input, written } = buildInput('/api/cron/budget');

    await routes.handleRequest(input as never);

    expect(written[0].body).toEqual({
      mode: 'operator',
      frozen: false,
      dayKey: '2026-10-05',
      counters: { shellCommands: 4 },
      limits: { shellCommands: 30 },
      activeLeasesCount: 1,
    });
  });

  it('carries the dead-letter count on every job row', async () => {
    const { routes, tasks, runRepository } = buildHarness();
    tasks.set('task-1', buildTask());
    (runRepository.listDeadLetterRuns as ReturnType<typeof jest.fn>).mockReturnValue([
      { id: 'run-dead-1', taskId: 'task-1', status: 'failed' },
    ]);
    const { input, written } = buildInput('/api/cron/jobs');

    await routes.handleRequest(input as never);

    expect(written[0].body).toEqual([
      expect.objectContaining({ id: 'task-1', dead_letter_count: 1 }),
    ]);
  });

  it('serves delivery targets and the automation blueprint gallery', async () => {
    const { routes } = buildHarness();

    const targets = buildInput('/api/cron/delivery-targets');
    await routes.handleRequest(targets.input as never);
    expect(targets.written[0].body).toEqual({
      targets: [{ id: 'local', name: 'Local', home_target_set: true, home_env_var: null }],
    });

    const blueprints = buildInput('/api/cron/blueprints');
    await routes.handleRequest(blueprints.input as never);
    expect(blueprints.written[0].body).toEqual({
      blueprints: [
        expect.objectContaining({ key: 'git_hygiene', title: 'Git hygiene', fields: [] }),
      ],
    });

    const instantiate = buildInput('/api/cron/blueprints/instantiate', 'POST');
    (instantiate.input.deps.readJsonBody as ReturnType<typeof jest.fn>).mockResolvedValue({ blueprint: 'git_hygiene' });
    await routes.handleRequest(instantiate.input as never);
    expect(instantiate.written[0].statusCode).toBe(201);
    expect(instantiate.written[0].body).toEqual(expect.objectContaining({ name: 'Git hygiene' }));
  });

  it('ignores paths outside the cron contract so the route chain continues', async () => {
    const { routes } = buildHarness();
    const { input } = buildInput('/api/other');

    expect(await routes.handleRequest(input as never)).toBeNull();
  });
});
