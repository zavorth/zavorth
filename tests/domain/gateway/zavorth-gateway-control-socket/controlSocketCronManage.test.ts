import { handleCronManage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketCronManage.js';
import type { ScheduledTask } from '../../../../src/shared/infrastructure/storage/SchedulerRepository.js';

function buildTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    id: 'task-1',
    command: 'daily digest prompt',
    schedule: JSON.stringify({ kind: 'cron', cron: '0 8 * * *' }),
    created_at: '2026-10-04T00:00:00.000Z',
    last_run: null,
    next_run: '2026-10-05T08:00:00.000Z',
    created_by: 'gateway:operator',
    status: 'active',
    intent_text: 'digest',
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
          command,
          schedule,
          created_by: userId,
          intent_text: String(options.intentText || command),
        });
        tasks.set(task.id, task);
        return task;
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
  };
  return { engine, tasks };
}

const deps = (engine: ReturnType<typeof buildEngine>['engine']) => ({
  getUserId: () => 'operator-1',
  engine,
});

describe('handleCronManage', () => {
  it('lists jobs in the legacy CronManageResult shape with scoped echo', async () => {
    const { engine, tasks } = buildEngine();
    tasks.set('task-1', buildTask());
    tasks.set('task-2', buildTask({ id: 'task-2', status: 'paused', intent_text: 'paused job' }));

    const result = await handleCronManage({ action: 'list', profile: 'ops' }, deps(engine));

    expect(result.success).toBe(true);
    expect(result.scoped).toBe('ops');
    expect(result.count).toBe(1);
    expect((result.jobs as Array<Record<string, unknown>>)[0]).toMatchObject({
      job_id: 'task-1',
      name: 'digest',
      enabled: true,
      state: 'active',
    });
  });

  it('includes disabled jobs when include_disabled is set', async () => {
    const { engine, tasks } = buildEngine();
    tasks.set('task-2', buildTask({ id: 'task-2', status: 'paused' }));

    const result = await handleCronManage({ action: 'list', include_disabled: 'true' }, deps(engine));

    expect(result.count).toBe(1);
    expect((result.jobs as Array<Record<string, unknown>>)[0].enabled).toBe(false);
  });

  it('adds tasks addressed by name and returns the created row', async () => {
    const { engine } = buildEngine();

    const result = await handleCronManage({
      action: 'add',
      name: 'nightly build',
      schedule: '0 2 * * *',
      prompt: 'run the nightly build',
      deliver: 'app',
    }, deps(engine));

    expect(result.success).toBe(true);
    expect(result.job_id).toBe('task-1');
    expect(result.job).toMatchObject({ name: 'nightly build', enabled: true });
  });

  it('warns honestly instead of guessing when legacy repeat is requested', async () => {
    const { engine } = buildEngine();

    const result = await handleCronManage({
      action: 'add',
      name: 'nightly build',
      schedule: '0 2 * * *',
      prompt: 'run the nightly build',
      repeat: 3,
    }, deps(engine));

    expect(result.success).toBe(true);
    expect(String(result.warning)).toContain('repeat is not supported');
  });

  it('pauses, resumes, and removes tasks addressed by name', async () => {
    const { engine, tasks } = buildEngine();
    tasks.set('task-1', buildTask());

    const paused = await handleCronManage({ action: 'pause', name: 'digest' }, deps(engine));
    expect(paused.success).toBe(true);
    expect((paused.job as Record<string, unknown>).enabled).toBe(false);

    const resumed = await handleCronManage({ action: 'resume', name: 'digest' }, deps(engine));
    expect(resumed.success).toBe(true);
    expect((resumed.job as Record<string, unknown>).enabled).toBe(true);

    const removed = await handleCronManage({ action: 'remove', name: 'digest' }, deps(engine));
    expect(removed.success).toBe(true);
    expect(removed.removed_job).toMatchObject({ id: 'task-1', name: 'digest' });
    expect(engine.listTasks()).toHaveLength(0);
  });

  it('reports unknown tasks and unknown actions as typed errors', async () => {
    const { engine } = buildEngine();

    const missing = await handleCronManage({ action: 'pause', name: 'ghost' }, deps(engine));
    expect(missing.success).toBe(false);
    expect(String(missing.error)).toContain("No scheduled task named 'ghost'");

    const unknown = await handleCronManage({ action: 'explode', name: 'digest' }, deps(engine));
    expect(unknown.success).toBe(false);
    expect(String(unknown.error)).toContain("Unknown cron.manage action 'explode'");
  });
});
