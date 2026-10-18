import type { DelegatedCapabilityManifest } from '../../../../src/domain/orchestration/capabilities/DelegatedCapabilityManifest.js';

/** Shared arsenal manifest fixture for the P1.c capability suites. */
export function manifest(overrides: Record<string, unknown> = {}): DelegatedCapabilityManifest {
  return {
    capabilityId: 'external:discovery-demo-cli:tool.search',
    name: 'tool.search',
    description: 'External agent capability delegated from agent discovery-demo-cli.',
    category: 'external-agent',
    tags: ['external-agent', 'workspace-manifest'],
    exposure: 'on-demand',
    provenance: 'external:discovery-demo-cli',
    sourceFingerprint: 'a'.repeat(64),
    operationalConstraints: ['requires terminal'],
    ...overrides,
  } as DelegatedCapabilityManifest;
}
