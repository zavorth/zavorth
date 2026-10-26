import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { computeDiscoveredAgentFingerprint } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import type { DiscoverySourceKind } from '../../domain/external-agents/discovery/DiscoverySourceKind.js';
import type { WorkerDiscoveryHit } from '../../domain/ecosystem/application/SkillWorkerDiscoveryService.js';

/**
 * Structural label the existing SkillWorkerDiscoveryService stamps on hits
 * that came from MCP config files — the boundary between the
 * workspace-manifest and mcp-config discovery sources.
 */
export const MCP_WORKER_LABEL = 'MCP worker';

function firstNonEmpty(...values: ReadonlyArray<string | null | undefined>): string | null {
  for (const value of values) {
    const normalized = value === null || value === undefined ? '' : String(value).trim();
    if (normalized) {
      return normalized;
    }
  }
  return null;
}

/**
 * Maps one WorkerDiscoveryHit from the existing workspace scan onto the
 * canonical discovery candidate contract. Returns null fail-closed when the
 * hit carries no usable transport/endpoint/path anchor — a candidate without
 * an identity is never partially trusted.
 */
export function mapSkillWorkerHitToCandidate(
  hit: WorkerDiscoveryHit,
  sourceKind: DiscoverySourceKind,
): DiscoveredAgentCandidate | null {
  const transport = firstNonEmpty(hit.adapter);
  const endpoint = firstNonEmpty(hit.endpoint, hit.command, hit.root);
  if (!transport || !endpoint) {
    return null;
  }
  const resourcePath = firstNonEmpty(hit.root);
  const fingerprint = computeDiscoveredAgentFingerprint({
    transport,
    endpoint,
    resourcePath: resourcePath ?? undefined,
  });
  if (!fingerprint) {
    return null;
  }
  const evidence = hit.evidence.filter((item) => typeof item === 'string' && item.length > 0);
  return {
    fingerprint,
    sourceKind,
    evidence: evidence.length > 0 ? evidence : [`${hit.label || 'worker'} candidate "${hit.id}" found by workspace scan`],
    rawManifest: hit,
  };
}
