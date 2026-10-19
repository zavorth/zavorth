import { createHash } from 'node:crypto';

/**
 * Canonical declarative capability manifest indexed by the retrieval ports.
 * Mirrors the F3 declarative metadata contract (category / trust / tags /
 * exposure) plus the capability identity fields used for ranking.
 */
export interface DeclarativeCapabilityManifest {
  /** Stable capability id (tool name, skill name, MCP namespaced tool, ...). */
  capabilityId: string;
  /** Human-readable display name (defaults to capabilityId). */
  name?: string;
  /** Declarative description used as the primary retrieval corpus. */
  description: string;
  /** Functional category slug (declarative). */
  category?: string;
  /** Semantic capability tags (declarative, lowercase slugs). */
  tags?: readonly string[];
  /** Exposure declaration when available. */
  exposure?: 'always' | 'on-demand';
}

/**
 * Normalized [0, 1] relevance of a capability for a query. The canonical
 * offline adapter is lexical-only; 'semantic'/'hybrid' remain in the union
 * for contract compatibility with external adapters, which must never gate
 * exposure on dense-vector similarity.
 */
export type CapabilityMatchKind = 'lexical' | 'semantic' | 'hybrid';

export interface ScoredCapabilityMatch {
  capabilityId: string;
  /** Normalized relevance in [0, 1]. */
  score: number;
  matchKind: CapabilityMatchKind;
  /** Adapter/provenance label for auditability (e.g. 'local-deterministic', 'remote-embedding:provider-x'). */
  provenance: string;
}

export interface CapabilitySearchOptions {
  /** Maximum number of matches to return (adapter-defined default). */
  limit?: number;
  /** Minimum normalized confidence a match must reach to be surfaced. */
  minConfidence?: number;
  /** Optional task kind hint to bias ranking (never a hard filter). */
  taskKind?: string;
}

/**
 * ICapabilitySearchPort — the hexagonal retrieval boundary for capability
 * discovery. Consumers (tool resolver, skill selection, capability
 * activation) depend exclusively on this port; concrete adapters live in
 * infrastructure and are injected at the composition root.
 *
 * Doctrine (LLM = pilot, harness = armor): the port is RECALL SUPPORT —
 * a textual index over declarative manifests that returns candidate lists
 * for the model to inspect and decide. Adapters must not gate tool/action
 * exposure with dense vectors or cosine similarity; those legs were
 * extirpated from the canonical offline adapter.
 */
export interface ICapabilitySearchPort {
  search(query: string, options?: CapabilitySearchOptions): Promise<readonly ScoredCapabilityMatch[]>;
  indexCapabilities(manifests: readonly DeclarativeCapabilityManifest[]): Promise<void>;
}

/** SHA-256 of the declarative content used for incremental index caching. */
export function computeManifestHash(manifest: DeclarativeCapabilityManifest): string {
  return createHash('sha256')
    .update(JSON.stringify([
      manifest.capabilityId,
      manifest.name ?? '',
      manifest.description,
      manifest.category ?? '',
      [...(manifest.tags ?? [])].sort(),
      manifest.exposure ?? '',
    ]))
    .digest('hex');
}
