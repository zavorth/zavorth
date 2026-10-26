import {
  SemanticCodeModePolicy,
  CodeModeCandidateOperation,
} from '../../../src/shared/runtime/agent/tools/SemanticCodeModePolicy.js';

describe('SemanticCodeModePolicy', () => {
  let policy: SemanticCodeModePolicy;

  beforeEach(() => {
    policy = new SemanticCodeModePolicy();
  });

  it('returns shouldActivate false when operations list is empty', () => {
    const decision = policy.evaluate([]);

    expect(decision.shouldActivate).toBe(false);
    expect(decision.reason).toBe('No operations provided for evaluation');
    expect(decision.estimatedRoundtripsSaved).toBe(0);
    expect(decision.estimatedLatencySavingsMs).toBe(0);
    expect(decision.batchToolCount).toBe(0);
  });

  it('returns shouldActivate false when operation count is below default threshold of 2', () => {
    const operations: CodeModeCandidateOperation[] = [{ toolName: 'read_file' }];

    const decision = policy.evaluate(operations);

    expect(decision.shouldActivate).toBe(false);
    expect(decision.reason).toContain('below minimum threshold (2)');
    expect(decision.estimatedRoundtripsSaved).toBe(0);
    expect(decision.estimatedLatencySavingsMs).toBe(0);
    expect(decision.batchToolCount).toBe(1);
  });

  it('returns shouldActivate true when operation volume is at or above threshold', () => {
    const operations: CodeModeCandidateOperation[] = [
      { toolName: 'read_file' },
      { toolName: 'write_file' },
    ];

    const decision = policy.evaluate(operations);

    expect(decision.shouldActivate).toBe(true);
    expect(decision.batchToolCount).toBe(2);
    expect(decision.estimatedRoundtripsSaved).toBe(1);
    expect(decision.estimatedLatencySavingsMs).toBe(350);
    expect(decision.reason).toContain('saves 1 roundtrips (~350ms latency) across 2 operations');
  });

  it('correctly calculates economics for larger batch volume with chained dependencies', () => {
    const operations: CodeModeCandidateOperation[] = [
      { toolName: 'read_file' },
      { toolName: 'parse_ast', dependsOnPrevious: true },
      { toolName: 'lint_rules', dependsOnPrevious: true },
      { toolName: 'apply_fix', dependsOnPrevious: true },
    ];

    const decision = policy.evaluate(operations);

    expect(decision.shouldActivate).toBe(true);
    expect(decision.batchToolCount).toBe(4);
    expect(decision.estimatedRoundtripsSaved).toBe(3);
    expect(decision.estimatedLatencySavingsMs).toBe(1050);
    expect(decision.reason).toContain('3 sequential data dependency link(s)');
  });

  it('rejects batching if any operation is in disallowedBatchTools', () => {
    const operations: CodeModeCandidateOperation[] = [
      { toolName: 'read_file' },
      { toolName: 'reboot_host' },
    ];

    const decision = policy.evaluate(operations, {
      disallowedBatchTools: ['reboot_host'],
    });

    expect(decision.shouldActivate).toBe(false);
    expect(decision.reason).toContain("Disallowed batch tool present: 'reboot_host'");
  });

  it('respects custom minOperationsForBatch and custom networkRoundtripPenaltyMs', () => {
    const operations: CodeModeCandidateOperation[] = [
      { toolName: 'op1' },
      { toolName: 'op2' },
      { toolName: 'op3' },
    ];

    // With minOperationsForBatch = 4, 3 operations should not activate
    const rejectedDecision = policy.evaluate(operations, {
      minOperationsForBatch: 4,
      networkRoundtripPenaltyMs: 500,
    });
    expect(rejectedDecision.shouldActivate).toBe(false);

    // With minOperationsForBatch = 3 and penalty = 500ms
    const acceptedDecision = policy.evaluate(operations, {
      minOperationsForBatch: 3,
      networkRoundtripPenaltyMs: 500,
    });
    expect(acceptedDecision.shouldActivate).toBe(true);
    expect(acceptedDecision.estimatedRoundtripsSaved).toBe(2);
    expect(acceptedDecision.estimatedLatencySavingsMs).toBe(1000);
  });
});
