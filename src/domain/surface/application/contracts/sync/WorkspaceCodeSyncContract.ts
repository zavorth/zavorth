/**
 * Workspace Code Sync Contract (PLANO-N Frente 3 - Studio Canvas).
 * Canonical domain schema for synchronized code writes, node-level compensatory
 * snapshots, and sandboxed workspace integration.
 *
 * M9 Governance & Clean Architecture rules:
 * - Strictly placed in domain surface application contracts (src/domain/surface/application/contracts/sync/).
 * - Imports exclusively from canonical public barrel: src/domain/workspace/index.js (never internal files).
 * - Strict typing (Zero any), English-First identifiers, resilient Zod safeParse schemas.
 */

import { createHash } from 'node:crypto';
import { z } from 'zod';
import type {
  WorkspaceBinding,
  WorkspaceOperation,
  SandboxPathVerdict,
} from '../../../../workspace/index.js';

/**
 * Validates property keys to prevent prototype pollution (__proto__, constructor, prototype)
 * and dangerous executable event handler attributes (on*).
 */
export function isSafePropertyKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (lower === '__proto__' || lower === 'constructor' || lower === 'prototype') {
    return false;
  }
  if (/^on[a-z]/i.test(key)) {
    return false;
  }
  return true;
}

/**
 * Detects dangerous script injection payloads and executable URI protocols.
 */
export function containsDangerousInjection(content?: string): boolean {
  if (!content || typeof content !== 'string') return false;
  const lower = content.toLowerCase();
  if (
    lower.includes('<script') ||
    lower.includes('javascript:') ||
    lower.includes('data:text/html') ||
    lower.includes('vbscript:')
  ) {
    return true;
  }
  return false;
}

export const NodePatchTargetSchema = z.object({
  nodeId: z.string().min(1),
  componentPath: z.string().min(1),
  props: z
    .record(
      z.string().refine((k) => isSafePropertyKey(k), {
        message: 'Prohibited property key: potential prototype pollution or dangerous event handler attribute',
      }),
      z.unknown(),
    )
    .optional(),
  content: z
    .string()
    .refine((val) => !containsDangerousInjection(val), {
      message: 'Prohibited content: potential script injection or unsafe executable URI',
    })
    .optional(),
  action: z.enum(['replace', 'update-props', 'remove']).optional(),
});
export type NodePatchTarget = z.infer<typeof NodePatchTargetSchema>;

export const CompensatoryNodeSnapshotSchema = z.object({
  nodeId: z.string().min(1),
  previousContent: z.string().optional(),
  previousProps: z.record(z.string(), z.unknown()).optional(),
  capturedAt: z.number().int().positive(),
  diffHash: z.string().min(1),
});
export type CompensatoryNodeSnapshot = z.infer<typeof CompensatoryNodeSnapshotSchema>;

export const CodeSyncRequestSchema = z.object({
  sessionId: z.string().min(1),
  targetFile: z.string().min(1),
  patch: NodePatchTargetSchema,
  compensatorySnapshot: CompensatoryNodeSnapshotSchema.optional(),
});
export type CodeSyncRequest = z.infer<typeof CodeSyncRequestSchema>;

export type CodeSyncResult =
  | {
      readonly success: true;
      readonly status: 'SYNCED';
      readonly filePath: string;
      readonly diffHash: string;
      readonly bytesWritten: number;
      readonly compensatorySnapshot?: CompensatoryNodeSnapshot;
      readonly syncKey?: string;
    }
  | {
      readonly success: true;
      readonly status: 'BYPASSED_EPHEMERAL';
      readonly sessionId: string;
      readonly reason: string;
    }
  | {
      readonly success: false;
      readonly status: 'BLOCKED_SECURITY';
      readonly verdict: SandboxPathVerdict;
      readonly error: string;
    }
  | {
      readonly success: false;
      readonly status: 'SECURITY_VIOLATION';
      readonly error: string;
    }
  | {
      readonly success: false;
      readonly status: 'INVALID_SYNTAX';
      readonly error: string;
    }
  | {
      readonly success: false;
      readonly status: 'TARGET_NOT_FOUND';
      readonly error: string;
    }
  | {
      readonly success: false;
      readonly status: 'IO_ERROR';
      readonly error: string;
    };

/**
 * Creates a deterministic compensatory snapshot for surgical node-level rollback.
 */
export function createCompensatorySnapshot(
  nodeId: string,
  previousContent?: string,
  previousProps?: Record<string, unknown>,
): CompensatoryNodeSnapshot {
  const payloadToHash = JSON.stringify({
    nodeId,
    content: previousContent ?? null,
    props: previousProps ?? null,
  });
  const diffHash = createHash('sha256').update(payloadToHash).digest('hex').slice(0, 7);

  return {
    nodeId,
    previousContent,
    previousProps,
    capturedAt: Date.now(),
    diffHash,
  };
}

export function safeParseCodeSyncRequest(input: unknown): {
  success: boolean;
  data?: CodeSyncRequest;
  error?: string;
} {
  const result = CodeSyncRequestSchema.safeParse(input);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error.message };
}

export function safeParseCompensatorySnapshot(input: unknown): {
  success: boolean;
  data?: CompensatoryNodeSnapshot;
  error?: string;
} {
  const result = CompensatoryNodeSnapshotSchema.safeParse(input);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error.message };
}
