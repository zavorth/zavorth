import { z } from 'zod';
import type { DeclarativeCapabilityManifest } from './ICapabilitySearchPort.js';

/**
 * Registration-time semantic enrichment port (Phase P7.a.1 — lean Pilar I).
 *
 * Multilingual and colloquial understanding belongs to the LLM pilot, never
 * to a hidden sub-brain in the query path. The ONE place semantics may be
 * computed is at capability REGISTRATION: when a capability enters the
 * catalog, this port may derive semantic tags (synonyms, task verbs,
 * locale aliases) that ride the manifest and get indexed once — the query
 * path stays purely textual (lexical index over declarative text) at P6
 * latencies. The default implementation is a no-op: wiring a port is
 * optional, and LLM-backed implementations call the model once per
 * capability, far from the hot path.
 */

/** Keys that indicate a prototype-pollution attempt; presence fails the parse. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export const semanticEnrichmentSchema = z
  .object({
    /** Locale aliases, task verbs, synonyms — indexed with the manifest. */
    semanticTags: z
      .array(
        z
          .string()
          .min(1)
          .refine((value: string) => value.trim().length > 0, 'tags must contain non-whitespace characters'),
      )
      .max(64),
  })
  .strict();

export type SemanticEnrichment = z.infer<typeof semanticEnrichmentSchema>;

export interface ISemanticEnrichmentPort {
  enrich(manifest: DeclarativeCapabilityManifest): Promise<SemanticEnrichment>;
}

/**
 * Fail-closed parse of an enrichment result: LLM-produced output crosses a
 * boundary, so hallucinated shapes (unknown fields, empty tags, forbidden
 * keys) reject the whole payload — never a partially trusted tag list.
 */
export function parseSemanticEnrichment(input: unknown): SemanticEnrichment | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return null;
  }
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return null;
    }
  }
  const result = semanticEnrichmentSchema.safeParse(input);
  return result.success ? result.data : null;
}

/** The default port: enriches nothing — the query path stays untouched. */
export function createNoopSemanticEnrichmentPort(): ISemanticEnrichmentPort {
  return {
    async enrich() {
      return { semanticTags: [] };
    },
  };
}
