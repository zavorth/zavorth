import type { ScheduledTask } from '../../../../../../src/shared/infrastructure/storage/SchedulerRepository.js';
import {
  buildScheduledTask,
  mergeRuntimeMetadata,
  resolveTaskDetailsEdit,
  describeTaskRuntimeDescriptor,
  describeManualDryRun,
  type SchedulerRuntimeMetadataInput,
  type SchedulerTaskDetailsInput,
} from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerTaskLifecycle.js';
import type { SchedulerEngineLimits } from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerComputation.js';
import type { ScheduleParserResult } from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerContracts.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const LIMITS: SchedulerEngineLimits = {
  maxConcurrentRuns: 2,
  maxTaskRuntimeMs: 600_000,
  maxTaskMemoryMb: 256,
  maxRetries: 2,
  backoffMs: 30_000,
  staggerMs: 15_000,
};

const ENVELOPE = {
  contractVersion: 'v1',
  stage: 'checkpoint-3-persisted-scheduled-task-registration',
  approvedScopeHash: 'hash',
  approvedScope: {},
  approvedBudget: {},
};

const PARSED: ScheduleParserResult = {
  kind: 'interval',
  normalized: JSON.stringify({ kind: 'interval', intervalMs: 3_600_000 }),
  label: 'every hour',
};

function ports(overrides: {
  resolveNextRun?: () => Date | null;
  parseScheduleAsync?: (schedule: string) => Promise<ScheduleParserResult | null>;
} = {}) {
  return {
    resolveNextRun: overrides.resolveNextRun ?? (() => new Date('2026-10-04T10:00:00.000Z')),
    parseScheduleAsync: overrides.parseScheduleAsync ?? (async () => PARSED),
  };
}

function buildTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return asPartial({
    id: 'task-1',
    command: 'run report',
    schedule: PARSED.normalized,
    created_by: 'u1',
    status: 'active',
    budget_json: JSON.stringify({ maxRuntimeMs: 60_000, retries: 1 }),
    guardrail_json: JSON.stringify({ autoPauseAfterConsecutiveFailures: 4 }),
    consecutive_failures: 3,
    paused_reason: null,
    last_failure_at: '2026-10-04T08:00:00.000Z',
    ...overrides,
  });
}

describe('buildScheduledTask', () => {
  it('creates an idle active task with a computed next run', () => {
    const task = buildScheduledTask({
      command: 'run report',
      parsed: PARSED,
      userId: 'u1',
      options: {},
      nextRun: new Date('2026-10-04T10:00:00.000Z'),
      limits: LIMITS,
    });

    expect(task).toMatchObject({
      command: 'run report',
      schedule: PARSED.normalized,
      created_by: 'u1',
      status: 'active',
      last_status: 'idle',
      run_count: 0,
      failure_count: 0,
      consecutive_failures: 0,
      next_run: '2026-10-04T10:00:00.000Z',
      delivery: 'app',
    });
    expect(task.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('falls back to the command when no intent text is supplied', () => {
    const task = buildScheduledTask({
      command: 'run report',
      parsed: PARSED,
      userId: 'u1',
      options: { intentText: '   ' },
      nextRun: new Date('2026-10-04T10:00:00.000Z'),
      limits: LIMITS,
    });
    expect(task.intent_text).toBe('run report');
  });

  it('normalizes an unknown risk level to null instead of persisting it', () => {
    const task = buildScheduledTask({
      command: 'c',
      parsed: PARSED,
      userId: 'u1',
      options: { riskLevel: 'APOCALYPTIC' },
      nextRun: new Date('2026-10-04T10:00:00.000Z'),
      limits: LIMITS,
    });
    expect(task.risk_level).toBeNull();
  });

  it('accepts a valid risk level and serializes scope tags without duplicates', () => {
    const task = buildScheduledTask({
      command: 'c',
      parsed: PARSED,
      userId: 'u1',
      options: { riskLevel: 'HIGH', scopeTags: ['finance', 'finance', ' '] },
      nextRun: new Date('2026-10-04T10:00:00.000Z'),
      limits: LIMITS,
    });
    expect(task.risk_level).toBe('high');
    expect(task.scope_tags).toBe('["finance"]');
  });
});

describe('mergeRuntimeMetadata', () => {
  it('keeps stored budget fields the edit did not mention', () => {
    const merged = mergeRuntimeMetadata(buildTask(), { budget: { maxMemoryMb: 512 } } as SchedulerRuntimeMetadataInput, LIMITS);
    const budget = JSON.parse(merged.budgetJson);

    expect(budget.maxMemoryMb).toBe(512);
    expect(budget.maxRuntimeMs).toBe(60_000);
    expect(budget.retries).toBe(1);
  });

  it('keeps the stored governed envelope when the edit says nothing about it', () => {
    const task = buildTask({
      guardrail_json: JSON.stringify({ governedScheduledTask: ENVELOPE }),
    });
    const guardrails = JSON.parse(mergeRuntimeMetadata(task, {}, LIMITS).guardrailJson);
    expect(guardrails.governedScheduledTask).toEqual(ENVELOPE);
  });

  it('drops a stored envelope that is no longer a complete approval record', () => {
    const task = buildTask({
      guardrail_json: JSON.stringify({ governedScheduledTask: { contractVersion: 'v1' } }),
    });
    const guardrails = JSON.parse(mergeRuntimeMetadata(task, {}, LIMITS).guardrailJson);
    expect(guardrails.governedScheduledTask).toBeNull();
  });

  it('clears the governed envelope when the edit passes an explicit null', () => {
    const task = buildTask({
      guardrail_json: JSON.stringify({ governedScheduledTask: ENVELOPE }),
    });
    const guardrails = JSON.parse(
      mergeRuntimeMetadata(task, { governedScheduledTask: null }, LIMITS).guardrailJson,
    );
    expect(guardrails.governedScheduledTask).toBeNull();
  });

  it('preserves unrelated guardrail fields and the pause reason', () => {
    const merged = mergeRuntimeMetadata(
      buildTask(),
      { guardrails: { pauseCreatesInboxNotice: false }, pausedReason: 'operator' } as SchedulerRuntimeMetadataInput,
      LIMITS,
    );
    const guardrails = JSON.parse(merged.guardrailJson);

    expect(guardrails.autoPauseAfterConsecutiveFailures).toBe(4);
    expect(guardrails.pauseCreatesInboxNotice).toBe(false);
    expect(merged.pausedReason).toBe('operator');
  });
});

describe('resolveTaskDetailsEdit', () => {
  it('returns an empty patch when nothing meaningful was supplied', async () => {
    await expect(resolveTaskDetailsEdit(buildTask(), {} as SchedulerTaskDetailsInput, ports()))
      .resolves.toEqual({});
  });

  it('ignores blank and whitespace-only fields instead of clearing them', async () => {
    const details = await resolveTaskDetailsEdit(
      buildTask(),
      { command: '  ', intentText: '', delivery: '   ' } as SchedulerTaskDetailsInput,
      ports(),
    );
    expect(details).toEqual({});
  });

  it('lowercases the delivery channel', async () => {
    const details = await resolveTaskDetailsEdit(
      buildTask(),
      { delivery: ' Telegram ' } as SchedulerTaskDetailsInput,
      ports(),
    );
    expect(details.delivery).toBe('telegram');
  });

  it('re-resolves the schedule and recomputes the next run with the task id', async () => {
    const resolveNextRun = jest.fn().mockReturnValue(new Date('2026-10-05T10:00:00.000Z'));
    const details = await resolveTaskDetailsEdit(
      buildTask(),
      { schedule: 'every hour' } as SchedulerTaskDetailsInput,
      ports({ resolveNextRun, parseScheduleAsync: async () => PARSED }),
    );

    expect(details.schedule).toBe(PARSED.normalized);
    expect(details.nextRun).toBe('2026-10-05T10:00:00.000Z');
    expect(resolveNextRun).toHaveBeenCalledWith(PARSED.normalized, 'task-1');
  });

  it('surfaces a domain error when the schedule cannot be resolved', async () => {
    await expect(resolveTaskDetailsEdit(
      buildTask(),
      { schedule: 'sometime maybe' } as SchedulerTaskDetailsInput,
      ports({ parseScheduleAsync: async () => null }),
    )).rejects.toMatchObject({ code: 'SCHEDULED_TASK_SCHEDULE_INVALID' });
  });

  it('surfaces a domain error when the schedule has no future instant', async () => {
    await expect(resolveTaskDetailsEdit(
      buildTask(),
      { schedule: 'every hour' } as SchedulerTaskDetailsInput,
      ports({ resolveNextRun: () => null }),
    )).rejects.toMatchObject({ code: 'SCHEDULED_TASK_NEXT_RUN_UNRESOLVABLE' });
  });

  it('clears the delivery target only when the field is explicitly present', async () => {
    const cleared = await resolveTaskDetailsEdit(
      buildTask(),
      { deliveryTarget: '   ' } as SchedulerTaskDetailsInput,
      ports(),
    );
    expect(cleared.deliveryTarget).toBeUndefined();

    const untouched = await resolveTaskDetailsEdit(
      buildTask(),
      { command: 'new command' } as SchedulerTaskDetailsInput,
      ports(),
    );
    expect(untouched).not.toHaveProperty('deliveryTarget');
  });
});

describe('describeTaskRuntimeDescriptor', () => {
  it('reports budget, guardrails and the live auto-pause state together', () => {
    const descriptor = describeTaskRuntimeDescriptor(buildTask({ status: 'paused', paused_reason: 'manual' }), LIMITS);

    expect(descriptor.budget.maxRuntimeMs).toBe(60_000);
    expect(descriptor.guardrails.autoPauseAfterConsecutiveFailures).toBe(4);
    expect(descriptor.autoPause).toEqual({
      threshold: 4,
      consecutiveFailures: 3,
      paused: true,
      pausedReason: 'manual',
      lastFailureAt: '2026-10-04T08:00:00.000Z',
    });
  });

  it('survives a task with no stored budget or guardrails', () => {
    const descriptor = describeTaskRuntimeDescriptor(
      buildTask({ budget_json: 'not-json', guardrail_json: 'not-json' }),
      LIMITS,
    );

    expect(descriptor.budget.maxRuntimeMs).toBe(LIMITS.maxTaskRuntimeMs);
    expect(descriptor.guardrails.autoPauseAfterConsecutiveFailures).toBe(3);
  });
});

describe('describeManualDryRun', () => {
  it('previews the dispatch without executing it', () => {
    const task = buildTask({ delivery: 'telegram' });
    const message = describeManualDryRun(task, describeTaskRuntimeDescriptor(task, LIMITS));

    expect(message).toBe(
      'Dry-run: would dispatch "run report" with budget maxRuntimeMs=60000, retries=1, delivery=telegram.',
    );
  });

  it('truncates a long command so the receipt stays one line', () => {
    const task = buildTask({ command: 'x'.repeat(200) });
    const message = describeManualDryRun(task, describeTaskRuntimeDescriptor(task, LIMITS));
    expect(message).toContain(`"${'x'.repeat(80)}"`);
    expect(message).not.toContain('x'.repeat(81));
  });

  it('reports the default delivery when the task has none', () => {
    const task = buildTask({ delivery: null });
    expect(describeManualDryRun(task, describeTaskRuntimeDescriptor(task, LIMITS))).toContain('delivery=app');
  });
});