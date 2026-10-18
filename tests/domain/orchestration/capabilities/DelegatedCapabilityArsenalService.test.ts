import { DelegatedCapabilityArsenalService } from '../../../../src/domain/orchestration/capabilities/DelegatedCapabilityArsenalService.js';
import type {
  DeclarativeCapabilityManifest,
  ICapabilitySearchPort,
  ScoredCapabilityMatch,
} from '../../../../src/domain/ecosystem/domain/contracts/ICapabilitySearchPort.js';
import { LocalDeterministicSearchAdapter } from '../../../../src/domain/ecosystem/infrastructure/retrieval/LocalDeterministicSearchAdapter.js';
import { manifest } from './DelegatedCapabilityManifest.fixture.js';

function stubPort() {
  const indexed: DeclarativeCapabilityManifest[][] = [];
  let results: ScoredCapabilityMatch[] = [];
  const port: ICapabilitySearchPort = {
    indexCapabilities: async (batch) => {
      indexed.push([...batch]);
    },
    search: async () => results,
  };
  return {
    port,
    indexed,
    setResults: (next: ScoredCapabilityMatch[]) => {
      results = next;
    },
  };
}

describe('DelegatedCapabilityArsenalService (P1.c live mirror + port wiring)', () => {
  it('publishes into the REAL house retrieval adapter and joins search results with provenance', async () => {
    const arsenal = new DelegatedCapabilityArsenalService({ port: new LocalDeterministicSearchAdapter() });
    await arsenal.publish([
      manifest({
        description: 'Reconciles quarterly invoice reconciliation statements for the finance team.',
      }),
    ]);

    const matches = await arsenal.search('invoice reconciliation');
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(matches[0]?.manifest.capabilityId).toBe('external:discovery-demo-cli:tool.search');
    expect(matches[0]?.manifest.provenance).toBe('external:discovery-demo-cli');
    expect(matches[0]?.match.capabilityId).toBe('external:discovery-demo-cli:tool.search');
  });

  it('indexes only the base retrieval projection through the port', async () => {
    const { port, indexed } = stubPort();
    const arsenal = new DelegatedCapabilityArsenalService({ port });

    const accepted = await arsenal.publish([manifest()]);
    expect(accepted).toBe(1);
    expect(indexed).toHaveLength(1);
    const projected = indexed[0]?.[0] as Record<string, unknown>;
    expect(projected.capabilityId).toBe('external:discovery-demo-cli:tool.search');
    expect(projected.provenance).toBeUndefined();
    expect(projected.sourceFingerprint).toBeUndefined();
    expect(projected.operationalConstraints).toBeUndefined();
  });

  it('rejects structurally invalid manifests fail-closed', async () => {
    const { port, indexed } = stubPort();
    const arsenal = new DelegatedCapabilityArsenalService({ port });

    const accepted = await arsenal.publish([
      { junk: true } as unknown as DelegatedCapabilityManifest,
      manifest(),
    ]);
    expect(accepted).toBe(1);
    expect(arsenal.list()).toHaveLength(1);
    expect(indexed[0]).toHaveLength(1);
  });

  it('resolves exact capability ids and returns null for unknown ones', async () => {
    const arsenal = new DelegatedCapabilityArsenalService({ port: stubPort().port });
    await arsenal.publish([manifest()]);

    expect(arsenal.resolve('external:discovery-demo-cli:tool.search')?.provenance).toBe('external:discovery-demo-cli');
    expect(arsenal.resolve('  external:discovery-demo-cli:tool.search  ')?.name).toBe('tool.search');
    expect(arsenal.resolve('external:discovery-demo-cli:tool.missing')).toBeNull();
    expect(arsenal.resolve('')).toBeNull();
  });

  it('removes evicted agents from the live mirror even though the port still has them indexed', async () => {
    const arsenal = new DelegatedCapabilityArsenalService({ port: new LocalDeterministicSearchAdapter() });
    await arsenal.publish([
      manifest({
        capabilityId: 'external:agent-a:reconcile',
        provenance: 'external:agent-a',
        description: 'Runs invoice reconciliation for external ledgers.',
      }),
      manifest({
        capabilityId: 'external:agent-b:deploy',
        provenance: 'external:agent-b',
        description: 'Performs kube deployment of cluster workloads.',
      }),
    ]);

    expect((await arsenal.search('invoice reconciliation')).length).toBeGreaterThanOrEqual(1);

    const removed = arsenal.evict('agent-a');
    expect(removed).toBe(1);

    // Mirror alive: agent-a is out even though the retrieval index still
    // returns its id — the disconnected agent left the search surface.
    const afterEvict = await arsenal.search('invoice reconciliation');
    expect(afterEvict.filter((entry) => entry.manifest.provenance === 'external:agent-a')).toEqual([]);
    const survivors = await arsenal.search('kube deployment');
    expect(survivors.length).toBeGreaterThanOrEqual(1);
    expect(survivors[0]?.manifest.provenance).toBe('external:agent-b');
  });

  it('overwrites on republish so reconnecting refreshes the live catalog', async () => {
    const arsenal = new DelegatedCapabilityArsenalService({ port: stubPort().port });
    await arsenal.publish([manifest({ estimatedCostHint: 1 })]);
    await arsenal.publish([manifest({ estimatedCostHint: 2 })]);

    expect(arsenal.list()).toHaveLength(1);
    expect(arsenal.resolve('external:discovery-demo-cli:tool.search')?.estimatedCostHint).toBe(2);
  });

  it('joins the agent health facet into search results when a ledger is wired', async () => {
    const facet = {
      agentId: 'discovery-demo-cli',
      health: 'degraded' as const,
      lastFailure: { kind: 'transient-failure' as const, at: 123, summary: 'socket hang up' },
      observedTechnicalOutcomes: 1,
    };
    const { port, setResults } = stubPort();
    setResults([
      {
        capabilityId: 'external:discovery-demo-cli:tool.search',
        score: 1,
        matchKind: 'lexical',
        provenance: 'local-deterministic',
      },
    ]);
    const arsenal = new DelegatedCapabilityArsenalService({
      port,
      health: {
        healthFacetForAgent: (agentId: string) =>
          agentId === 'discovery-demo-cli' ? facet : null,
      },
    });
    await arsenal.publish([manifest()]);

    const matches = await arsenal.search('anything');
    expect(matches[0]?.healthFacet).toEqual(facet);
  });

  it('returns null health facets when no ledger is wired', async () => {
    const { port, setResults } = stubPort();
    setResults([
      {
        capabilityId: 'external:discovery-demo-cli:tool.search',
        score: 1,
        matchKind: 'lexical',
        provenance: 'local-deterministic',
      },
    ]);
    const arsenal = new DelegatedCapabilityArsenalService({ port });
    await arsenal.publish([manifest()]);

    const matches = await arsenal.search('anything');
    expect(matches[0]?.healthFacet).toBeNull();
  });

  it('isolates health facets per agent inside one search answer', async () => {
    const { port, setResults } = stubPort();
    setResults([
      {
        capabilityId: 'external:agent-a:reconcile',
        score: 0.9,
        matchKind: 'lexical',
        provenance: 'local-deterministic',
      },
      {
        capabilityId: 'external:agent-b:deploy',
        score: 0.8,
        matchKind: 'lexical',
        provenance: 'local-deterministic',
      },
    ]);
    const arsenal = new DelegatedCapabilityArsenalService({
      port,
      health: {
        healthFacetForAgent: (agentId: string) =>
          agentId === 'agent-a'
            ? { agentId, health: 'ok', lastFailure: null, observedTechnicalOutcomes: 0 }
            : { agentId, health: 'offline', lastFailure: { kind: 'transient-failure', at: 9, summary: 'connection refused' }, observedTechnicalOutcomes: 3 },
      },
    });
    await arsenal.publish([
      manifest({ capabilityId: 'external:agent-a:reconcile', provenance: 'external:agent-a', description: 'runs invoice reconciliation' }),
      manifest({ capabilityId: 'external:agent-b:deploy', provenance: 'external:agent-b', description: 'performs kube deployment' }),
    ]);

    const matches = await arsenal.search('anything');
    expect(matches[0]?.healthFacet?.health).toBe('ok');
    expect(matches[1]?.healthFacet?.health).toBe('offline');
  });
});
