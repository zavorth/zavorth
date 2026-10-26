import type { ScheduledTask } from '../../../../../../src/shared/infrastructure/storage/SchedulerRepository.js';
import {
  executeScheduledTickRun,
  executeManualRun,
  recordBlockedScheduledRun,
  recordBlockedManualRun,
  describeManualGuardrailBlock,
  resolveDeliveryStatus,
  deliverRunWebhook,
  runWithTimeout,
  hasPrefix,
  type SchedulerRunExecutorPorts,
  type SchedulerRunFacts,
  type SchedulerRunSlots,
} from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerRunExecutor.js';
import { SchedulerRunTimeoutError } from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerErrors.js';
import type {
  SchedulerTaskRuntimeDescriptor,
} from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerContracts.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const FACTS: SchedulerRunFacts = {
  now: new Date('2026-10-04T09:00:00.000Z'),
  nextRun: '2026-10-04T10:00:00.000Z',
  currentRunCount: 7,
  telegramChannel: 'telegram',
};

function buildTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return asPartial({
    id: 'task-1',
    command: 'run report',
    intent_text: 'daily report',
    created_by: 'u1',
    delivery: 'app',
    delivery_target: null,
    failure_count: 0,
    consecutive_failures: 0,
    ...overrides,
  });
}

function buildRuntime(overrides: Partial<SchedulerTaskRuntimeDescriptor> = {}): SchedulerTaskRuntimeDescriptor {
  return {
    budget: {
      maxRuntimeMs: 60_000,
      maxMemoryMb: 256,
      retries: 2,
      backoffMs: 30_000,
      maxConcurrentRuns: 2,
      maxPerTaskConcurrentRuns: 1,
      maintenanceWindows: [],
    },
    guardrails: {
      autoPauseAfterConsecutiveFailures: 3,
      idempotencyKeySeed: 'seed',
      outboxTtlMs: 1000,
      outboxMaxBytes: 1000,
      pauseCreatesInboxNotice: true,
    },
    autoPause: {
      threshold: 3,
      consecutiveFailures: 0,
      paused: false,
      pausedReason: null,
      lastFailureAt: null,
    },
    ...overrides,
  };
}

type Brake = { title: string; summary: string; status: string; riskLevel: string; brake: string; runStatus: string };

type Harness = {
  ports: SchedulerRunExecutorPorts;
  slots: SchedulerRunSlots;
  recorder: { recordRunStart: jest.Mock; completeRun: jest.Mock };
  repo: { updateLastRun: jest.Mock; updateStatus: jest.Mock };
  receipts: Array<Brake>;
  changed: () => number;
  notices: () => Array<Record<string, unknown>>;
};

function buildHarness(input: {
  dispatcher: (command: string, userId: string, task?: ScheduledTask) => Promise<unknown>;
  runtime?: SchedulerTaskRuntimeDescriptor;
  gate?: { blocked: false } | { blocked: true; reason: string };
  deliveryService?: Record<string, unknown> | null;
  recorder?: { recordRunStart: jest.Mock; completeRun: jest.Mock } | null;
  slots?: SchedulerRunSlots;
} ): Harness {
  const recorder = input.recorder === undefined
    ? { recordRunStart: jest.fn(() => 'run-1'), completeRun: jest.fn() }
    : input.recorder;
  const repo = { updateLastRun: jest.fn(), updateStatus: jest.fn() };
  const receipts: Array<Brake> = [];
  const notices: Array<Record<string, unknown>> = [];
  const deliveryService = input.deliveryService === undefined ? null : input.deliveryService;
  let changeCount = 0;

  const ports = {
    repo,
    runRecorder: recorder as never,
    deliveryService: deliveryService
      ? { ...deliveryService, recordSystemNotice: jest.fn((entry: Record<string, unknown>) => { notices.push(entry); }) }
      : null,
    proofLedger: null,
    resolveDispatcher: () => input.dispatcher as never,
    evaluateRunGate: () => input.gate ?? { blocked: false },
    appendBrakeReceipt: (entry: { title: string; summary: string; status: string; riskLevel: string; metadata?: Record<string, unknown> }) => {
      receipts.push({
        title: entry.title,
        summary: entry.summary,
        status: entry.status,
        riskLevel: entry.riskLevel,
        brake: String(entry.metadata?.brake ?? ''),
        runStatus: String(entry.metadata?.runStatus ?? ''),
      });
    },
    describeTaskRuntime: () => input.runtime ?? buildRuntime(),
    notifyChanged: () => { changeCount += 1; },
  } as unknown as SchedulerRunExecutorPorts;

  return {
    ports,
    slots: input.slots ?? { runningCount: 0, runningTaskIds: new Set<string>() },
    recorder: recorder as never,
    repo,
    receipts,
    changed: () => changeCount,
    notices: () => notices,
  };
}

describe('runWithTimeout', () => {
  it('resolves when the promise beats the budget', async () => {
    await expect(runWithTimeout(Promise.resolve('fast'), 5_000)).resolves.toBe('fast');
  });

  it('rejects with the typed timeout once the budget is spent', async () => {
    jest.useFakeTimers();
    try {
      const pending = runWithTimeout(new Promise(() => undefined), 5_000);
      jest.advanceTimersByTime(5_001);
      await expect(pending).rejects.toBeInstanceOf(SchedulerRunTimeoutError);
    } finally {
      jest.useRealTimers();
    }
  });

  it('propagates the original rejection instead of masking it as a timeout', async () => {
    await expect(runWithTimeout(Promise.reject(new Error('boom')), 5_000)).rejects.toThrow('boom');
  });
});

describe('hasPrefix', () => {
  it('matches case-insensitive prefixes only when the prefix is shorter', () => {
    expect(hasPrefix('abcdef', 'abc')).toBe(true);
    expect(hasPrefix('abc', 'abcdef')).toBe(false);
    expect(hasPrefix('abcdef', '')).toBe(true);
    expect(hasPrefix('', 'a')).toBe(false);
    expect(hasPrefix('abcdef', 'xyz')).toBe(false);
  });
});

describe('resolveDeliveryStatus', () => {
  it('skips a task with no delivery configured', () => {
    expect(resolveDeliveryStatus(buildTask({ delivery: null }), 'summary', null, 'telegram')).toBe('skipped');
  });

  it('treats the dispatcher-owned telegram channel as always delivered', () => {
    expect(resolveDeliveryStatus(buildTask({ delivery: 'TELEGRAM' }), null, null, 'telegram')).toBe('delivered');
  });

  it('skips an envelope delivery when no delivery service is wired', () => {
    expect(resolveDeliveryStatus(buildTask({ delivery: 'email' }), 'summary', null, 'telegram')).toBe('skipped');
  });

  it('marks an envelope delivered only once a summary exists', () => {
    const deliveryService = asPartial<{ deliver: unknown }>({ deliver: jest.fn() });
    expect(resolveDeliveryStatus(buildTask({ delivery: 'email' }), null, deliveryService, 'telegram')).toBe('skipped');
    expect(resolveDeliveryStatus(buildTask({ delivery: 'email' }), 'summary', deliveryService, 'telegram')).toBe('delivered');
  });
});

describe('executeScheduledTickRun', () => {
  it('records success, links the session and persists the run bookkeeping', async () => {
    const harness = buildHarness({ dispatcher: jest.fn().mockResolvedValue({ summary: 'done', sessionId: 'sess-9' }) });

    await executeScheduledTickRun(harness.ports, harness.slots, buildTask(), FACTS);

    expect(harness.recorder.recordRunStart).toHaveBeenCalledWith({
      taskId: 'task-1',
      startedAt: FACTS.now.toISOString(),
    });
    expect(harness.recorder.completeRun).toHaveBeenCalledWith('run-1', expect.objectContaining({
      status: 'success',
      sessionId: 'sess-9',
      output: 'done',
      error: null,
    }));
    expect(harness.repo.updateLastRun).toHaveBeenCalledWith('task-1', expect.objectContaining({
      lastStatus: 'completed',
      lastError: null,
      lastResult: 'done',
      runCount: 7,
      consecutiveFailures: 0,
      nextRun: FACTS.nextRun,
    }));
    expect(harness.slots).toEqual({ runningCount: 0, runningTaskIds: new Set() });
  });

  it('delivers through the delivery service for an envelope delivery', async () => {
    const deliver = jest.fn();
    const harness = buildHarness({
      dispatcher: jest.fn().mockResolvedValue({ summary: 'done' }),
      deliveryService: { deliver },
    });

    await executeScheduledTickRun(harness.ports, harness.slots, buildTask({ delivery: 'email' }), FACTS);

    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ id: 'task-1' }), 'done');
  });

  it('never double-delivers a task owned by the dispatcher channel', async () => {
    const deliver = jest.fn();
    const harness = buildHarness({
      dispatcher: jest.fn().mockResolvedValue({ summary: 'done' }),
      deliveryService: { deliver },
    });

    await executeScheduledTickRun(harness.ports, harness.slots, buildTask({ delivery: 'telegram' }), FACTS);

    expect(deliver).not.toHaveBeenCalled();
  });

  it('counts the run while it is in flight and releases the slot afterwards', async () => {
    let observed: { runningCount: number; heldTask: boolean } | null = null;
    const slots = { runningCount: 0, runningTaskIds: new Set<string>() };
    const harness = buildHarness({
      dispatcher: jest.fn().mockImplementation(async () => {
        observed = { runningCount: slots.runningCount, heldTask: slots.runningTaskIds.has('task-1') };
        return { summary: 'done' };
      }),
      slots,
    });

    await executeScheduledTickRun(harness.ports, slots, buildTask(), FACTS);

    expect(observed).toEqual({ runningCount: 1, heldTask: true });
    expect(slots.runningCount).toBe(0);
    expect(slots.runningTaskIds.has('task-1')).toBe(false);
  });

  it('dead-letters a failure, bumps the counters and leaves the breaker off below threshold', async () => {
    const harness = buildHarness({
      dispatcher: jest.fn().mockRejectedValue(new Error('boom')),
      runtime: buildRuntime({ guardrails: { ...buildRuntime().guardrails, autoPauseAfterConsecutiveFailures: 3 } }),
    });

    await executeScheduledTickRun(harness.ports, harness.slots, buildTask(), FACTS);

    expect(harness.recorder.completeRun).toHaveBeenCalledWith('run-1', expect.objectContaining({
      status: 'failed',
      error: 'boom',
      deliveryStatus: 'skipped',
    }));
    expect(harness.repo.updateLastRun).toHaveBeenCalledWith('task-1', expect.objectContaining({
      lastStatus: 'failed',
      lastError: 'boom',
      failureCount: 1,
      consecutiveFailures: 1,
    }));
    expect(harness.receipts[0]).toMatchObject({ brake: 'dead-letter', runStatus: 'failed' });
    expect(harness.repo.updateStatus).not.toHaveBeenCalled();
  });

  it('reports a budget timeout as timed_out, distinct from an ordinary failure', async () => {
    const harness = buildHarness({ dispatcher: jest.fn().mockRejectedValue(new SchedulerRunTimeoutError(60_000)) });

    await executeScheduledTickRun(harness.ports, harness.slots, buildTask(), FACTS);

    expect(harness.recorder.completeRun).toHaveBeenCalledWith('run-1', expect.objectContaining({ status: 'timed_out' }));
    expect(harness.receipts[0]).toMatchObject({ brake: 'dead-letter', runStatus: 'timed_out' });
  });

  it('normalizes a thrown non-Error into a readable failure', async () => {
    const harness = buildHarness({ dispatcher: jest.fn().mockRejectedValue('plain string') });

    await executeScheduledTickRun(harness.ports, harness.slots, buildTask(), FACTS);

    expect(harness.recorder.completeRun).toHaveBeenCalledWith('run-1', expect.objectContaining({ error: 'plain string' }));
  });

  it('trips the breaker, pauses the task and notifies once the threshold is reached', async () => {
    const harness = buildHarness({
      dispatcher: jest.fn().mockRejectedValue(new Error('boom')),
      runtime: buildRuntime({ guardrails: { ...buildRuntime().guardrails, autoPauseAfterConsecutiveFailures: 2 } }),
      deliveryService: { deliver: jest.fn() },
    });

    await executeScheduledTickRun(harness.ports, harness.slots, buildTask({ consecutive_failures: 1 }), FACTS);

    expect(harness.repo.updateStatus).toHaveBeenCalledWith('task-1', 'paused', expect.stringContaining('auto-paused after 2'));
    expect(harness.notices()).toHaveLength(1);
    expect(harness.receipts.map((entry) => entry.brake)).toEqual(['dead-letter', 'breaker']);
  });

  it('keeps the slot consistent even when the dispatcher throws synchronously', async () => {
    const slots = { runningCount: 0, runningTaskIds: new Set<string>() };
    const harness = buildHarness({
      dispatcher: jest.fn().mockImplementation(() => { throw new Error('sync boom'); }),
      slots,
    });

    await executeScheduledTickRun(harness.ports, slots, buildTask(), FACTS);

    expect(slots.runningCount).toBe(0);
    expect(slots.runningTaskIds.size).toBe(0);
  });

  it('still records the run when no recorder is wired', async () => {
    const harness = buildHarness({
      dispatcher: jest.fn().mockResolvedValue({ summary: 'done' }),
      recorder: null,
    });

    await expect(executeScheduledTickRun(harness.ports, harness.slots, buildTask(), FACTS)).resolves.toBeUndefined();
    expect(harness.repo.updateLastRun).toHaveBeenCalled();
  });

  it('never drops a failure to at least one, even with no ledger and no recorder', async () => {
    const harness = buildHarness({ dispatcher: jest.fn().mockRejectedValue(new Error('boom')), recorder: null });

    await expect(executeScheduledTickRun(harness.ports, harness.slots, buildTask(), FACTS)).resolves.toBeUndefined();
    expect(harness.repo.updateLastRun).toHaveBeenCalledWith('task-1', expect.objectContaining({ lastStatus: 'failed' }));
  });
});

describe('executeManualRun', () => {
  it('reports the summary back to the caller and notifies the change surface', async () => {
    const harness = buildHarness({ dispatcher: jest.fn().mockResolvedValue({ summary: 'manual done', sessionId: 's1' }) });

    await expect(executeManualRun(harness.ports, harness.slots, buildTask(), 'telegram')).resolves.toEqual({
      ok: true,
      message: 'manual done',
      runId: 'run-1',
      sessionId: 's1',
    });
    expect(harness.changed()).toBe(1);
  });

  it('falls back to a fixed message when the dispatcher returns nothing', async () => {
    const harness = buildHarness({ dispatcher: jest.fn().mockResolvedValue(undefined) });

    const outcome = await executeManualRun(harness.ports, harness.slots, buildTask(), 'telegram');

    expect(outcome.message).toBe('Task executed successfully');
    expect(outcome.sessionId).toBeNull();
  });

  it('reports a failure without pausing the task or touching last-run bookkeeping', async () => {
    const harness = buildHarness({ dispatcher: jest.fn().mockRejectedValue(new Error('manual boom')) });

    await expect(executeManualRun(harness.ports, harness.slots, buildTask(), 'telegram')).resolves.toEqual({
      ok: false,
      message: 'manual boom',
      runId: 'run-1',
      sessionId: null,
    });
    expect(harness.repo.updateStatus).not.toHaveBeenCalled();
    expect(harness.repo.updateLastRun).not.toHaveBeenCalled();
    expect(harness.receipts[0]).toMatchObject({ brake: 'dead-letter', runStatus: 'failed' });
    expect(harness.changed()).toBe(0);
  });

  it('labels a budget timeout distinctly on the manual path too', async () => {
    const harness = buildHarness({ dispatcher: jest.fn().mockRejectedValue(new SchedulerRunTimeoutError(60_000)) });

    const outcome = await executeManualRun(harness.ports, harness.slots, buildTask(), 'telegram');

    expect(outcome.ok).toBe(false);
    expect(harness.recorder.completeRun).toHaveBeenCalledWith('run-1', expect.objectContaining({ status: 'timed_out' }));
    expect(harness.receipts[0]).toMatchObject({ runStatus: 'timed_out' });
  });

  it('releases the slot after a manual failure', async () => {
    const slots = { runningCount: 0, runningTaskIds: new Set<string>() };
    const harness = buildHarness({ dispatcher: jest.fn().mockRejectedValue(new Error('boom')), slots });

    await executeManualRun(harness.ports, slots, buildTask(), 'telegram');

    expect(slots.runningCount).toBe(0);
    expect(slots.runningTaskIds.size).toBe(0);
  });
});

describe('recordBlockedScheduledRun', () => {
  it('records, pauses and receipts the block, then returns nothing to the caller', () => {
    const harness = buildHarness({ dispatcher: jest.fn() });

    expect(recordBlockedScheduledRun(harness.ports, buildTask(), FACTS, 'budget boundary: exhausted')).toBeUndefined();

    expect(harness.recorder.completeRun).toHaveBeenCalledWith('run-1', expect.objectContaining({
      status: 'failed',
      error: 'budget boundary: exhausted',
    }));
    expect(harness.repo.updateStatus).toHaveBeenCalledWith('task-1', 'paused', 'budget boundary: exhausted');
    expect(harness.receipts[0]).toMatchObject({
      brake: 'budget-boundary',
      status: 'failed',
      riskLevel: 'medium',
    });
  });

  it('survives a missing recorder', () => {
    const harness = buildHarness({ dispatcher: jest.fn(), recorder: null });
    expect(() => recordBlockedScheduledRun(harness.ports, buildTask(), FACTS, 'reason')).not.toThrow();
  });
});

describe('recordBlockedManualRun', () => {
  it('records the refusal and keeps the task running', () => {
    const harness = buildHarness({ dispatcher: jest.fn() });

    expect(recordBlockedManualRun(harness.ports, buildTask(), 'budget boundary: exhausted')).toBe('run-1');

    expect(harness.repo.updateStatus).not.toHaveBeenCalled();
    expect(harness.repo.updateLastRun).not.toHaveBeenCalled();
    expect(harness.receipts[0]).toMatchObject({ brake: 'budget-boundary' });
    expect(String(harness.receipts[0].summary)).toContain('refused');
  });

  it('reports no run id when nothing is recording runs', () => {
    const harness = buildHarness({ dispatcher: jest.fn(), recorder: null });
    expect(recordBlockedManualRun(harness.ports, buildTask(), 'reason')).toBeNull();
  });
});

describe('deliverRunWebhook', () => {
  const baseRecord = {
    id: 'run-1',
    taskId: 'task-1',
    status: 'success' as const,
    startedAt: FACTS.now.toISOString(),
    completedAt: FACTS.now.toISOString(),
    durationMs: 10,
    sessionId: null,
    deliveryStatus: 'delivered' as const,
    retryAttempt: 0,
    output: 'done',
    error: null,
  };

  it('keeps the existing status for a non-webhook delivery', async () => {
    await expect(deliverRunWebhook(buildTask({ delivery: 'telegram' }), baseRecord)).resolves.toBe('delivered');
    await expect(deliverRunWebhook(buildTask({ delivery: 'email' }), baseRecord)).resolves.toBe('delivered');
  });

  it('keeps the existing status for a webhook with no target URL', async () => {
    await expect(deliverRunWebhook(buildTask({ delivery: 'webhook', delivery_target: null }), baseRecord))
      .resolves.toBe('delivered');
  });

  it('keeps the existing status for a non-http webhook target', async () => {
    await expect(deliverRunWebhook(
      buildTask({ delivery: 'webhook', delivery_target: 'ftp://host/hook' }),
      baseRecord,
    )).resolves.toBe('delivered');
  });
});

describe('describeManualGuardrailBlock', () => {
  const guardrails = { killSwitchActive: false, killSwitchReason: null, frozenScopes: [] as string[] };
  const notFrozen = () => false;
  const scopeTags = () => ['finance'];

  it('allows the dispatch when no brake is engaged', () => {
    expect(describeManualGuardrailBlock(buildTask(), guardrails, notFrozen, scopeTags)).toBeNull();
  });

  it('names the operator reason when the kill switch is active', () => {
    expect(describeManualGuardrailBlock(
      buildTask(),
      { ...guardrails, killSwitchActive: true, killSwitchReason: 'incident 42' },
      notFrozen,
      scopeTags,
    )).toBe('Scheduler kill switch is active: incident 42. Clear it before dispatching.');
  });

  it('survives an active kill switch with no recorded reason', () => {
    expect(describeManualGuardrailBlock(buildTask(), { ...guardrails, killSwitchActive: true }, notFrozen, scopeTags))
      .toBe('Scheduler kill switch is active. Clear it before dispatching.');
  });

  it('names the frozen scope tag that brakes the task', () => {
    expect(describeManualGuardrailBlock(buildTask(), { ...guardrails, frozenScopes: ['finance'] }, () => true, scopeTags))
      .toBe('Task scope is frozen: finance. Unfreeze the scope before dispatching.');
  });
});