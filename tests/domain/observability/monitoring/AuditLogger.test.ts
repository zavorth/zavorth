import { AuditLogger } from '../../../../src/domain/observability/monitoring/AuditLogger.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('AuditLogger', () => {
  it('writes to the database and appends the tamper-evident audit trail', async () => {
    const run = jest.fn();
    const trailService = asPartial({
      append: jest.fn(),
      recordFailure: jest.fn(),
    });
    const logger = new AuditLogger({
      secureStorage: asPartial({
        encryptString: jest.fn((value: string | null) => value),
        encryptJson: jest.fn((value: unknown) => JSON.stringify(value)),
        decryptString: jest.fn(),
        decryptJson: jest.fn(),
      }),
      dbProvider: asPartial({
        getInstance: jest.fn().mockResolvedValue({
          run,
          all: jest.fn(),
        }),
      }),
      trailService,
    });

    await logger.logApprovalDecision(asPartial({
      task_id: 'task-approval-1',
      intent: 'ship',
      risk_level: 3,
      approval_status: 'pending',
      requires_approval: true,
      executor_used: 'external_executor',
      metadata: {
        operator_mode_gate: true,
      },
    }), 'approve', '42', {
      source: 'telegram',
    });

    expect(run).toHaveBeenCalled();
    expect(trailService.append).toHaveBeenCalledWith(
      expect.objectContaining({
        event_type: 'APPROVAL_DECISION',
        task_id: 'task-approval-1',
        user_id: '42',
        metadata: expect.objectContaining({
          action: 'approve',
          source: 'telegram',
        }),
      }),
    );
    expect(trailService.recordFailure).not.toHaveBeenCalled();
  });

  it('keeps the audit flow alive and records failure status when the chain append fails', async () => {
    const run = jest.fn();
    const trailService = asPartial({
      append: jest.fn(() => {
        throw new Error('append failed');
      }),
      recordFailure: jest.fn(),
    });
    const logger = new AuditLogger({
      secureStorage: asPartial({
        encryptString: jest.fn((value: string | null) => value),
        encryptJson: jest.fn((value: unknown) => JSON.stringify(value)),
        decryptString: jest.fn(),
        decryptJson: jest.fn(),
      }),
      dbProvider: asPartial({
        getInstance: jest.fn().mockResolvedValue({
          run,
          all: jest.fn(),
        }),
      }),
      trailService,
    });

    await expect(logger.logEvent({
      timestamp: '2026-04-03T22:10:00.000Z',
      event_type: 'SECURITY_BLOCK',
      task_id: 'task-1',
      user_id: '42',
      user_input: '',
      intent: null,
      plan_id: null,
      risk_level: 3,
      policy_decision: 'BLOCKED',
      policy_violations: 'forbidden',
      operational_mode: 'OPERATOR',
      executor: null,
      execution_success: false,
      execution_summary: 'blocked',
      metadata: {},
    })).resolves.toBeUndefined();

    expect(run).toHaveBeenCalled();
    expect(trailService.recordFailure).toHaveBeenCalledWith(expect.any(Error));
  });
});
