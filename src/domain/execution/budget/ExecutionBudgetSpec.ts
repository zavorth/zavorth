import { z } from 'zod';

/**
 * ExecutionBudgetSpec (Phase P7.b.1) — the lean, declarative budget value
 * object. One wall-clock allowance plus a mathematically capped number of
 * fixed-duration extensions: the anti-loop armor lives in the integers,
 * not in surveillance. Every bound has a global ceiling so no caller —
 * and no compromised agent — can negotiate an infinite or runaway budget.
 */

/** Global wall-clock ceiling: no execution budget may exceed 30 minutes. */
export const BUDGET_TIMEOUT_CEILING_MS = 30 * 60 * 1000;
/** Defensive absolute cap on extensions: no budget may allow more than 16. */
export const MAX_BUDGET_EXTENSIONS = 16;
/** Global ceiling for a single extension grant: at most 10 minutes each. */
export const EXTENSION_STEP_CEILING_MS = 10 * 60 * 1000;

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export const executionBudgetSpecSchema = z
  .object({
    /** Initial wall-clock allowance in milliseconds. */
    timeoutMs: z
      .number()
      .positive()
      .refine(
        (value: number) => Number.isFinite(value) && value <= BUDGET_TIMEOUT_CEILING_MS,
        `timeoutMs must be a positive finite number no greater than ${BUDGET_TIMEOUT_CEILING_MS}ms`,
      ),
    /** Absolute mathematical cap of granted extensions (0 = none allowed). */
    maxExtensions: z
      .number()
      .int()
      .min(0)
      .max(MAX_BUDGET_EXTENSIONS, `maxExtensions cannot exceed ${MAX_BUDGET_EXTENSIONS}`),
    /** Fixed duration of every granted extension in milliseconds. */
    extensionStepMs: z
      .number()
      .positive()
      .refine(
        (value: number) => Number.isFinite(value) && value <= EXTENSION_STEP_CEILING_MS,
        `extensionStepMs must be a positive finite number no greater than ${EXTENSION_STEP_CEILING_MS}ms`,
      ),
  })
  .strict();

export type ExecutionBudgetSpec = z.infer<typeof executionBudgetSpecSchema>;

/** Fail-closed parse: forbidden keys, unknown fields, infinite or runaway budgets all reject. */
export function parseExecutionBudgetSpec(input: unknown): ExecutionBudgetSpec | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return null;
    }
  }
  const result = executionBudgetSpecSchema.safeParse(input);
  return result.success ? result.data : null;
}
