import { z } from 'zod';

/**
 * ExecutionBudgetSpec v2 (Phase P7.b revised — activity-driven zero-friction).
 *
 * The ONLY automatic cut is SILENCE: a delegated process that emits nothing
 * on stdout/stderr for longer than idleTimeoutMs is a zombie and gets
 * killed. A process that keeps producing output — or visibly burning CPU —
 * runs until it CONCLUDES, no matter how long that takes: an overnight
 * migration is as legitimate as a two-second status check.
 *
 * `maxWallClockMs` is an OPT-IN absolute guard for contexts with a hard
 * external deadline (CI, scheduled runs); when absent, there is no total
 * time cap. Money and token ceilings remain with the GrantKernel — caps
 * live where they are real, never as magic minute counters.
 */

/** Ceiling for the stall detector: silent for 30+ minutes is dead by any standard. */
export const BUDGET_IDLE_TIMEOUT_CEILING_MS = 30 * 60 * 1000;
/** Ceiling for the opt-in absolute wall-clock guard: one full day. */
export const BUDGET_MAX_WALL_CLOCK_CEILING_MS = 24 * 60 * 60 * 1000;

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export const executionBudgetSpecSchema = z
  .object({
    /** Kill the process after this much absolute silence on stdout/stderr. */
    idleTimeoutMs: z
      .number()
      .int()
      .positive()
      .max(BUDGET_IDLE_TIMEOUT_CEILING_MS, `idleTimeoutMs cannot exceed ${BUDGET_IDLE_TIMEOUT_CEILING_MS}ms`),
    /** OPT-IN absolute wall-clock guard (e.g. CI). Absent = unlimited while active. */
    maxWallClockMs: z
      .number()
      .int()
      .positive()
      .max(BUDGET_MAX_WALL_CLOCK_CEILING_MS, `maxWallClockMs cannot exceed ${BUDGET_MAX_WALL_CLOCK_CEILING_MS}ms`)
      .optional(),
  })
  .strict();

export type ExecutionBudgetSpec = z.infer<typeof executionBudgetSpecSchema>;

/** Fail-closed parse: forbidden keys, unknown fields, and runaway values all reject. */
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
