import { z } from 'zod';

/**
 * Execution outcome taxonomy (Phase P7.a.1 — the lean health contracts).
 *
 * The harness records WHAT HAPPENED as objective facts; the LLM pilot reads
 * them and decides. 'governed-refusal' (Sentinel block, missing approval,
 * policy denial) is a first-class category that NEVER carries technical
 * blame — the security armor did its job, the agent did not fail.
 */

export const EXECUTION_OUTCOME_KINDS = [
  'succeeded',
  'transient-failure',
  'deterministic-failure',
  'governed-refusal',
] as const;

export type ExecutionOutcomeKind = (typeof EXECUTION_OUTCOME_KINDS)[number];

export const executionOutcomeKindSchema = z.enum(EXECUTION_OUTCOME_KINDS);

/** Structural type guard backed by the canonical schema. */
export function isExecutionOutcomeKind(value: unknown): value is ExecutionOutcomeKind {
  return executionOutcomeKindSchema.safeParse(value).success;
}

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * One objective fact about an agent's execution, as the harness observed
 * it from the outside. The caller supplies the category using the context
 * it already has (gateway receipts, adapter results) — zero classification
 * regex lives here; the summary is a one-sentence receipt for the pilot.
 */
export const reliabilityOutcomeRecordSchema = z
  .object({
    agentId: z
      .string()
      .min(1)
      .refine((value: string) => value.trim().length > 0, 'agentId must contain non-whitespace characters'),
    kind: executionOutcomeKindSchema,
    /** Wall-clock epoch in milliseconds. */
    at: z.number().nonnegative(),
    summary: z
      .string()
      .min(1)
      .refine((value: string) => value.trim().length > 0, 'summary must contain non-whitespace characters'),
    source: z
      .string()
      .min(1)
      .refine((value: string) => value.trim().length > 0, 'source must contain non-whitespace characters')
      .optional(),
  })
  .strict();

export type ReliabilityOutcomeRecord = z.infer<typeof reliabilityOutcomeRecordSchema>;

/** Fail-closed parse: forbidden keys and unknown fields reject the whole input. */
export function parseReliabilityOutcomeRecord(input: unknown): ReliabilityOutcomeRecord | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return null;
    }
  }
  const result = reliabilityOutcomeRecordSchema.safeParse(input);
  return result.success ? result.data : null;
}
