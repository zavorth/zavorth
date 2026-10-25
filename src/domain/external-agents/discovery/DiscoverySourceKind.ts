/**
 * Universal discovery source taxonomy (Phase P1.b).
 *
 * The eight canonical sources every agent candidate may arrive from.
 * Collectors (P1.b.2) wrap the existing Zavorth systems; the closed
 * vocabulary keeps aggregation, caching and LLM triage aligned on one
 * set of kinds — no free-form source labels.
 */
export const DISCOVERY_SOURCE_KINDS = [
  'workspace-manifest',
  'mcp-config',
  'local-registry',
  'http-openapi',
  'acp-port',
  'running-daemon',
  'network-service',
  'federated-registry',
] as const;

export type DiscoverySourceKind = (typeof DISCOVERY_SOURCE_KINDS)[number];

/** True when the value is one of the eight canonical discovery sources. */
export function isDiscoverySourceKind(value: unknown): value is DiscoverySourceKind {
  return typeof value === 'string' && (DISCOVERY_SOURCE_KINDS as readonly string[]).includes(value);
}
