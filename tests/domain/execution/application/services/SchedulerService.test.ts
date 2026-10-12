import { SchedulerService } from '../../../../../src/domain/execution/application/services/SchedulerService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SchedulerService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-03-24T10:05:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('schedules recurring tasks from the previous scheduled run to avoid drift', async () => {
    const repo = asPartial({
      listActiveTasks: jest.fn().mockReturnValue([
        {
          id: 'task-1',
          command: '/deepresearch ia',
          schedule: JSON.stringify({ kind: 'interval', intervalMs: 60 * 60 * 1000 }),
          created_at: '2026-03-24T09:00:00.000Z',
          last_run: null,
          next_run: '2026-03-24T10:00:00.000Z',
          created_by: 'u1',
          status: 'active',
        },
      ]),
      updateLastRun: jest.fn(),
      createTask: jest.fn(),
      getTask: jest.fn(),
      listTasks: jest.fn().mockReturnValue([]),
      updateStatus: jest.fn(),
      deleteTask: jest.fn(),
    });

    const dispatcher = jest.fn().mockResolvedValue({ summary: 'ok' });
    const deliveryService = { deliver: jest.fn() };
    const service = new SchedulerService(repo, asPartial({ deliveryService }));
    (asPartial(service)).dispatcher = dispatcher;

    await (asPartial(service)).tick();

    expect(dispatcher).toHaveBeenCalledWith('/deepresearch ia', 'u1', expect.objectContaining({ id: 'task-1' }));
    expect(deliveryService.deliver).not.toHaveBeenCalled();
    // Drift-free: the next run derives from the previous scheduled run, not
    // from the dispatch instant — plus the task's deterministic stagger
    // offset inside the 15s anti-burst window.
    expect(repo.updateLastRun).toHaveBeenCalledWith(
      'task-1',
      expect.objectContaining({
        lastRun: '2026-03-24T10:05:00.000Z',
        lastStatus: 'completed',
        lastResult: 'ok',
      }),
    );
    const nextRunIso = repo.updateLastRun.mock.calls[0][1].nextRun as string;
    const nextRunMs = Date.parse(nextRunIso);
    expect(nextRunMs).toBeGreaterThan(Date.parse('2026-03-24T11:00:00.000Z') - 1);
    expect(nextRunMs).toBeLessThan(Date.parse('2026-03-24T11:00:15.000Z') + 1);
  });

  it('keeps the deterministic parser canonical and language-agnostic', () => {
    const service = new SchedulerService(asPartial({
      listActiveTasks: jest.fn(),
      listTasks: jest.fn(),
      updateLastRun: jest.fn(),
      createTask: jest.fn(),
      getTask: jest.fn(),
      updateStatus: jest.fn(),
      deleteTask: jest.fn(),
    }));

    expect(service.parseSchedule('{"kind":"calendar_day","targetHour":9,"targetMinute":30}')).toMatchObject({
      kind: 'calendar_day',
      cron: '30 9 * * *',
    });
    // Natural-language text is resolved by the LLM resolver, never by keyword heuristics.
    expect(service.parseSchedule('daily 09:30')).toBeNull();
    expect(service.parseSchedule('todo dia as 9h')).toBeNull();
    expect(service.parseSchedule('a cada 30 minutos')).toBeNull();
    expect(service.parseSchedule('toda sexta as 18h')).toBeNull();
  });

  it('auto-pauses repeated failures and records a system notice', async () => {
    const repo = asPartial({
      listActiveTasks: jest.fn().mockReturnValue([
        {
          id: 'task-failing',
          command: '/ops failing',
          intent_text: 'a cada 1h rodar tarefa instavel',
          schedule: 'every 1h',
          created_at: '2026-03-24T09:00:00.000Z',
          last_run: '2026-03-24T09:00:00.000Z',
          next_run: '2026-03-24T10:00:00.000Z',
          created_by: 'u1',
          status: 'active',
          last_status: 'failed',
          consecutive_failures: 2,
          failure_count: 2,
          guardrail_json: JSON.stringify({
            autoPauseAfterConsecutiveFailures: 3,
            pauseCreatesInboxNotice: true,
          }),
        },
      ]),
      updateLastRun: jest.fn(),
      createTask: jest.fn(),
      getTask: jest.fn(),
      listTasks: jest.fn().mockReturnValue([]),
      updateStatus: jest.fn(),
      deleteTask: jest.fn(),
    });

    const dispatcher = jest.fn().mockRejectedValue(new Error('boom'));
    const deliveryService = {
      deliver: jest.fn(),
      recordSystemNotice: jest.fn(),
    };
    const service = new SchedulerService(repo, asPartial({ deliveryService }));
    (asPartial(service)).dispatcher = dispatcher;

    await (asPartial(service)).tick();

    expect(repo.updateLastRun).toHaveBeenCalledWith(
      'task-failing',
      expect.objectContaining({
        lastStatus: 'failed',
        consecutiveFailures: 3,
        failureCount: 3,
      }),
    );
    expect(repo.updateStatus).toHaveBeenCalledWith(
      'task-failing',
      'paused',
      'auto-paused after 3 consecutive failures',
    );
    expect(deliveryService.recordSystemNotice).toHaveBeenCalledWith(expect.objectContaining({
      taskId: 'task-failing',
      summary: expect.stringMatching(/auto[- ]?pause|pausad/i),
    }));
  });
});
