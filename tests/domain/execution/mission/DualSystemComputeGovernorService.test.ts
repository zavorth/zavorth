import { DualSystemComputeGovernorService } from '../../../../src/domain/execution/mission/DualSystemComputeGovernorService.js';

describe('DualSystemComputeGovernorService', () => {
  let governor: DualSystemComputeGovernorService;

  beforeEach(() => {
    governor = new DualSystemComputeGovernorService();
  });

  it('classifies routine read-only tasks as system1_fast with minimal iterations', () => {
    const result = governor.assess({ objectiveText: 'List the files in the src folder' });
    expect(result.effort).toBe('system1_fast');
    expect(result.allocatedIterations).toBe(3);
  });

  it('classifies moderate verification tasks as system2_balanced', () => {
    const result = governor.assess({
      objectiveText: 'Run tests and validate the checkout refactor',
      filesInContext: 8,
    });
    expect(result.effort).toBe('system2_balanced');
    expect(result.allocatedIterations).toBe(50);
  });

  it('classifies destructive and financial missions as system2_deep', () => {
    const result = governor.assess({
      objectiveText: 'Delete all stale invoices and settle the payment batch',
      hasDestructiveToolIntent: true,
      hasFinancialIntent: true,
      filesInContext: 30,
    });
    expect(result.effort).toBe('system2_deep');
    expect(result.allocatedIterations).toBe(120);
    expect(result.score).toBeGreaterThanOrEqual(0.75);
  });

  it('respects an explicit operator override for deep verification', () => {
    const result = governor.assess({ explicitDeepFlag: true });
    expect(result.effort).toBe('system2_deep');
    expect(result.allocatedIterations).toBe(120);
    expect(result.score).toBe(1);
  });

  it('never runs fast path on destructive intent regardless of file context', () => {
    const result = governor.assess({
      objectiveText: 'read the config',
      hasDestructiveToolIntent: true,
    });
    expect(result.effort).not.toBe('system1_fast');
  });

  it('produces an auditable reason list aligned with the score', () => {
    const result = governor.assess({
      objectiveText: 'Verify the gateway',
      filesInContext: 12,
      recentToolFailures: 4,
    });
    expect(result.effort).toBe('system2_balanced');
    expect(result.reasons.join(' ')).toContain('verification');
    expect(result.reasons.join(' ')).toContain('recent tool failures');
  });
});
