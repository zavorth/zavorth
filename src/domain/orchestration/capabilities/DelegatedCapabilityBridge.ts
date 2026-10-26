import type { DiscoveredAgentCandidate } from '../../external-agents/discovery/DiscoveredAgentCandidate.js';
import type { DiscoveryTriageAssessment } from '../../external-agents/discovery/DiscoveryTriage.js';
import {
  EXTERNAL_AGENT_CATEGORY,
  buildDelegatedProvenance,
  type DelegatedCapabilityManifest,
} from './DelegatedCapabilityManifest.js';

/**
 * One triage-approved candidate awaiting conversion into arsenal manifests.
 * Structurally assignable from TriageApproved (Phase P1.b.3).
 */
export interface DelegatedCapabilityApproval {
  readonly candidate: DiscoveredAgentCandidate;
  readonly assessment: DiscoveryTriageAssessment;
}

/** Capability emitted when no per-tool capability was mapped at all. */
const FALLBACK_AGENT_CAPABILITY = 'agent';

function manifestRecordOf(candidate: DiscoveredAgentCandidate): Record<string, unknown> {
  const manifest = candidate.rawManifest;
  if (manifest && typeof manifest === 'object' && !Array.isArray(manifest)) {
    return manifest as Record<string, unknown>;
  }
  return {};
}

function nonEmptyStrings(values: readonly string[] | undefined): readonly string[] {
  if (!Array.isArray(values)) {
    return [];
  }
  return values.filter((item) => typeof item === 'string' && item.length > 0);
}

/** Preserves the agent's declared estimated cost, whatever key it used. */
function declaredCostOf(record: Record<string, unknown>): number | undefined {
  for (const key of ['estimatedCostHint', 'feeHint', 'costHint']) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      return value;
    }
  }
  return undefined;
}

/**
 * DelegatedCapabilityBridge (Phase P1.c).
 *
 * Pure conversion: one triage-approved agent becomes one or more arsenal
 * manifests — one per capability mapped by the LLM triage, falling back to
 * the candidate's declared capabilities, and finally to the agent itself as
 * a single delegable capability. Every manifest carries the mandatory
 * `external:<agentId>` provenance, the discovery fingerprint, the triage
 * constraints, and the agent's declared schemas/costs preserved as declared.
 */
export function buildDelegatedCapabilityManifests(
  agentId: string,
  approved: readonly DelegatedCapabilityApproval[],
): readonly DelegatedCapabilityManifest[] {
  const provenance = buildDelegatedProvenance(agentId);
  if (!provenance || !Array.isArray(approved) || approved.length === 0) {
    return [];
  }

  const manifests: DelegatedCapabilityManifest[] = [];
  const seen = new Set<string>();

  for (const { candidate, assessment } of approved) {
    const mapped = nonEmptyStrings(assessment.capabilities);
    const declared = nonEmptyStrings(candidate.declaredCapabilities);
    const capabilities = mapped.length > 0 ? mapped : declared.length > 0 ? declared : [FALLBACK_AGENT_CAPABILITY];

    const record = manifestRecordOf(candidate);
    const constraints = nonEmptyStrings(assessment.operationalConstraints);
    const declaredInput = record.inputContract;
    const declaredOutput = record.outputContract;
    const costHint = declaredCostOf(record);

    for (const capabilityName of capabilities) {
      const capabilityId = `${provenance}:${capabilityName}`;
      if (seen.has(capabilityId)) {
        continue;
      }
      seen.add(capabilityId);

      const corpus = [
        `External agent capability "${capabilityName}" delegated from agent ${agentId}.`,
        assessment.rationale,
        ...candidate.evidence,
        ...(constraints.length > 0 ? [`Operational constraints: ${constraints.join('; ')}`] : []),
      ].join(' ');

      manifests.push({
        capabilityId,
        name: capabilityName,
        description: corpus,
        category: EXTERNAL_AGENT_CATEGORY,
        tags: [EXTERNAL_AGENT_CATEGORY, candidate.sourceKind, ...capabilities],
        exposure: 'on-demand',
        provenance,
        sourceFingerprint: candidate.fingerprint,
        operationalConstraints: constraints,
        inputContract: declaredInput,
        outputContract: declaredOutput,
        ...(costHint !== undefined ? { estimatedCostHint: costHint } : {}),
      });
    }
  }
  return manifests;
}
