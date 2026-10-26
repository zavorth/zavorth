import { createHash } from 'node:crypto';
import type { ScheduledTask } from '../../../../../../src/shared/infrastructure/storage/SchedulerRepository.js';
import {
  applyScheduleStagger,
  buildDefaultTaskBudget,
  buildTaskBudget,
  buildDefaultTaskGuardrails,
  buildTaskGuardrails,
  parseTaskBudget,
  parseTaskGuardrails,
  parseGovernedScheduledTaskMetadata,
  parseJsonObject,
  toBoundedNumber,
  extractErrorMessage,
  type SchedulerEngineLimits,
} from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerComputation.js';

const LIMITS: SchedulerEngineLimits = {
  maxConcurrentRuns: 2,
  maxTaskRuntimeMs: 600_000,
  maxTaskMemoryMb: 256,
  maxRetries: 2,
  backoffMs: 30_000,
  staggerMs: 15_000,
};

describe('applyScheduleStagger', () => {
  it('returns the target untouched when stagger is disabled', () => {
    const target = new Date('2026-10-04T09:00:00.000Z');
    expect(applyScheduleStagger(target, 'task-a', 0)).toBe(target);
  });

  it('derives the same offset from the task id on every call', () => {
    const target = new Date('2026-10-04T09:00:00.000Z');
    const first = applyScheduleStagger(target, 'task-a', 15_000);
    const second = applyScheduleStagger(target, 'task-a', 15_000);
    expect(first.toISOString()).toBe(second.toISOString());
  });

  it('keeps the offset inside the stagger window and never goes backwards', () => {
    const target = new Date('2026-10-04T09:00:00.000Z');
    const expectedOffset = Number.parseInt(
      createHash('sha256').update('task-a').digest('hex').slice(0, 8),
      16,
    ) % 15_000;

    for (const taskId of ['task-a', 'task-b', 'task-c', 'task-d']) {
      const staggered = applyScheduleStagger(target, taskId, 15_000);
      const delta = staggered.getTime() - target.getTime();
      expect(delta).toBeGreaterThanOrEqual(0);
      expect(delta).toBeLessThan(15_000);
    }
    expect(applyScheduleStagger(target, 'task-a', 15_000).getTime() - target.getTime()).toBe(expectedOffset);
  });
});

describe('buildDefaultTaskBudget', () => {
  it('projects engine limits into the budget contract', () => {
    expect(buildDefaultTaskBudget(LIMITS)).toMatchObject({
      maxRuntimeMs: 600_000,
      maxMemoryMb: 256,
      retries: 2,
      backoffMs: 30_000,
      maxConcurrentRuns: 2,
      maxPerTaskConcurrentRuns: 1,
    });
  });

  it('always ships a single heavy-only maintenance window', () => {
    const windows = buildDefaultTaskBudget(LIMITS).maintenanceWindows;
    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({ start: '04:00', end: '06:00', timezone: 'local', heavyTasksOnly: true });
  });
});

describe('buildTaskBudget', () => {
  it('falls back to the engine defaults for an absent budget', () => {
    expect(buildTaskBudget(null, LIMITS)).toEqual(buildDefaultTaskBudget(LIMITS));
  });

  it('clamps hostile values instead of trusting the caller', () => {
    const budget = buildTaskBudget(
      {
        maxRuntimeMs: 1,
        maxMemoryMb: 999_999,
        retries: 900,
        backoffMs: 1,
        maxConcurrentRuns: 500,
        maxPerTaskConcurrentRuns: 9,
      },
      LIMITS,
    );

    expect(budget.maxRuntimeMs).toBe(5_000);
    expect(budget.maxMemoryMb).toBe(4096);
    expect(budget.retries).toBe(5);
    expect(budget.backoffMs).toBe(1_000);
    expect(budget.maxConcurrentRuns).toBe(2);
    expect(budget.maxPerTaskConcurrentRuns).toBe(1);
  });

  it('keeps at most three maintenance windows', () => {
    const windows = Array.from({ length: 6 }, (_unused, index) => ({
      label: `w${index}`,
      start: '01:00',
      end: '02:00',
      timezone: 'local' as const,
      heavyTasksOnly: true,
    }));
    expect(buildTaskBudget({ maintenanceWindows: windows }, LIMITS).maintenanceWindows).toHaveLength(3);
  });
});

describe('buildDefaultTaskGuardrails', () => {
  it('seeds the idempotency key from command, schedule and owner', () => {
    expect(buildDefaultTaskGuardrails('run report', 'cron', 'u1')).toMatchObject({
      autoPauseAfterConsecutiveFailures: 3,
      idempotencyKeySeed: 'task:run report:cron:u1',
      pauseCreatesInboxNotice: true,
      governedScheduledTask: null,
    });
  });
});

describe('buildTaskGuardrails', () => {
  it('merges overrides over the defaults and keeps the governed envelope explicit', () => {
    const envelope = { contractVersion: 'v1' } as never;
    const guardrails = buildTaskGuardrails('cmd', 'sched', 'u1', { retries: 1 } as never, envelope);

    expect(guardrails.idempotencyKeySeed).toBe('task:cmd:sched:u1');
    expect(guardrails.governedScheduledTask).toBe(envelope);
  });

  it('clamps the auto-pause threshold to a sane window', () => {
    expect(buildTaskGuardrails('c', 's', 'u', { autoPauseAfterConsecutiveFailures: 0 } as never, null)
      .autoPauseAfterConsecutiveFailures).toBe(1);
    expect(buildTaskGuardrails('c', 's', 'u', { autoPauseAfterConsecutiveFailures: 999 } as never, null)
      .autoPauseAfterConsecutiveFailures).toBe(10);
  });

  it('treats an explicit false as the only way to skip the pause notice', () => {
    expect(buildTaskGuardrails('c', 's', 'u', null, null).pauseCreatesInboxNotice).toBe(true);
    expect(buildTaskGuardrails('c', 's', 'u', { pauseCreatesInboxNotice: false } as never, null)
      .pauseCreatesInboxNotice).toBe(false);
  });
});

describe('parseTaskBudget', () => {
  it('reads a JSON string payload', () => {
    const budget = parseTaskBudget(JSON.stringify({ maxRuntimeMs: 30_000 }), LIMITS);
    expect(budget.maxRuntimeMs).toBe(30_000);
    expect(budget.retries).toBe(LIMITS.maxRetries);
  });

  it('accepts an already-decoded object payload', () => {
    expect(parseTaskBudget({ maxRuntimeMs: 45_000 }, LIMITS).maxRuntimeMs).toBe(45_000);
  });

  it('falls back to defaults for malformed JSON instead of throwing', () => {
    expect(parseTaskBudget('{not json', LIMITS)).toEqual(buildDefaultTaskBudget(LIMITS));
  });

  it('normalizes maintenance window entries read from storage', () => {
    const budget = parseTaskBudget(
      { maintenanceWindows: [{ start: '07:00' }] },
      LIMITS,
    );
    expect(budget.maintenanceWindows[0]).toEqual({
      label: 'maintenance',
      start: '07:00',
      end: '06:00',
      timezone: 'local',
      heavyTasksOnly: true,
    });
  });

  it('repairs a stored window whose end is missing instead of collapsing it to zero length', () => {
    const [window] = parseTaskBudget({ maintenanceWindows: [{ start: '01:00' }] }, LIMITS).maintenanceWindows;
    expect(window.start).toBe('01:00');
    expect(window.end).toBe('06:00');
    expect(window.end > window.start).toBe(true);
  });
});

describe('parseTaskGuardrails', () => {
  it('parses scope tags out of a JSON string', () => {
    const guardrails = parseTaskGuardrails(
      { autoPauseAfterConsecutiveFailures: 5, pauseCreatesInboxNotice: false },
      'cmd',
      'sched',
      'u1',
    );
    expect(guardrails.autoPauseAfterConsecutiveFailures).toBe(5);
    expect(guardrails.pauseCreatesInboxNotice).toBe(false);
    expect(guardrails.idempotencyKeySeed).toBe('task:cmd:sched:u1');
  });

  it('keeps the seeded key stable for an empty payload', () => {
    expect(parseTaskGuardrails(null, 'cmd', 'sched', 'u1').idempotencyKeySeed).toBe('task:cmd:sched:u1');
  });
});

describe('parseGovernedScheduledTaskMetadata', () => {
  const valid = {
    contractVersion: 'v1',
    stage: 'checkpoint-3-persisted-scheduled-task-registration',
    approvedScopeHash: 'hash',
    approvedScope: {},
    approvedBudget: {},
  };

  it('accepts a complete envelope', () => {
    expect(parseGovernedScheduledTaskMetadata(valid)).toBe(valid as never);
  });

  it('rejects every incomplete shape that would otherwise bypass the risk gate', () => {
    expect(parseGovernedScheduledTaskMetadata(null)).toBeNull();
    expect(parseGovernedScheduledTaskMetadata('nope')).toBeNull();
    expect(parseGovernedScheduledTaskMetadata([])).toBeNull();
    expect(parseGovernedScheduledTaskMetadata({ ...valid, stage: 'wrong-stage' })).toBeNull();
    expect(parseGovernedScheduledTaskMetadata({ ...valid, approvedScopeHash: undefined })).toBeNull();
    expect(parseGovernedScheduledTaskMetadata({ ...valid, approvedScope: undefined })).toBeNull();
    expect(parseGovernedScheduledTaskMetadata({ ...valid, approvedBudget: undefined })).toBeNull();
  });
});

describe('parseJsonObject', () => {
  it('passes an object through and parses a JSON string', () => {
    const record = { a: 1 };
    expect(parseJsonObject(record)).toBe(record as never);
    expect(parseJsonObject('{"a":1}')).toEqual({ a: 1 });
  });

  it('returns an empty object for arrays, scalars and malformed input', () => {
    expect(parseJsonObject([1, 2])).toEqual({});
    expect(parseJsonObject(42)).toEqual({});
    expect(parseJsonObject('not-json')).toEqual({});
    expect(parseJsonObject(undefined)).toEqual({});
  });
});

describe('toBoundedNumber', () => {
  it('rounds and clamps into range', () => {
    expect(toBoundedNumber(10.6, 1, 0, 20)).toBe(11);
    expect(toBoundedNumber(-5, 1, 0, 20)).toBe(0);
    expect(toBoundedNumber(100, 1, 0, 20)).toBe(20);
  });

  it('uses the fallback for non-finite input', () => {
    expect(toBoundedNumber(undefined, 7, 0, 20)).toBe(7);
    expect(toBoundedNumber('abc', 7, 0, 20)).toBe(7);
    expect(toBoundedNumber(Number.NaN, 7, 0, 20)).toBe(7);
    expect(toBoundedNumber(Number.POSITIVE_INFINITY, 7, 0, 20)).toBe(7);
  });
});

describe('extractErrorMessage', () => {
  it('prefers the Error message and stringifies everything else', () => {
    expect(extractErrorMessage(new Error('boom'))).toBe('boom');
    expect(extractErrorMessage('plain')).toBe('plain');
    expect(extractErrorMessage(404)).toBe('404');
    expect(extractErrorMessage(null)).toBe('null');
  });
});

describe('SchedulerTaskStorageShape', () => {
  it('keeps the parsed guardrails aligned with the task it describes', () => {
    const task: Pick<ScheduledTask, 'guardrail_json'> = {
      guardrail_json: JSON.stringify({ autoPauseAfterConsecutiveFailures: 7 }),
    };
    expect(parseTaskGuardrails(task.guardrail_json, 'c', 's', 'u').autoPauseAfterConsecutiveFailures).toBe(7);
  });
});