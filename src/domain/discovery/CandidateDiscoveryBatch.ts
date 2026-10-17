import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { DiscoveredAgentCandidate } from './DiscoveredAgentCandidate.js';
import { discoveredAgentCandidateSchema } from './DiscoveredAgentCandidate.js';

/**
 * Batch envelope for LLM triage (Phase P1.b.1 — the law of the batch).
 *
 * All candidates of one discovery round travel together in a single
 * envelope so triage (P1.b.3) is ONE LLM call classifying N candidates —
 * never one call per candidate. Parsing is fail-closed: a batch with an
 * invalid embedded candidate is rejected whole, never partially trusted.
 */

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export const candidateDiscoveryBatchSchema = z
  .object({
    batchId: z.string().min(1),
    collectedAt: z.string().min(1),
    candidates: z.array(discoveredAgentCandidateSchema),
  })
  .strict();

export type CandidateDiscoveryBatch = Readonly<{
  batchId: string;
  collectedAt: string;
  candidates: readonly DiscoveredAgentCandidate[];
}>;

export interface CandidateDiscoveryBatchRuntime {
  /** Injectable clock so Jest stays fully deterministic. */
  readonly now?: () => Date;
}

/** Builds the canonical batch envelope from already-merged candidates. */
export function buildCandidateDiscoveryBatch(
  candidates: readonly DiscoveredAgentCandidate[],
  runtime: CandidateDiscoveryBatchRuntime = {},
): CandidateDiscoveryBatch {
  const now = runtime.now ?? (() => new Date());
  const collectedAt = now().toISOString();
  const digest = createHash('sha256')
    .update(candidates.map((candidate) => candidate.fingerprint).join('\n'), 'utf8')
    .digest('hex')
    .slice(0, 8);
  const batchId = `disc-batch-${collectedAt.replace(/[:.]/g, '-')}-${digest}`;
  return { batchId, collectedAt, candidates };
}

/** Fail-closed parse mirroring the candidate contract. */
export function parseCandidateDiscoveryBatch(input: unknown): CandidateDiscoveryBatch | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return null;
    }
  }
  const result = candidateDiscoveryBatchSchema.safeParse(input);
  return result.success ? result.data : null;
}
