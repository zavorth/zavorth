import type { DeclarativeCapabilityManifest } from '../../ecosystem/domain/contracts/ICapabilitySearchPort.js';
import { isDiscoveredAgentFingerprint } from '../../external-agents/discovery/DiscoveredAgentCandidate.js';

/**
 * Delegated capability contract (Phase P1.c — the arsenal).
 *
 * A discovered external agent capability becomes a DelegatedCapabilityManifest:
 * the canonical declarative retrieval shape (category / tags / exposure /
 * description corpus) EXTENDED with the mandatory provenance marker
 * `external:<agentId>`, the discovery fingerprint for traceability, the
 * operational constraints mapped by LLM triage, and the agent's declared
 * entry/exit schemas and estimated costs — preserved as declared, never
 * invented. The base projection feeds ICapabilitySearchPort; the extended
 * fields live in the arsenal mirror.
 */

/** Mandatory provenance prefix for every externally delegated capability. */
export const DELEGATED_PROVENANCE_PREFIX = 'external:';

/** Declarative category slug for capabilities delegated to external agents. */
export const EXTERNAL_AGENT_CATEGORY = 'external-agent';

export interface DelegatedCapabilityManifest {
  /** Canonical id: `${provenance}:${capabilityName}`. */
  readonly capabilityId: string;
  readonly name?: string;
  /** Primary retrieval corpus (rationale + evidence + constraints). */
  readonly description: string;
  readonly category: string;
  readonly tags: readonly string[];
  /** Delegated capabilities surface on demand — never always-on. */
  readonly exposure: 'on-demand' | 'always';
  /** Mandatory: `external:<registered agentId>`. */
  readonly provenance: string;
  /** SHA-256 fingerprint of the discovery candidate this capability came from. */
  readonly sourceFingerprint: string;
  /** Operational constraints mapped by the LLM triage (Phase P1.b.3). */
  readonly operationalConstraints: readonly string[];
  /** Declared entry schema, preserved as declared by the agent. */
  readonly inputContract?: unknown;
  /** Declared exit schema, preserved as declared by the agent. */
  readonly outputContract?: unknown;
  /** Declared estimated cost, preserved when the agent declared one. */
  readonly estimatedCostHint?: number;
}

/** Builds the mandatory provenance marker; empty agent ids yield null. */
export function buildDelegatedProvenance(agentId: string): string | null {
  const normalized = String(agentId || '').trim();
  if (!normalized) {
    return null;
  }
  return `${DELEGATED_PROVENANCE_PREFIX}${normalized}`;
}

/** Extracts the registered agent id from a provenance marker. */
export function parseAgentIdFromProvenance(provenance: string): string | null {
  if (!provenance.startsWith(DELEGATED_PROVENANCE_PREFIX)) {
    return null;
  }
  const agentId = provenance.slice(DELEGATED_PROVENANCE_PREFIX.length).trim();
  return agentId || null;
}

/** Structural guard enforcing the mandatory provenance invariants. */
export function isDelegatedCapabilityManifest(value: unknown): value is DelegatedCapabilityManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.capabilityId === 'string' &&
    record.capabilityId.length > 0 &&
    typeof record.description === 'string' &&
    record.description.length > 0 &&
    typeof record.provenance === 'string' &&
    parseAgentIdFromProvenance(record.provenance) !== null &&
    isDiscoveredAgentFingerprint(record.sourceFingerprint) &&
    Array.isArray(record.operationalConstraints) &&
    record.operationalConstraints.every((item) => typeof item === 'string' && item.length > 0) &&
    (record.estimatedCostHint === undefined ||
      (typeof record.estimatedCostHint === 'number' && Number.isFinite(record.estimatedCostHint) && record.estimatedCostHint >= 0))
  );
}

/** Base projection consumed by ICapabilitySearchPort.indexCapabilities. */
export function toSearchManifest(manifest: DelegatedCapabilityManifest): DeclarativeCapabilityManifest {
  return {
    capabilityId: manifest.capabilityId,
    name: manifest.name,
    description: manifest.description,
    category: manifest.category,
    tags: manifest.tags,
    exposure: manifest.exposure,
  };
}
