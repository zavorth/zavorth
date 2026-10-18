import {
  BUDGET_TIMEOUT_CEILING_MS,
  EXTENSION_STEP_CEILING_MS,
  MAX_BUDGET_EXTENSIONS,
  parseExecutionBudgetSpec,
} from '../../../../src/domain/execution/budget/ExecutionBudgetSpec.js';

const VALID: Record<string, unknown> = {
  timeoutMs: 120_000,
  maxExtensions: 2,
  extensionStepMs: 30_000,
};

describe('ExecutionBudgetSpec (P7.b.1 lean budget value object)', () => {
  it('parses a valid declarative budget', () => {
    const spec = parseExecutionBudgetSpec(VALID);
    expect(spec).not.toBeNull();
    expect(spec?.timeoutMs).toBe(120_000);
    expect(spec?.maxExtensions).toBe(2);
    expect(spec?.extensionStepMs).toBe(30_000);
    expect(BUDGET_TIMEOUT_CEILING_MS).toBe(30 * 60 * 1000);
    expect(MAX_BUDGET_EXTENSIONS).toBe(16);
    expect(EXTENSION_STEP_CEILING_MS).toBe(10 * 60 * 1000);
  });

  it('rejects infinite or non-positive timeouts fail-closed', () => {
    expect(parseExecutionBudgetSpec({ ...VALID, timeoutMs: 0 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, timeoutMs: -1 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, timeoutMs: Number.NaN })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, timeoutMs: Number.POSITIVE_INFINITY })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, timeoutMs: BUDGET_TIMEOUT_CEILING_MS + 1 })).toBeNull();
  });

  it('rejects runaway extension counts fail-closed', () => {
    expect(parseExecutionBudgetSpec({ ...VALID, maxExtensions: -1 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, maxExtensions: 1.5 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, maxExtensions: MAX_BUDGET_EXTENSIONS + 1 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, maxExtensions: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it('rejects non-positive or oversized extension steps fail-closed', () => {
    expect(parseExecutionBudgetSpec({ ...VALID, extensionStepMs: 0 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, extensionStepMs: -5 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, extensionStepMs: EXTENSION_STEP_CEILING_MS + 1 })).toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, extensionStepMs: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it('accepts maxExtensions = 0 (the strictest policy) but not below it', () => {
    expect(parseExecutionBudgetSpec({ ...VALID, maxExtensions: 0 })).not.toBeNull();
    expect(parseExecutionBudgetSpec({ ...VALID, maxExtensions: 0.5 })).toBeNull();
  });

  it('rejects unknown keys (strict schema) and prototype pollution', () => {
    expect(parseExecutionBudgetSpec({ ...VALID, surprise: 1 })).toBeNull();
    const hostile: unknown = JSON.parse(
      `{"timeoutMs":1000,"maxExtensions":1,"extensionStepMs":1000,"__proto__":{"polluted":true}}`,
    );
    expect(parseExecutionBudgetSpec(hostile)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects non-object inputs fail-closed', () => {
    expect(parseExecutionBudgetSpec('text')).toBeNull();
    expect(parseExecutionBudgetSpec(null)).toBeNull();
    expect(parseExecutionBudgetSpec([VALID])).toBeNull();
  });
});
