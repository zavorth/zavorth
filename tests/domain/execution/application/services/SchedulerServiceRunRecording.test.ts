import { SchedulerRunTimeoutError } from '../../../../../src/domain/execution/application/services/scheduler/SchedulerErrors.js';
import { SchedulerService } from '../../../../../src/domain/execution/application/services/SchedulerService.js';
import { type SchedulerRunRecorder } from '../../../../../src/domain/execution/application/services/scheduler/SchedulerContracts.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function buildRepo(activeTasks: Array<Record<string, unknown>>, taskById?: Record<string, unknown>) {
  return asPartial({
    listActiveTasks: jest.fn().mockReturnValue(activeTasks),
    getTask: jest.fn().mockImplementation((id: string) => (taskById ? taskById[id] ?? null : null)),
    listTasks: jest.fn().mockReturnValue([]),
    updateLastRun: jest.fn(),
    createTask: jest.fn(),
    updateStatus: jest.fn(),
    deleteTask: jest.fn(),
  });
}

function buildRecorder(): SchedulerRunRecorder & {
  recordRunStart: ReturnType<typeof jest.fn>;
  completeRun: ReturnType<typeof jest.fn>;
} {
  return {
    recordRunStart: jest.fn(() => 'run-1'),
    completeRun: jest.fn(),
  };
}

describe('SchedulerService run evidence', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-04T09:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('records a successful dispatch with session linkage and delivery outcome', async () => {
    const repo = buildRepo([
      {
        id: 'task-ok',
        command: 'run report',
        schedule: JSON.stringify({ kind: 'interval', intervalMs: 60 * 60 * 1000 }),
        created_at: '2026-10-04T08:00:00.000Z',
        last_run: null,
        next_run: '2026-10-04T08:30:00.000Z',
        created_by: 'u1',
        status: 'active',
        delivery: 'telegram',
        budget_json: JSON.stringify({ maxRuntimeMs: 60_000 }),
      },
    ]);
    const recorder = buildRecorder();
    const dispatcher = jest.fn().mockResolvedValue({ summary: 'done', sessionId: 'sess-42' });
    const service = new SchedulerService(repo, { runRecorder: recorder });
    (asPartial(service)).dispatcher = dispatcher;

    await (asPartial(service)).tick();

    expect(dispatcher).toHaveBeenCalledWith('run report', 'u1', expect.objectContaining({ id: 'task-ok' }));
    expect(recorder.recordRunStart).toHaveBeenCalledWith({
      taskId: 'task-ok',
      startedAt: '2026-10-04T09:00:00.000Z',
    });
    expect(recorder.completeRun).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({
        status: 'success',
        sessionId: 'sess-42',
        deliveryStatus: 'delivered',
        output: 'done',
        error: null,
      }),
    );
  });

  it('records a failed dispatch with the error message and no delivery', async () => {
    const repo = buildRepo([
      {
        id: 'task-bad',
        command: 'run report',
        schedule: JSON.stringify({ kind: 'interval', intervalMs: 60 * 60 * 1000 }),
        created_at: '2026-10-04T08:00:00.000Z',
        next_run: '2026-10-04T08:30:00.000Z',
        created_by: 'u1',
        status: 'active',
        delivery: 'app',
        budget_json: JSON.stringify({ maxRuntimeMs: 60_000 }),
      },
    ]);
    const recorder = buildRecorder();
    const dispatcher = jest.fn().mockRejectedValue(new Error('boom'));
    const service = new SchedulerService(repo, { runRecorder: recorder });
    (asPartial(service)).dispatcher = dispatcher;

    await (asPartial(service)).tick();

    expect(recorder.completeRun).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({
        status: 'failed',
        error: 'boom',
        deliveryStatus: 'skipped',
        sessionId: null,
      }),
    );
  });

  it('distinguishes a budget timeout from an ordinary failure on manual trigger', async () => {
    const task = {
      id: 'task-slow',
      command: 'slow report',
      schedule: JSON.stringify({ kind: 'interval', intervalMs: 60 * 60 * 1000 }),
      created_at: '2026-10-04T08:00:00.000Z',
      next_run: '2026-10-04T09:30:00.000Z',
      created_by: 'u1',
      status: 'active',
      delivery: null,
      budget_json: JSON.stringify({ maxRuntimeMs: 5_000 }),
    };
    const repo = buildRepo([], { 'task-slow': task });
    const recorder = buildRecorder();
    const dispatcher = jest.fn().mockImplementation(() => new Promise(() => undefined));
    const service = new SchedulerService(repo, { runRecorder: recorder });
    (asPartial(service)).dispatcher = dispatcher;

    const pending = service.manualTrigger('task-slow');
    await jest.advanceTimersByTimeAsync(5_100);
    const result = await pending;

    expect(result.ok).toBe(false);
    expect(result.runId).toBe('run-1');
    expect(result.sessionId).toBeNull();
    expect(recorder.completeRun).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({
        status: 'timed_out',
        error: expect.stringContaining('maxRuntimeMs=5000'),
      }),
    );
  });

  it('exposes the typed timeout error for boundary consumers', () => {
    const error = new SchedulerRunTimeoutError(5_000);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('SchedulerRunTimeoutError');
    expect(error.budgetMs).toBe(5_000);
    expect(error.message).toBe('Automation run exceeded budget maxRuntimeMs=5000.');
  });

  it('returns run linkage from a successful manual trigger', async () => {
    const task = {
      id: 'task-manual',
      command: 'manual report',
      schedule: JSON.stringify({ kind: 'interval', intervalMs: 60 * 60 * 1000 }),
      created_at: '2026-10-04T08:00:00.000Z',
      next_run: '2026-10-04T09:30:00.000Z',
      created_by: 'u1',
      status: 'active',
      delivery: null,
      budget_json: JSON.stringify({ maxRuntimeMs: 60_000 }),
    };
    const repo = buildRepo([], { 'task-manual': task });
    const recorder = buildRecorder();
    const dispatcher = jest.fn().mockResolvedValue({ summary: 'manual done', sessionId: 'sess-7' });
    const service = new SchedulerService(repo, { runRecorder: recorder });
    (asPartial(service)).dispatcher = dispatcher;

    const result = await service.manualTrigger('task-manual');

    expect(result).toMatchObject({ ok: true, runId: 'run-1', sessionId: 'sess-7' });
    expect(result.message).toBe('manual done');
  });

  it('spreads identical schedules deterministically per task (absorbed stagger)', () => {
    const repo = buildRepo([]);
    const service = new SchedulerService(repo, { staggerMs: 15_000 });

    const base = new Date('2026-10-04T09:00:00.000Z').getTime();
    const schedule = JSON.stringify({ kind: 'interval', intervalMs: 3_600_000 });
    const offsets = new Set<number>();
    for (let index = 0; index < 12; index += 1) {
      const next = (asPartial(service)).calculateNextRun(
        schedule,
        new Date(base),
        `task-${index}`,
      ) as Date;
      offsets.add(next.getTime() - (base + 3_600_000));
    }

    // Deterministic per-task offset, always inside the stagger window, and
    // more than one distinct offset across a dozen tasks with the same
    // schedule — the burst the retired engine prevented never returns.
    expect(offsets.size).toBeGreaterThan(1);
    for (const offset of offsets) {
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThan(15_000);
    }
  });

  it('keeps stagger deterministic for the same task id', () => {
    const repo = buildRepo([]);
    const service = new SchedulerService(repo, { staggerMs: 15_000 });

    const schedule = JSON.stringify({ kind: 'interval', intervalMs: 3_600_000 });
    const first = (asPartial(service)).calculateNextRun(schedule, new Date('2026-10-04T09:00:00.000Z'), 'task-same') as Date;
    const second = (asPartial(service)).calculateNextRun(schedule, new Date('2026-10-04T09:00:00.000Z'), 'task-same') as Date;

    expect(first.getTime()).toBe(second.getTime());
  });
});

describe('SchedulerService tick listeners', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-04T09:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('runs listeners before dispatch and never lets a failing listener break the tick', async () => {
    const repo = buildRepo([
      {
        id: 'task-1',
        command: 'run report',
        schedule: JSON.stringify({ kind: 'interval', intervalMs: 60 * 60 * 1000 }),
        created_at: '2026-10-04T08:00:00.000Z',
        next_run: '2026-10-04T08:30:00.000Z',
        created_by: 'u1',
        status: 'active',
        budget_json: JSON.stringify({ maxRuntimeMs: 60_000 }),
      },
    ]);
    const dispatcher = jest.fn().mockResolvedValue({ summary: 'ok' });
    const service = new SchedulerService(repo, {});
    (asPartial(service)).dispatcher = dispatcher;

    const healthy = jest.fn();
    const failing = jest.fn().mockRejectedValue(new Error('listener boom'));
    service.registerTickListener(healthy);
    service.registerTickListener(failing);

    await (asPartial(service)).tick();

    expect(healthy).toHaveBeenCalledWith(expect.any(Date));
    expect(failing).toHaveBeenCalled();
    expect(dispatcher).toHaveBeenCalled();
  });

  it('disposes listeners so they stop receiving ticks', async () => {
    const repo = buildRepo([]);
    const service = new SchedulerService(repo, {});
    const listener = jest.fn();

    const dispose = service.registerTickListener(listener);
    await (asPartial(service)).tick();
    expect(listener).toHaveBeenCalledTimes(1);

    dispose();
    await (asPartial(service)).tick();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('listener-only mode ticks without dispatching tasks', async () => {
    const repo = buildRepo([]);
    const service = new SchedulerService(repo, {});

    service.start(null);
    try {
      const listener = jest.fn();
      service.registerTickListener(listener);

      await (asPartial(service)).tick();

      expect(listener).toHaveBeenCalled();
      expect(repo.listActiveTasks).not.toHaveBeenCalled();
    } finally {
      service.stop();
    }
  });
});
