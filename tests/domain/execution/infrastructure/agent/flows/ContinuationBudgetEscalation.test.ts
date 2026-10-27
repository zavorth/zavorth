import {
  escalateContinuationBudget,
} from '../../../../../../src/domain/execution/infrastructure/agent/flows/AgentRunNativeToolLoopService.js';

describe('escalateContinuationBudget', () => {
  it('doubles a declared budget so the continuation can finish what the cut interrupted', () => {
    expect(escalateContinuationBudget(1600)).toBe(3200);
    expect(escalateContinuationBudget(4000)).toBe(8000);
  });

  it('gives an undeclared budget a concrete floor', () => {
    expect(escalateContinuationBudget(undefined)).toBe(4096);
    expect(escalateContinuationBudget(0)).toBe(4096);
    expect(escalateContinuationBudget(Number.NaN)).toBe(4096);
  });

  it('caps the escalation so one continuation is never an unbounded spend', () => {
    expect(escalateContinuationBudget(12_000)).toBe(16_384);
    expect(escalateContinuationBudget(Number.MAX_SAFE_INTEGER)).toBe(16_384);
  });
});
