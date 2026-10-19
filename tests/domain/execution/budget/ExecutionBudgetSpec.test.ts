import {
  BUDGET_IDLE_TIMEOUT_CEILING_MS,
  BUDGET_MAX_WALL_CLOCK_CEILING_MS,
  parseExecutionBudgetSpec,
} from '../../../../src/domain/execution/budget/ExecutionBudgetSpec.js';

const VALID: Record<string, unknown> = { idleTimeoutMs: 60_000 };

describe('ExecutionBudgetSpec v2 (activity-driven zero-friction)', () => {
  it('parses the lean activity-driven budget — idle only, no wall-clock cap', () => {
    const spec = parseExecutionBudgetSpec(VALID);
    expect(spec).not.toBeNull();
    expect(spec?.idleTimeoutMs).toBe(60_000);
    expect(spec?.maxWallClockMs).toBeUndefined();
    expect(BUDGET_IDLE_TIMEOUT_CEILING_MS).toBe(30 * 60 * 1000);
    expect(BUDGET_MAX_WALL_CLOCK_CEILING_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('parses the opt-in absolute wall-clock guard for CI-like contexts', () => {
    const spec = parseExecutionBudgetSpec({ ...VALID, maxWallClockMs: 600_000 });
    expect(spec?.maxWallClockMs).toBe(600_000);
  });

  it('rejects runaway or non-integer idle budgets fail-closed', () => {
    expect(parseExecutionBudgetSpec({ ...VALID, idleTimeoutMs: 0 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, idleTimeoutMs: -1 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, idleTimeoutMs: 1.5 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, idleTimeoutMs: Number.NaN })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, idleTimeoutMs: Number.POSITIVE_INFINITY })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, idleTimeoutMs: BUDGET_IDLE_TIMEOUT_CEILING_MS + 1 })).toBeNull();
  });

  it('rejects runaway wall-clock guards fail-closed', () => {
    expect(parseExecutionBudgetSpec({ ...VALID, maxWallClockMs: 0 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, maxWallClockMs: -1 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, maxWallClockMs: BUDGET_MAX_WALL_CLOCK_CEILING_MS + 1 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, maxWallClockMs: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it('rejects unknown keys (strict schema) and prototype pollution', () => {
    expect(parseExecutionBudgetSpec({ ...VALID, surprise: 1 })).toBeNull();
    const hostile: unknown = JSON.parse(`{"idleTimeoutMs":1000,"__proto__":{"polluted":true}}`);
    expect(parseExecutionBudgetSpec(hostile)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects non-object inputs fail-closed', () => {
    expect(parseExecutionBudgetSpec('text')).toBeNull();
    expect(parseExecutionBudgetSpec(null)).toBeNull();
    expect(parseExecutionBudgetSpec([VALID])).toBeNull();
  });
});
