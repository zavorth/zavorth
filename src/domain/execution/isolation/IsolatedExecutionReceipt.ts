import { z } from 'zod';

/**
 * Isolated execution receipt (Phase P1.d) — the deterministic outcome of
 * one execution inside an isolated runtime. Every adapter must emit this
 * exact shape; the manager validates receipts fail-closed before handing
 * them to consumers, so a buggy adapter can never fabricate results.
 */

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Output cap for captured stdout/stderr — mirrors the house gateway cap
 * (GatewaySanitization.MAX_OUTPUT_CHARS); the value lives here to keep the
 * domain contract free of services-layer imports.
 */
export const ISOLATION_OUTPUT_CAP_CHARS = 24_000;

export const isolatedExecutionReceiptSchema = z
  .object({
    exitCode: z.number().int().nullable(),
    durationMs: z.number().nonnegative(),
    cpuTimeMs: z.number().nonnegative().nullable(),
    memoryPeakBytes: z.number().nonnegative().nullable(),
    stdoutCapped: z.string(),
    stderrCapped: z.string(),
    /** SHA-256 hex digests of artifacts the execution produced, when tracked. */
    sha256Artifacts: z.array(z.string().min(1)),
    /** Signal that terminated the process (e.g. 'SIGKILL'), null on clean exit. */
    terminatedBySignal: z.string().min(1).nullable(),
  })
  .strict();

export type IsolatedExecutionReceipt = z.infer<typeof isolatedExecutionReceiptSchema>;

/** Structural type guard backed by the strict schema. */
export function isIsolatedExecutionReceipt(value: unknown): value is IsolatedExecutionReceipt {
  return isolatedExecutionReceiptSchema.safeParse(value).success;
}

/** Fail-closed parse — every deviation rejects the whole receipt. */
export function parseIsolatedExecutionReceipt(input: unknown): IsolatedExecutionReceipt | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return null;
    }
  }
  const result = isolatedExecutionReceiptSchema.safeParse(input);
  return result.success ? result.data : null;
}
