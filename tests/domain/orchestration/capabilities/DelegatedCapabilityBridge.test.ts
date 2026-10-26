import { buildDelegatedCapabilityManifests } from '../../../../src/domain/orchestration/capabilities/DelegatedCapabilityBridge.js';
import type { DiscoveredAgentCandidate } from '../../../../src/domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import type { DiscoveryTriageAssessment } from '../../../../src/domain/external-agents/discovery/DiscoveryTriage.js';

const AGENT_ID = 'discovery-demo-cli';
const PROVENANCE = `external:${AGENT_ID}`;

function candidate(overrides: Record<string, unknown> = {}): DiscoveredAgentCandidate {
  return {
    fingerprint: 'a'.repeat(64),
    sourceKind: 'workspace-manifest',
    evidence: ['package.json bin in .'],
    rawManifest: {},
    ...overrides,
  } as DiscoveredAgentCandidate;
}

function assessment(overrides: Record<string, unknown> = {}): DiscoveryTriageAssessment {
  return {
    fingerprint: 'a'.repeat(64),
    verdict: 'agent',
    capabilities: ['tool.search'],
    operationalConstraints: ['requires terminal'],
    rationale: 'declares an agent identity with structured tools',
    ...overrides,
  } as DiscoveryTriageAssessment;
}

describe('DelegatedCapabilityBridge (P1.c triage -> manifest conversion)', () => {
  it('converts one approved agent into one manifest per mapped capability', () => {
    const manifests = buildDelegatedCapabilityManifests(AGENT_ID, [
      {
        candidate: candidate({
          rawManifest: { inputContract: { type: 'object' }, estimatedCostHint: 5 },
        }),
        assessment: assessment({
          capabilities: ['tool.search', 'tool.patch'],
          operationalConstraints: ['requires terminal', 'no network'],
        }),
      },
    ]);

    expect(manifests).toHaveLength(2);
    expect(manifests.map((entry) => entry.capabilityId)).toEqual([
      `${PROVENANCE}:tool.search`,
      `${PROVENANCE}:tool.patch`,
    ]);
    for (const entry of manifests) {
      expect(entry.provenance).toBe(PROVENANCE);
      expect(entry.exposure).toBe('on-demand');
      expect(entry.category).toBe('external-agent');
      expect(entry.sourceFingerprint).toBe('a'.repeat(64));
      expect(entry.operationalConstraints).toEqual(['requires terminal', 'no network']);
      expect(entry.inputContract).toEqual({ type: 'object' });
      expect(entry.estimatedCostHint).toBe(5);
    }
    expect(manifests[0]?.description).toContain('declares an agent identity with structured tools');
    expect(manifests[0]?.description).toContain('package.json bin in .');
    expect(manifests[0]?.name).toBe('tool.search');
  });

  it('falls back to the candidate declared capabilities when triage maps none', () => {
    const manifests = buildDelegatedCapabilityManifests(AGENT_ID, [
      {
        candidate: candidate({ declaredCapabilities: ['tool.invoke'] }),
        assessment: assessment({ capabilities: [] }),
      },
    ]);
    expect(manifests).toHaveLength(1);
    expect(manifests[0]?.capabilityId).toBe(`${PROVENANCE}:tool.invoke`);
  });

  it('emits the agent itself as the delegable capability when nothing is declared', () => {
    const manifests = buildDelegatedCapabilityManifests(AGENT_ID, [
      { candidate: candidate(), assessment: assessment({ capabilities: [] }) },
    ]);
    expect(manifests).toHaveLength(1);
    expect(manifests[0]?.capabilityId).toBe(`${PROVENANCE}:agent`);
  });

  it('returns nothing without a usable agent id', () => {
    expect(buildDelegatedCapabilityManifests('', [{ candidate: candidate(), assessment: assessment() }])).toEqual([]);
    expect(buildDelegatedCapabilityManifests('   ', [{ candidate: candidate(), assessment: assessment() }])).toEqual([]);
    expect(buildDelegatedCapabilityManifests(AGENT_ID, [])).toEqual([]);
  });

  it('preserves the declared cost under any of the house cost keys, fail-closed on negative', () => {
    const feeHint = buildDelegatedCapabilityManifests(AGENT_ID, [
      { candidate: candidate({ rawManifest: { feeHint: 3 } }), assessment: assessment() },
    ]);
    expect(feeHint[0]?.estimatedCostHint).toBe(3);

    const negative = buildDelegatedCapabilityManifests(AGENT_ID, [
      { candidate: candidate({ rawManifest: { costHint: -5 } }), assessment: assessment() },
    ]);
    expect(negative[0]?.estimatedCostHint).toBeUndefined();
  });

  it('deduplicates repeated capability ids across candidates of the same agent', () => {
    const manifests = buildDelegatedCapabilityManifests(AGENT_ID, [
      { candidate: candidate(), assessment: assessment({ capabilities: ['tool.search'] }) },
      { candidate: candidate({ fingerprint: 'b'.repeat(64) }), assessment: assessment({ capabilities: ['tool.search'] }) },
    ]);
    expect(manifests).toHaveLength(1);
  });

  it('preserves the declared exit schema alongside the entry schema', () => {
    const manifests = buildDelegatedCapabilityManifests(AGENT_ID, [
      {
        candidate: candidate({
          rawManifest: { inputContract: { kind: 'request' }, outputContract: { kind: 'response' } },
        }),
        assessment: assessment(),
      },
    ]);
    expect(manifests[0]?.inputContract).toEqual({ kind: 'request' });
    expect(manifests[0]?.outputContract).toEqual({ kind: 'response' });
  });
});
