import { SchedulerService } from '../../../../../src/domain/execution/application/services/SchedulerService.js';
import { type SchedulerBudgetGate, type SchedulerGuardrailState, type SchedulerProofLedger, type SchedulerGuardrailStore } from '../../../../../src/domain/execution/application/services/scheduler/SchedulerContracts.js';
import { ScheduledTaskImportService } from '../../../../../src/domain/execution/application/services/ScheduledTaskImportService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function buildRepo(activeTasks: Array<Record<string, unknown>>) {
  return asPartial({
    listActiveTasks: jest.fn().mockReturnValue(activeTasks),
    getTask: jest.fn().mockImplementation((id: string) => activeTasks.find(task => task.id === id) ?? null),
    listTasks: jest.fn().mockReturnValue(activeTasks),
    updateLastRun: jest.fn(),
    createTask: jest.fn(),
    updateStatus: jest.fn(),
    deleteTask: jest.fn(),
  });
}

function buildGuardrailStore(initial: Partial<SchedulerGuardrailState> = {}) {
  const saved: Array<SchedulerGuardrailState & { updatedAt: string }> = [];
  let state: SchedulerGuardrailState = {
    killSwitchActive: false,
    killSwitchReason: null,
    frozenScopes: [],
    ...initial,
  };
  const store: SchedulerGuardrailStore & { saved: typeof saved; currentState: () => SchedulerGuardrailState } = {
    load: () => ({ ...state }),
    save: next => {
      state = { ...next };
      saved.push(next);
    },
    saved,
    currentState: () => state,
  } as never;
  return store;
}

function buildLedger() {
  const appends: Array<Record<string, unknown>> = [];
  const ledger: SchedulerProofLedger & { appends: typeof appends } = {
    append: jest.fn().mockImplementation((input: Record<string, unknown>) => {
      appends.push(input);
      return { id: `proof-${appends.length}` };
    }),
    appends,
  } as never;
  return ledger;
}

function buildGate() {
  const gate: SchedulerBudgetGate = {
    evaluateResourceAccess: jest.fn().mockReturnValue({
      allowed: true,
      requiresApproval: false,
      reason: 'within budget',
      receiptId: 'gate-receipt-1',
    }),
  };
  return gate;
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
  risk_level: null,
  scope_tags: null,
};

describe('SchedulerService emergency guardrails', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-05T09:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('kill switch blocks every scheduled dispatch without failing a single task', async () => {
    const repo = buildRepo([activeTask]);
    const ledger = buildLedger();
    const dispatcher = jest.fn().mockResolvedValue({ summary: 'ok' });
    const service = new SchedulerService(repo, { proofLedger: ledger });
    (asPartial(service)).dispatcher = dispatcher;

    service.activateKillSwitch('incident review', 'mara');
    await (asPartial(service)).tick();
    await service.manualTrigger('task-1');

    expect(dispatcher).not.toHaveBeenCalled();
    // No task was failed or paused: the switch holds work, it does not punish it.
    expect(repo.updateLastRun).not.toHaveBeenCalled();
    expect(repo.updateStatus).not.toHaveBeenCalled();
    expect(ledger.appends.some(append => append.title === 'Scheduler kill switch activated')).toBe(true);

    service.clearKillSwitch('mara');
    await (asPartial(service)).tick();

    expect(dispatcher).toHaveBeenCalledTimes(1);
    expect(ledger.appends.some(append => append.title === 'Scheduler kill switch cleared')).toBe(true);
  });

  it('manual dispatch reports the kill switch honestly with its reason', async () => {
    const repo = buildRepo([activeTask]);
    const service = new SchedulerService(repo, {});
    (asPartial(service)).dispatcher = jest.fn().mockResolvedValue({ summary: 'ok' });

    service.activateKillSwitch('incident review');
    const result = await service.manualTrigger('task-1');

    expect(result.ok).toBe(false);
    expect(result.message).toContain('kill switch is active');
    expect(result.message).toContain('incident review');
  });

  it('kill switch survives restarts through the durable guardrail store', () => {
    const store = buildGuardrailStore();
    const first = new SchedulerService(buildRepo([]), { guardrailStore: store });
    first.activateKillSwitch('persisted');

    const second = new SchedulerService(buildRepo([]), { guardrailStore: store });

    expect(second.isKillSwitchActive()).toBe(true);
    expect(store.saved).toHaveLength(1);
  });

  it('freezes only the tasks carrying the scope tag', async () => {
    const tagged = { ...activeTask, id: 'task-tagged', scope_tags: JSON.stringify(['reports']) };
    const untagged = { ...activeTask, id: 'task-free' };
    const repo = buildRepo([tagged, untagged]);
    const ledger = buildLedger();
    const dispatcher = jest.fn().mockResolvedValue({ summary: 'ok' });
    const service = new SchedulerService(repo, { proofLedger: ledger });
    (asPartial(service)).dispatcher = dispatcher;

    service.freezeScope('reports', 'mara');
    await (asPartial(service)).tick();

    expect(dispatcher).toHaveBeenCalledTimes(1);
    expect(dispatcher).toHaveBeenCalledWith('run the nightly sweep', 'u1', expect.objectContaining({ id: 'task-free' }));
    expect(ledger.appends.some(append => append.title === 'Scheduler scope frozen')).toBe(true);

    service.unfreezeScope('reports', 'mara');
    await (asPartial(service)).tick();

    // Unfreezing releases the whole scope: both tasks dispatch on this tick.
    expect(dispatcher).toHaveBeenCalledTimes(3);
    expect(dispatcher).toHaveBeenCalledWith('run the nightly sweep', 'u1', expect.objectContaining({ id: 'task-tagged' }));
    expect(service.listFrozenScopes()).toEqual([]);
  });

  it('manual dispatch refuses a frozen scope with the tag that blocked it', async () => {
    const tagged = { ...activeTask, scope_tags: JSON.stringify(['reports']) };
    const repo = buildRepo([tagged]);
    const service = new SchedulerService(repo, {});
    (asPartial(service)).dispatcher = jest.fn().mockResolvedValue({ summary: 'ok' });

    service.freezeScope('reports');
    const result = await service.manualTrigger('task-1');

    expect(result.ok).toBe(false);
    expect(result.message).toContain("scope is frozen: reports");
  });

  it('notifies change listeners on every task mutation', async () => {
    const repo = buildRepo([]);
    repo.createTask = jest.fn();
    repo.updateStatus = jest.fn();
    repo.deleteTask = jest.fn();
    const service = new SchedulerService(repo, {});
    const changes: number[] = [];
    service.registerChangeListener(() => changes.push(changes.length));

    // create
    service.scheduleTask('mutating command', JSON.stringify({ kind: 'interval', intervalMs: 60_000 }), 'u1', {});
    expect(changes).toHaveLength(1);

    // pause
    (repo.getTask as ReturnType<typeof jest.fn>).mockReturnValue({
      id: 'task-1',
      command: 'mutating command',
      status: 'active',
    });
    service.pauseTask('task-1', 'test pause');
    expect(changes).toHaveLength(2);

    // resume
    service.resumeTask('task-1');
    expect(changes).toHaveLength(3);

    // remove
    (repo.getTask as ReturnType<typeof jest.fn>).mockReturnValue({
      id: 'task-1',
      command: 'mutating command',
      status: 'paused',
    });
    (repo.deleteTask as ReturnType<typeof jest.fn>).mockReturnValue(true);
    service.removeTask('task-1');
    expect(changes).toHaveLength(4);

    // disposer stops the listener
    const dispose = service.registerChangeListener(() => changes.push(99));
    dispose();
    expect(changes).toHaveLength(4);
  });

  it('drain waits for in-flight runs and reports the due backlog', async () => {
    const repo = buildRepo([activeTask]);
    const service = new SchedulerService(repo, {});
    (asPartial(service)).dispatcher = jest.fn().mockResolvedValue({ summary: 'ok' });

    const drained = await service.drain({ timeoutMs: 500 });

    expect(drained.timedOut).toBe(false);
    expect(drained.inFlight).toBe(0);
    expect(drained.dueTasks).toEqual([
      { id: 'task-1', name: 'Nightly sweep', nextRunAt: '2026-10-05T01:00:00.000Z' },
    ]);
    // Draining means no new dispatches: a manual trigger is refused meanwhile.
    const refused = await service.manualTrigger('task-1');
    expect(refused.ok).toBe(false);
    expect(refused.message).toContain('draining');

    service.stop();
    const afterStop = await service.manualTrigger('task-1');
    expect(afterStop.message).not.toContain('draining');
  });
});

describe('SchedulerService risk boundary', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-05T09:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('refuses to dispatch high risk without an approval envelope and pauses the task', async () => {
    const risky = { ...activeTask, risk_level: 'high' };
    const repo = buildRepo([risky]);
    const gate = buildGate();
    const ledger = buildLedger();
    const dispatcher = jest.fn();
    const service = new SchedulerService(repo, { budgetGate: gate, proofLedger: ledger });
    (asPartial(service)).dispatcher = dispatcher;

    await (asPartial(service)).tick();

    expect(dispatcher).not.toHaveBeenCalled();
    expect(gate.evaluateResourceAccess).not.toHaveBeenCalled();
    expect(repo.updateStatus).toHaveBeenCalledWith(
      'task-1',
      'paused',
      'risk boundary: high risk requires an approval envelope before dispatch',
    );
    expect(ledger.appends[0]).toMatchObject({ title: 'Scheduled task blocked by the resource budget gate' });
  });

  it('explicit risk reaches the budget gate; governed low risk still does', async () => {
    const risky = {
      ...activeTask,
      risk_level: 'critical',
      guardrail_json: JSON.stringify({
        autoPauseAfterConsecutiveFailures: 3,
        governedScheduledTask: governedEnvelope(),
      }),
    };
    const repo = buildRepo([risky]);
    const gate = buildGate();
    const dispatcher = jest.fn().mockResolvedValue({ summary: 'ok' });
    const service = new SchedulerService(repo, { budgetGate: gate });
    (asPartial(service)).dispatcher = dispatcher;

    await (asPartial(service)).tick();

    expect(dispatcher).toHaveBeenCalledTimes(1);
    expect(gate.evaluateResourceAccess).toHaveBeenCalledWith(expect.objectContaining({ riskLevel: 'critical' }));
  });

  it('imports high risk as paused pending approval instead of silently running it', async () => {
    const created: Array<Record<string, unknown>> = [];
    const importEngine = {
      scheduleTask: jest.fn().mockImplementation(async (_c: string, _s: string, _u: string, options: Record<string, unknown>) => {
        const task = { id: `task-${created.length + 1}`, ...options };
        created.push(task);
        return task;
      }),
      pauseTask: jest.fn().mockImplementation((id: string, reason?: string | null) => ({ id, reason })),
    };
    const service = new ScheduledTaskImportService({ engine: importEngine });

    const result = await service.importRoutineRecords({
      records: [
        {
          contractVersion: 'autonomy-routine/1',
          id: 'routine-1',
          name: 'Nightly report',
          taskDescription: 'Write the nightly report',
          schedule: JSON.stringify({ kind: 'interval', intervalMs: 3_600_000 }),
          scheduleType: 'interval',
          riskLevel: 'high',
          requiresApproval: true,
          scopeTags: ['reports'],
          enabled: true,
          frozen: false,
        },
      ],
      sourceLabel: 'runtime/cron',
    });

    expect(result.outcomes).toEqual([{ legacyId: 'routine-1', status: 'imported', taskId: 'task-1' }]);
    expect(created[0]).toMatchObject({ riskLevel: 'high', scopeTags: ['reports'] });
    expect(importEngine.pauseTask).toHaveBeenCalledWith('task-1', 'imported pending approval: enable after review');
  });
});

function governedEnvelope() {
  return {
    contractVersion: 'test',
    stage: 'checkpoint-3-persisted-scheduled-task-registration',
    registryStatus: 'active',
    approvalId: null,
    approvalExpiresAt: null,
    approvalVerificationReason: 'test',
    approvedScopeHash: 'hash',
    approvedScope: {
      intent: 'i',
      command: 'c',
      workspace: 'w',
      surface: 'cli',
      createdBy: 'u',
      allowedTools: [],
    },
    approvedBudget: {
      maxRuntimeMs: 1,
      maxTokens: 1,
      maxToolCalls: 1,
      maxNetworkRequests: 1,
      maxCommands: 1,
      maxMutations: 1,
      maxRetries: 1,
    },
    renewalPolicy: 'require_reapproval',
    receipts: [],
    persistedAt: 'now',
    executionGatewayRequired: true,
    noDirectToolDispatch: true,
  };
}
