import { z } from 'zod';
import { isolationPlaneKindSchema } from './IsolationPlaneKind.js';
import { BUDGET_IDLE_TIMEOUT_CEILING_MS } from '../budget/ExecutionBudgetSpec.js';

/**
 * Isolation mount specification (Phase P1.d) — what an isolated runtime
 * must look like BEFORE any load runs: the required plane kind plus the
 * resource boundaries the adapter is expected to enforce. Parsed
 * fail-closed: unknown fields and prototype-pollution attempts reject
 * the whole input.
 */

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export const ISOLATION_NETWORK_MODES = ['disabled', 'loopback-only', 'restricted', 'open'] as const;
export type IsolationNetworkMode = (typeof ISOLATION_NETWORK_MODES)[number];

export const isolationMountSpecSchema = z
  .object({
    /** The plane kind the caller REQUIRES for this execution. */
    requiredKind: isolationPlaneKindSchema,
    workspaceRoot: z.string().min(1).optional(),
    readOnlyPaths: z.array(z.string().min(1)).default([]),
    writablePaths: z.array(z.string().min(1)).default([]),
    envAllowlist: z.array(z.string().min(1)).default([]),
    networkMode: z.enum(ISOLATION_NETWORK_MODES).default('open'),
    /** Container image (container-docker) when declared. */
    image: z.string().min(1).optional(),
    /** WSL distro name (wsl-subsystem) when declared. */
    subsystem: z.string().min(1).optional(),
    cpus: z.number().positive().optional(),
    memoryMb: z.number().positive().optional(),
    /** Activity-driven stall guard (P7.b revised): kill after this much output silence. */
    idleTimeoutMs: z
      .number()
      .int()
      .positive()
      .max(BUDGET_IDLE_TIMEOUT_CEILING_MS, `idleTimeoutMs cannot exceed ${BUDGET_IDLE_TIMEOUT_CEILING_MS}ms`)
      .optional(),
  })
  .strict();

export type IsolationMountSpec = z.infer<typeof isolationMountSpecSchema>;

/** Fail-closed parse of a mount specification. */
export function parseIsolationMountSpec(input: unknown): IsolationMountSpec | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return null;
    }
  }
  const result = isolationMountSpecSchema.safeParse(input);
  return result.success ? result.data : null;
}
