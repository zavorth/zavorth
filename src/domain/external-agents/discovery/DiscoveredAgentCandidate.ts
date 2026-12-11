import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { DiscoverySourceKind } from './DiscoverySourceKind.js';
import { DISCOVERY_SOURCE_KINDS } from './DiscoverySourceKind.js';

/**
 * Universal discovery candidate contract (Phase P1.b.1).
 *
 * Every discovery source emits candidates through this strict schema:
 * a deterministic SHA-256 fingerprint over transport+endpoint+path, the
 * canonical source kind, and an evidence receipt — one sentence per
 * finding, always recording where the candidate came from (a candidate
 * without provenance is invalid by definition). Parsing is fail-closed
 * against prototype pollution and unknown fields, mirroring the
 * SelectionPlane P0 discipline.
 */

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/;

export const discoveredAgentCandidateSchema = z
  .object({
    fingerprint: z.string().regex(FINGERPRINT_PATTERN),
    sourceKind: z.enum(DISCOVERY_SOURCE_KINDS),
    evidence: z.array(z.string().min(1)).min(1),
    rawManifest: z.unknown().optional(),
    declaredCapabilities: z.array(z.string().min(1)).optional(),
  })
  .strict();

export type DiscoveredAgentCandidate = Readonly<{
  fingerprint: string;
  sourceKind: DiscoverySourceKind;
  evidence: readonly string[];
  rawManifest?: unknown;
  declaredCapabilities?: readonly string[];
}>;

export interface DiscoveryFingerprintInput {
  readonly transport: string;
  readonly endpoint: string;
  readonly resourcePath?: string;
}

/** Structural type guard backed by the strict schema. */
export function isDiscoveredAgentCandidate(value: unknown): value is DiscoveredAgentCandidate {
  return discoveredAgentCandidateSchema.safeParse(value).success;
}

/** True for canonical SHA-256 candidate fingerprints (64 lowercase hex chars). */
export function isDiscoveredAgentFingerprint(value: unknown): value is string {
  return typeof value === 'string' && FINGERPRINT_PATTERN.test(value);
}

/**
 * Fail-closed parse — every forbidden key (`__proto__`, `constructor`,
 * `prototype`) rejects the whole input; strict validation rejects unknown
 * fields. Invalid input yields null — never a partially applied object.
 */
export function parseDiscoveredAgentCandidate(input: unknown): DiscoveredAgentCandidate | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return null;
    }
  }
  const result = discoveredAgentCandidateSchema.safeParse(input);
  return result.success ? result.data : null;
}

/**
 * Deterministic candidate identity across every source:
 * sha256(transport :: endpoint :: path). Returns null when transport or
 * endpoint is missing — a candidate without an anchor cannot be
 * identified and must be treated as invalid.
 */
export function computeDiscoveredAgentFingerprint(input: DiscoveryFingerprintInput): string | null {
  const transport = input.transport.trim();
  const endpoint = input.endpoint.trim();
  if (!transport || !endpoint) {
    return null;
  }
  const resourcePath = input.resourcePath ? input.resourcePath.trim() : '';
  return createHash('sha256').update(`${transport}::${endpoint}::${resourcePath}`, 'utf8').digest('hex');
}

/**
 * Merge contract used by the aggregator (P1.b.2): first occurrence wins
 * and insertion order is preserved, so the earlier (more trustworthy)
 * source keeps its candidate when several report the same fingerprint.
 */
export function dedupeDiscoveredAgentCandidates(
  candidates: readonly DiscoveredAgentCandidate[],
): readonly DiscoveredAgentCandidate[] {
  const seen = new Set<string>();
  const merged: DiscoveredAgentCandidate[] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.fingerprint)) {
      continue;
    }
    seen.add(candidate.fingerprint);
    merged.push(candidate);
  }
  return merged;
}
