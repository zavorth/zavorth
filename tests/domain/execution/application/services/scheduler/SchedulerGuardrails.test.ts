import type { ScheduledTask } from '../../../../../../src/shared/infrastructure/storage/SchedulerRepository.js';
import {
  evaluateRunGate,
  appendBrakeReceipt,
  isTaskScopeFrozen,
  type SchedulerRunGateDecision,
} from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerGuardrails.js';
import type {
  SchedulerBudgetGate,
  SchedulerProofLedger,
} from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerContracts.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function buildTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return asPartial({
    id: 'task-1',
    command: 'run report',
    schedule: JSON.stringify({ kind: 'interval', intervalMs: 3_600_000 }),
    guardrail_json: JSON.stringify({}),
    risk_level: null,
    scope_tags: '',
    ...overrides,
  });
}

function governedEnvelope(): Record<string, unknown> {
  return {
    contractVersion: 'v1',
    stage: 'checkpoint-3-persisted-scheduled-task-registration',
    approvedScopeHash: 'hash',
    approvedScope: {},
    approvedBudget: {},
  };
}

function buildGate(evaluation: {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
}): SchedulerBudgetGate {
  return asPartial({
    evaluateResourceAccess: jest.fn().mockReturnValue({
      ...evaluation,
      receiptId: 'receipt-1',
    }),
  });
}

describe('evaluateRunGate', () => {
  it('lets every task through when no budget gate is wired', () => {
    expect(evaluateRunGate(buildTask(), null)).toEqual({ blocked: false });
  });

  it('presents an unapproved task as medium risk to the shared coordinator', () => {
    const gate = buildGate({ allowed: true, requiresApproval: false, reason: 'ok' });
    evaluateRunGate(buildTask(), gate);

    expect(gate.evaluateResourceAccess).toHaveBeenCalledWith(expect.objectContaining({
      subjectId: 'scheduled-task:task-1',
      riskLevel: 'medium',
      dimension: 'shellCommands',
      amount: 1,
    }));
  });

  it('downgrades risk to low when a signed governed envelope is present', () => {
    const gate = buildGate({ allowed: true, requiresApproval: false, reason: 'ok' });
    evaluateRunGate(buildTask({ guardrail_json: JSON.stringify({ governedScheduledTask: governedEnvelope() }) }), gate);

    expect(gate.evaluateResourceAccess).toHaveBeenCalledWith(expect.objectContaining({ riskLevel: 'low' }));
  });

  it('lets an explicit risk_level win over both the governed and default vocabulary', () => {
    const governed = buildTask({
      risk_level: 'LOW',
      guardrail_json: JSON.stringify({ governedScheduledTask: governedEnvelope() }),
    });
    const gate = buildGate({ allowed: true, requiresApproval: false, reason: 'ok' });
    evaluateRunGate(governed, gate);

    expect(gate.evaluateResourceAccess).toHaveBeenCalledWith(expect.objectContaining({ riskLevel: 'low' }));
  });

  it.each(['high', 'critical'])('blocks %s risk that has no approval envelope, before spending budget', (riskLevel) => {
    const gate = buildGate({ allowed: true, requiresApproval: false, reason: 'ok' });
    const decision = evaluateRunGate(buildTask({ risk_level: riskLevel }), gate);

    expect(decision).toEqual({
      blocked: true,
      reason: `risk boundary: ${riskLevel} risk requires an approval envelope before dispatch`,
    });
    expect(gate.evaluateResourceAccess).not.toHaveBeenCalled();
  });

  it.each(['high', 'critical'])('admits %s risk once the envelope is signed', (riskLevel) => {
    const gate = buildGate({ allowed: true, requiresApproval: false, reason: 'ok' });
    const decision = evaluateRunGate(
      buildTask({ risk_level: riskLevel, guardrail_json: JSON.stringify({ governedScheduledTask: governedEnvelope() }) }),
      gate,
    );

    expect(decision).toEqual({ blocked: false });
  });

  it('blocks and reports the coordinator reason when approval is demanded', () => {
    const gate = buildGate({ allowed: false, requiresApproval: true, reason: 'daily budget exhausted' });
    const decision: SchedulerRunGateDecision = evaluateRunGate(buildTask(), gate);

    expect(decision).toEqual({ blocked: true, reason: 'budget boundary: daily budget exhausted' });
  });

  it('blocks when the coordinator allows the spend but still wants an approval', () => {
    const gate = buildGate({ allowed: true, requiresApproval: true, reason: 'operator sign-off' });
    expect(evaluateRunGate(buildTask(), gate)).toEqual({
      blocked: true,
      reason: 'budget boundary: operator sign-off',
    });
  });

  it('ignores an unrecognized risk_level instead of trusting it', () => {
    const gate = buildGate({ allowed: true, requiresApproval: false, reason: 'ok' });
    const decision = evaluateRunGate(buildTask({ risk_level: 'apocalyptic' }), gate);

    expect(decision).toEqual({ blocked: false });
    expect(gate.evaluateResourceAccess).toHaveBeenCalledWith(expect.objectContaining({ riskLevel: 'medium' }));
  });
});

describe('appendBrakeReceipt', () => {
  const receipt = {
    runId: 'run-1',
    title: 'Scheduled run dead-lettered',
    summary: 'run failed',
    status: 'failed' as const,
    riskLevel: 'low' as const,
    metadata: { brake: 'dead-letter' },
  };

  it('no-ops when no proof ledger is wired', () => {
    expect(() => appendBrakeReceipt(null, receipt)).not.toThrow();
  });

  it('stamps every brake as a scheduler-system artifact with no approval attached', () => {
    const ledger: SchedulerProofLedger & { append: ReturnType<typeof jest.fn> } = {
      append: jest.fn().mockReturnValue({ id: 'ledger-1' }),
    };
    appendBrakeReceipt(ledger, receipt);

    expect(ledger.append).toHaveBeenCalledWith({
      runId: 'run-1',
      kind: 'system',
      surface: 'scheduler',
      title: 'Scheduled run dead-lettered',
      summary: 'run failed',
      status: 'failed',
      riskLevel: 'low',
      approvalId: null,
      artifacts: [],
      source: 'scheduler-engine',
      metadata: { brake: 'dead-letter' },
    });
  });

  it('swallows a throwing ledger so a receipt can never take a run down', () => {
    const ledger = asPartial<SchedulerProofLedger>({ append: jest.fn(() => { throw new Error('ledger offline'); }) });
    expect(() => appendBrakeReceipt(ledger, receipt)).not.toThrow();
  });
});

describe('isTaskScopeFrozen', () => {
  it('is false when nothing is frozen', () => {
    expect(isTaskScopeFrozen(buildTask({ scope_tags: '["finance"]' }), [])).toBe(false);
  });

  it('is false when the task carries no scope tags', () => {
    expect(isTaskScopeFrozen(buildTask({ scope_tags: '' }), ['finance'])).toBe(false);
  });

  it('matches on any of the task scope tags', () => {
    const task = buildTask({ scope_tags: '["finance","personal"]' });
    expect(isTaskScopeFrozen(task, ['finance'])).toBe(true);
    expect(isTaskScopeFrozen(task, ['personal'])).toBe(true);
    expect(isTaskScopeFrozen(task, ['health'])).toBe(false);
  });

  it('tolerates a malformed scope_tags payload', () => {
    expect(isTaskScopeFrozen(buildTask({ scope_tags: 'not-json' }), ['finance'])).toBe(false);
  });
});