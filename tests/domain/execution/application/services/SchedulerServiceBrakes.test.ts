import { SchedulerService } from '../../../../../src/domain/execution/application/services/SchedulerService.js';
import { type SchedulerBudgetGate, type SchedulerProofLedger, type SchedulerRunRecorder } from '../../../../../src/domain/execution/application/services/scheduler/SchedulerContracts.js';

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

function buildRecorder() {
  const completions: Array<Record<string, unknown>> = [];
  const recorder: SchedulerRunRecorder & { completions: Array<Record<string, unknown>> } = {
    recordRunStart: jest.fn(() => 'run-1'),
    completeRun: jest.fn().mockImplementation((_runId: string, completion: Record<string, unknown>) => {
      completions.push(completion);
    }),
    completions,
  } as never;
  return recorder;
}

function buildGate(overrides: Partial<ReturnType<SchedulerBudgetGate['evaluateResourceAccess']>> = {}) {
  const gate: SchedulerBudgetGate = {
    evaluateResourceAccess: jest.fn().mockReturnValue({
      allowed: true,
      requiresApproval: false,
      reason: 'within budget',
      receiptId: 'gate-receipt-1',
      ...overrides,
    }),
  };
  return gate;
}

function buildLedger() {
  const appends: Array<Record<string, unknown>> = [];
  const ledger: SchedulerProofLedger & { appends: Array<Record<string, unknown>> } = {
    append: jest.fn().mockImplementation((input: Record<string, unknown>) => {
      appends.push(input);
      return { id: `proof-${appends.length}` };
    }),
    appends,
  } as never;
  return ledger;
}

const activeTask = {
  id: 'task-1',
  command: 'run the nightly sweep',
  intent_text: 'Nightly sweep',
  schedule: JSON.stringify({ kind: 'interval', intervalMs: 60 * 60 * 1000 }),
  created_at: '2026-10-05T00:00:00.000Z',
  last_run: null,
  next_run: '2026-10-05T01:00:00.000Z',
  created_by: 'u1',
  status: 'active',
  delivery: null,
  budget_json: JSON.stringify({ maxRuntimeMs: 60_000 }),
  guardrail_json: JSON.stringify({ autoPauseAfterConsecutiveFailures: 3 }),
};

describe('SchedulerService brakes', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-05T09:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('previews a manual trigger in dry-run without dispatch, run, or budget spend', async () => {
    const repo = buildRepo([], { 'task-1': activeTask });
    const recorder = buildRecorder();
    const gate = buildGate();
    const ledger = buildLedger();
    const dispatcher = jest.fn();
    const service = new SchedulerService(repo, { runRecorder: recorder, budgetGate: gate, proofLedger: ledger });
    (asPartial(service)).dispatcher = dispatcher;

    const result = await service.manualTrigger('task-1', { dryRun: true });

    expect(result).toMatchObject({ ok: true, dryRun: true, runId: null, sessionId: null });
    expect(result.message).toContain('Dry-run: would dispatch');
    expect(result.message).toContain('maxRuntimeMs=60000');
    expect(dispatcher).not.toHaveBeenCalled();
    expect(gate.evaluateResourceAccess).not.toHaveBeenCalled();
    expect(recorder.recordRunStart).not.toHaveBeenCalled();
    expect(ledger.appends).toHaveLength(1);
    expect(ledger.appends[0]).toMatchObject({
      title: 'Scheduled task dry-run preview',
      status: 'ok',
      metadata: expect.objectContaining({ brake: 'dry-run' }),
    });
  });

  it('refuses a manual trigger when the shared budget gate blocks the dispatch', async () => {
    const repo = buildRepo([], { 'task-1': activeTask });
    const recorder = buildRecorder();
    const gate = buildGate({ allowed: false, requiresApproval: false, reason: 'daily shell allowance exhausted' });
    const ledger = buildLedger();
    const dispatcher = jest.fn();
    const service = new SchedulerService(repo, { runRecorder: recorder, budgetGate: gate, proofLedger: ledger });
    (asPartial(service)).dispatcher = dispatcher;

    const result = await service.manualTrigger('task-1');

    expect(result.ok).toBe(false);
    expect(result.message).toContain('budget boundary: daily shell allowance exhausted');
    expect(dispatcher).not.toHaveBeenCalled();
    expect(recorder.completions[0]).toMatchObject({
      status: 'failed',
      error: 'budget boundary: daily shell allowance exhausted',
    });
    expect(ledger.appends[0]).toMatchObject({
      title: 'Scheduled task blocked by the resource budget gate',
      status: 'failed',
    });
  });

  it('pauses a task with the budget reason when a scheduled tick is blocked', async () => {
    const repo = buildRepo([activeTask]);
    const recorder = buildRecorder();
    const gate = buildGate({ allowed: false, reason: 'autopilot frozen' });
    const ledger = buildLedger();
    const dispatcher = jest.fn();
    const service = new SchedulerService(repo, { runRecorder: recorder, budgetGate: gate, proofLedger: ledger });
    (asPartial(service)).dispatcher = dispatcher;

    await (asPartial(service)).tick();

    expect(dispatcher).not.toHaveBeenCalled();
    expect(repo.updateStatus).toHaveBeenCalledWith(
      'task-1',
      'paused',
      'budget boundary: autopilot frozen',
    );
    expect(recorder.completions[0]).toMatchObject({ status: 'failed', deliveryStatus: 'skipped' });
    expect(ledger.appends[0]).toMatchObject({
      title: 'Scheduled task blocked by the resource budget gate',
      metadata: expect.objectContaining({ brake: 'budget-boundary' }),
    });
  });

  it('lets a scheduled tick through when the gate allows the spend', async () => {
    const repo = buildRepo([activeTask]);
    const recorder = buildRecorder();
    const gate = buildGate();
    const ledger = buildLedger();
    const dispatcher = jest.fn().mockResolvedValue({ summary: 'done' });
    const service = new SchedulerService(repo, { runRecorder: recorder, budgetGate: gate, proofLedger: ledger });
    (asPartial(service)).dispatcher = dispatcher;

    await (asPartial(service)).tick();

    expect(gate.evaluateResourceAccess).toHaveBeenCalledWith(expect.objectContaining({
      subjectId: 'scheduled-task:task-1',
      toolName: 'scheduled_task_dispatch',
      amount: 1,
    }));
    expect(dispatcher).toHaveBeenCalled();
    expect(recorder.completions[0]).toMatchObject({ status: 'success', output: 'done' });
    expect(repo.updateStatus).not.toHaveBeenCalled();
  });

  it('records a breaker receipt when consecutive failures auto-pause the task', async () => {
    const failingTask = {
      ...activeTask,
      last_status: 'failed',
      consecutive_failures: 2,
      failure_count: 2,
    };
    const repo = buildRepo([failingTask]);
    const recorder = buildRecorder();
    const ledger = buildLedger();
    const deliveryService = { deliver: jest.fn(), recordSystemNotice: jest.fn() };
    const dispatcher = jest.fn().mockRejectedValue(new Error('boom'));
    const service = new SchedulerService(repo, {
      runRecorder: recorder,
      proofLedger: ledger,
      deliveryService,
    });
    (asPartial(service)).dispatcher = dispatcher;

    await (asPartial(service)).tick();

    expect(repo.updateStatus).toHaveBeenCalledWith(
      'task-1',
      'paused',
      'auto-paused after 3 consecutive failures',
    );
    expect(ledger.appends.some((append) => (
      (append.title as string) === 'Scheduled run dead-lettered'
    ))).toBe(true);
    expect(ledger.appends.some((append) => (
      (append.title as string) === 'Scheduled task auto-paused by the failure breaker'
      && (append.metadata as Record<string, unknown>).brake === 'breaker'
    ))).toBe(true);
  });

  it('exposes dead-lettered runs for requeue decisions', async () => {
    const repo = buildRepo([], { 'task-1': activeTask });
    const recorder = buildRecorder();
    const ledger = buildLedger();
    const dispatcher = jest.fn().mockRejectedValue(new Error('boom'));
    const service = new SchedulerService(repo, { runRecorder: recorder, proofLedger: ledger });
    (asPartial(service)).dispatcher = dispatcher;

    const result = await service.manualTrigger('task-1');

    expect(result.ok).toBe(false);
    expect(recorder.completions[0]).toMatchObject({ status: 'failed', error: 'boom' });
    expect(ledger.appends.some((append) => (
      (append.title as string) === 'Scheduled run dead-lettered'
      && (append.metadata as Record<string, unknown>).brake === 'dead-letter'
    ))).toBe(true);
  });
});
