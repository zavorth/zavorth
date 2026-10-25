import { z } from 'zod';
import { isDiscoveredAgentFingerprint } from './DiscoveredAgentCandidate.js';

/**
 * Batch LLM triage output contract (Phase P1.b.3).
 *
 * The single triage call classifies every candidate in a
 * CandidateDiscoveryBatch: a real AI agent to promote, a plain operating
 * system utility to discard, or something unrelated. The response is
 * validated against a strict Zod schema — hallucinated formats,
 * invented fingerprints and unknown fields reject the whole payload, so
 * only trustworthy assessments ever reach the registration backbone.
 */

export const DISCOVERY_TRIAGE_VERDICTS = ['agent', 'os-utility', 'unrelated'] as const;
export type DiscoveryTriageVerdict = (typeof DISCOVERY_TRIAGE_VERDICTS)[number];

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export const triageAssessmentSchema = z
  .object({
    fingerprint: z.string().refine(isDiscoveredAgentFingerprint, 'fingerprint must be a sha-256 hex digest'),
    verdict: z.enum(DISCOVERY_TRIAGE_VERDICTS),
    preferredTransport: z.string().min(1).optional(),
    capabilities: z.array(z.string().min(1)).default([]),
    operationalConstraints: z.array(z.string().min(1)).default([]),
    rationale: z.string().min(1),
  })
  .strict();

export const discoveryTriageResponseSchema = z
  .object({
    assessments: z.array(triageAssessmentSchema).min(1),
  })
  .strict();

export type DiscoveryTriageAssessment = Readonly<{
  fingerprint: string;
  verdict: DiscoveryTriageVerdict;
  preferredTransport?: string;
  capabilities: readonly string[];
  operationalConstraints: readonly string[];
  rationale: string;
}>;

/** Structural type guard backed by the strict schema. */
export function isDiscoveryTriageAssessment(value: unknown): value is DiscoveryTriageAssessment {
  return triageAssessmentSchema.safeParse(value).success;
}

/**
 * Fail-closed parse of the LLM triage response: forbidden keys, unknown
 * fields, malformed verdicts or invented fingerprint formats reject the
 * whole payload — never a partially trusted assessment list.
 */
export function parseDiscoveryTriageResponse(input: unknown): readonly DiscoveryTriageAssessment[] | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return null;
    }
  }
  const result = discoveryTriageResponseSchema.safeParse(input);
  return result.success ? result.data.assessments : null;
}
