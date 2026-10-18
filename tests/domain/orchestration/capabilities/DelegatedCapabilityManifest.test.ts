import {
  DELEGATED_PROVENANCE_PREFIX,
  buildDelegatedProvenance,
  isDelegatedCapabilityManifest,
  parseAgentIdFromProvenance,
  toSearchManifest,
} from '../../../../src/domain/orchestration/capabilities/DelegatedCapabilityManifest.js';
import { manifest } from './DelegatedCapabilityManifest.fixture.js';

describe('DelegatedCapabilityManifest (P1.c arsenal contract)', () => {
  it('builds the mandatory external provenance marker', () => {
    expect(buildDelegatedProvenance('discovery-demo-cli')).toBe('external:discovery-demo-cli');
    expect(buildDelegatedProvenance('  discovery-demo-cli  ')).toBe('external:discovery-demo-cli');
    expect(buildDelegatedProvenance('')).toBeNull();
    expect(buildDelegatedProvenance('   ')).toBeNull();
    expect(DELEGATED_PROVENANCE_PREFIX).toBe('external:');
  });

  it('round-trips the agent id through the provenance marker', () => {
    expect(parseAgentIdFromProvenance('external:discovery-demo-cli')).toBe('discovery-demo-cli');
    expect(parseAgentIdFromProvenance('internal:demo')).toBeNull();
    expect(parseAgentIdFromProvenance('external:')).toBeNull();
    expect(parseAgentIdFromProvenance('external:   ')).toBeNull();
  });

  it('accepts structurally valid arsenal manifests', () => {
    expect(isDelegatedCapabilityManifest(manifest())).toBe(true);
    expect(isDelegatedCapabilityManifest(manifest({ estimatedCostHint: 3 }))).toBe(true);
  });

  it('rejects manifests that violate the provenance invariants fail-closed', () => {
    expect(isDelegatedCapabilityManifest(manifest({ provenance: 'internal:demo' }))).toBe(false);
    expect(isDelegatedCapabilityManifest(manifest({ sourceFingerprint: 'not-hex' }))).toBe(false);
    expect(isDelegatedCapabilityManifest(manifest({ sourceFingerprint: 'Z'.repeat(64) }))).toBe(false);
    expect(isDelegatedCapabilityManifest(manifest({ operationalConstraints: [] }))).toBe(true);
    expect(isDelegatedCapabilityManifest(manifest({ operationalConstraints: 'none' }))).toBe(false);
    expect(isDelegatedCapabilityManifest(manifest({ estimatedCostHint: -1 }))).toBe(false);
    expect(isDelegatedCapabilityManifest(null)).toBe(false);
    expect(isDelegatedCapabilityManifest('text')).toBe(false);
    expect(isDelegatedCapabilityManifest({ capabilityId: 'x' })).toBe(false);
  });

  it('projects the base retrieval shape without leaking arsenal-only fields', () => {
    const source = manifest();
    const projection = toSearchManifest(source);
    expect(projection).toEqual({
      capabilityId: 'external:discovery-demo-cli:tool.search',
      name: 'tool.search',
      description: source.description,
      category: 'external-agent',
      tags: ['external-agent', 'workspace-manifest'],
      exposure: 'on-demand',
    });
    expect((projection as Record<string, unknown>).provenance).toBeUndefined();
    expect((projection as Record<string, unknown>).sourceFingerprint).toBeUndefined();
    expect((projection as Record<string, unknown>).operationalConstraints).toBeUndefined();
  });
});
