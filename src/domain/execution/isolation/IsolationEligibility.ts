import { z } from 'zod';
import type { IsolationPlaneKind } from './IsolationPlaneKind.js';

export type { IsolationPlaneKind } from './IsolationPlaneKind.js';

/**
 * Resource budget for isolation eligibility evaluation.
 * Mirrors MinimalCapabilityBudget but scoped to execution isolation.
 */
export const isolationResourceBudgetSchema = z.object({
  /** Resident set size limit in megabytes. */
  rssMb: z.number().int().positive().optional(),
  /** Heap used limit in megabytes. */
  heapUsedMb: z.number().int().positive().optional(),
  /** Maximum active handles (files, sockets, etc.). */
  activeHandles: z.number().int().positive().optional(),
  /** Maximum concurrent requests. */
  activeRequests: z.number().int().positive().optional(),
  /** Maximum loaded CommonJS modules. */
  loadedCommonJsModules: z.number().int().positive().optional(),
  /** CPU time limit in milliseconds (per execution). */
  cpuTimeMs: z.number().int().positive().optional(),
  /** Wall-clock timeout in milliseconds. */
  timeoutMs: z.number().int().positive().optional(),
});
export type IsolationResourceBudget = z.infer<typeof isolationResourceBudgetSchema>;

/**
 * Capability gate: which capabilities require which minimum isolation kind.
 * Higher kinds imply stronger isolation boundaries.
 */
export const ISOLATION_KIND_ORDER: readonly IsolationPlaneKind[] = [
  'process-direct',
  'process-jailed',
  'container-docker',
  'wsl-subsystem',
  'microvm',
  'wasm-sandbox',
] as const;

export function isolationKindRank(kind: IsolationPlaneKind): number {
  return ISOLATION_KIND_ORDER.indexOf(kind);
}

export function meetsIsolationKind(available: IsolationPlaneKind, required: IsolationPlaneKind): boolean {
  return isolationKindRank(available) >= isolationKindRank(required);
}

export const capabilityIsolationGateSchema = z.object({
  /** Capability ID that requires isolation. */
  capabilityId: z.string().min(1).max(160),
  /** Minimum isolation kind required for this capability. */
  minIsolationKind: z.enum(ISOLATION_KIND_ORDER),
  /** Reason for the gate (audit trail). */
  reason: z.string().min(1).max(512),
});
export type CapabilityIsolationGate = z.infer<typeof capabilityIsolationGateSchema>;

/**
 * Trust level for isolation eligibility.
 * Maps to federated mesh trust levels.
 */
export const isolationTrustLevelSchema = z.enum(['trusted', 'review', 'blocked']);
export type IsolationTrustLevel = z.infer<typeof isolationTrustLevelSchema>;

/**
 * Eligibility evaluation input.
 */
export const isolationEligibilityInputSchema = z.object({
  /** Capability being invoked (if any). */
  capabilityId: z.string().min(1).max(160).optional(),
  /** Requested isolation kind (from policy or explicit request). */
  requestedKind: z.enum(ISOLATION_KIND_ORDER).optional(),
  /** Resource budget for the execution. */
  resourceBudget: isolationResourceBudgetSchema.optional(),
  /** Trust level of the requestor/source. */
  trustLevel: isolationTrustLevelSchema.optional(),
  /** Whether the execution is mutable (writes, side effects). */
  mutable: z.boolean().optional(),
  /** Preferred profile from federated mesh (local, lan, gpu-worker, etc.). */
  preferredProfile: z.string().optional(),
});
export type IsolationEligibilityInput = z.infer<typeof isolationEligibilityInputSchema>;

/**
 * Eligibility evaluation result.
 */
export const isolationEligibilityResultSchema = z.object({
  /** Whether the request is eligible for the isolation kind. */
  eligible: z.boolean(),
  /** The isolation kind that was evaluated. */
  evaluatedKind: z.enum(ISOLATION_KIND_ORDER),
  /** The isolation kind that would be used (may differ if degraded). */
  effectiveKind: z.enum(ISOLATION_KIND_ORDER).nullable(),
  /** Reasons for eligibility decision. */
  reasons: z.array(z.string()),
  /** Blockers that prevent eligibility. */
  blockers: z.array(z.string()),
  /** Resource budget compliance details. */
  resourceCompliance: z.record(z.string(), z.boolean()).optional(),
  /** Capability gate compliance. */
  capabilityGateCompliance: z.boolean().optional(),
  /** Trust compliance. */
  trustCompliance: z.boolean().optional(),
  /** Whether degradation to a lower kind is allowed. */
  allowDegradation: z.boolean(),
  /** Degradation target if applicable. */
  degradationTarget: z.enum(ISOLATION_KIND_ORDER).nullable(),
});
export type IsolationEligibilityResult = z.infer<typeof isolationEligibilityResultSchema>;

/**
 * Default capability isolation gates.
 * These define the minimum isolation required for specific capabilities.
 */
export const DEFAULT_CAPABILITY_ISOLATION_GATES: CapabilityIsolationGate[] = [
  {
    capabilityId: 'system.run',
    minIsolationKind: 'container-docker',
    reason: 'Arbitrary command execution requires container boundary',
  },
  {
    capabilityId: 'system.exec',
    minIsolationKind: 'container-docker',
    reason: 'Process execution requires container boundary',
  },
  {
    capabilityId: 'fs.write',
    minIsolationKind: 'process-jailed',
    reason: 'Filesystem writes require jailed process at minimum',
  },
  {
    capabilityId: 'net.connect',
    minIsolationKind: 'container-docker',
    reason: 'Network access requires container boundary',
  },
  {
    capabilityId: 'eval.run',
    minIsolationKind: 'microvm',
    reason: 'Code evaluation requires microVM for maximum isolation',
  },
  {
    capabilityId: 'model.infer',
    minIsolationKind: 'container-docker',
    reason: 'Model inference benefits from container isolation',
  },
];

/**
 * Default resource budgets per isolation kind.
 * Represents the maximum resources available at each isolation level.
 */
export const DEFAULT_ISOLATION_RESOURCE_BUDGETS: Record<IsolationPlaneKind, IsolationResourceBudget> = {
  'process-direct': {
    rssMb: 2048,
    heapUsedMb: 1024,
    activeHandles: 1024,
    activeRequests: 100,
    loadedCommonJsModules: 500,
    cpuTimeMs: 300_000,
    timeoutMs: 600_000,
  },
  'process-jailed': {
    rssMb: 1024,
    heapUsedMb: 512,
    activeHandles: 512,
    activeRequests: 50,
    loadedCommonJsModules: 250,
    cpuTimeMs: 120_000,
    timeoutMs: 300_000,
  },
  'container-docker': {
    rssMb: 4096,
    heapUsedMb: 2048,
    activeHandles: 2048,
    activeRequests: 200,
    loadedCommonJsModules: 1000,
    cpuTimeMs: 600_000,
    timeoutMs: 1_800_000,
  },
  'wsl-subsystem': {
    rssMb: 4096,
    heapUsedMb: 2048,
    activeHandles: 2048,
    activeRequests: 200,
    loadedCommonJsModules: 1000,
    cpuTimeMs: 600_000,
    timeoutMs: 1_800_000,
  },
  'microvm': {
    rssMb: 8192,
    heapUsedMb: 4096,
    activeHandles: 4096,
    activeRequests: 500,
    loadedCommonJsModules: 2000,
    cpuTimeMs: 1_800_000,
    timeoutMs: 3_600_000,
  },
  'wasm-sandbox': {
    rssMb: 256,
    heapUsedMb: 128,
    activeHandles: 128,
    activeRequests: 20,
    loadedCommonJsModules: 50,
    cpuTimeMs: 30_000,
    timeoutMs: 60_000,
  },
};