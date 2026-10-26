import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DiscoveryAggregatorService } from '../../../src/infrastructure/discovery/DiscoveryAggregatorService.js';
import type { DiscoverySourcePlan } from '../../../src/infrastructure/discovery/DiscoveryAggregatorService.js';
import {
  DEFAULT_DISCOVERY_CACHE_TTL_MS,
  ExternalAgentDiscoveryCacheStore,
} from '../../../src/infrastructure/discovery/ExternalAgentDiscoveryCacheStore.js';
import type { DiscoveredAgentCandidate } from '../../../src/domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import type { DiscoveryCollectionResult, DiscoverySource } from '../../../src/domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoverySourceKind } from '../../../src/domain/external-agents/discovery/DiscoverySourceKind.js';

const BASE_MS = Date.parse('2026-06-01T12:00:00.000Z');

function candidate(
  fingerprint: string,
  sourceKind: DiscoverySourceKind,
  evidence: string,
): DiscoveredAgentCandidate {
  return { fingerprint, sourceKind, evidence: [evidence] };
}

function delayedSource(
  sourceKind: DiscoverySourceKind,
  one: DiscoveredAgentCandidate,
  ms: number,
): DiscoverySource {
  return {
    sourceKind,
    collect: () =>
      new Promise<DiscoveryCollectionResult>((resolve) => {
        setTimeout(() => resolve({ candidates: [one], warnings: [] }), ms);
      }),
  };
}

class CountingSource implements DiscoverySource {
  public collectCalls = 0;

  public constructor(
    public readonly sourceKind: DiscoverySourceKind,
    private readonly deliver: () => DiscoveryCollectionResult,
  ) {}

  public collect(): Promise<DiscoveryCollectionResult> {
    this.collectCalls += 1;
    return Promise.resolve(this.deliver());
  }
}

describe('DiscoveryAggregatorService (discovery P1.b.2)', () => {
  let tempDir: string;
  let dbPath: string;
  let nowMs: number;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-discovery-aggregator-test-'));
    dbPath = path.join(tempDir, 'discovery-cache.sqlite');
    nowMs = BASE_MS;
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  const clock = (): Date => new Date(nowMs);

  function makeCacheStore(): ExternalAgentDiscoveryCacheStore {
    return new ExternalAgentDiscoveryCacheStore({ projectRoot: tempDir, dbPath, now: clock });
  }

  it('merges candidates from sources that answer simultaneously', async () => {
    const aggregator = new DiscoveryAggregatorService({ now: clock });
    const plans: DiscoverySourcePlan[] = [
      { source: delayedSource('workspace-manifest', candidate('a'.repeat(64), 'workspace-manifest', 'ws'), 10) },
      { source: delayedSource('mcp-config', candidate('b'.repeat(64), 'mcp-config', 'mcp'), 10) },
      { source: delayedSource('local-registry', candidate('c'.repeat(64), 'local-registry', 'registry'), 10) },
    ];

    const result = await aggregator.aggregate(plans);

    expect(result.batch.candidates).toHaveLength(3);
    expect(result.batch.batchId).toMatch(/^disc-batch-2026-06-01T12-00-00-000Z-[a-f0-9]{8}$/);
    expect(result.batch.collectedAt).toBe(new Date(BASE_MS).toISOString());
    expect(result.warnings).toEqual([]);
    expect(result.perSource.map((outcome) => outcome.candidateCount)).toEqual([1, 1, 1]);
    expect(result.perSource.map((outcome) => outcome.sourceKind)).toEqual([
      'workspace-manifest',
      'mcp-config',
      'local-registry',
    ]);
  });

  it('survives a source that throws while the others deliver', async () => {
    const aggregator = new DiscoveryAggregatorService({ now: clock });
    const exploding: DiscoverySource = {
      sourceKind: 'mcp-config',
      collect: () => Promise.reject(new Error('socket hang up')),
    };

    const result = await aggregator.aggregate([
      { source: delayedSource('workspace-manifest', candidate('a'.repeat(64), 'workspace-manifest', 'ws'), 5) },
      { source: exploding },
      { source: delayedSource('local-registry', candidate('b'.repeat(64), 'local-registry', 'registry'), 5) },
    ]);

    expect(result.perSource[1]?.candidateCount).toBe(0);
    expect(result.perSource[1]?.warnings[0]).toContain('discovery source "mcp-config" failed: socket hang up');
    expect(result.batch.candidates).toHaveLength(2);
    expect(result.warnings).toHaveLength(1);
  });

  it('times out a source that never answers while the others deliver', async () => {
    const aggregator = new DiscoveryAggregatorService({ now: clock, sourceTimeoutMs: 50 });
    const never: DiscoverySource = {
      sourceKind: 'network-service',
      collect: () => new Promise<DiscoveryCollectionResult>(() => undefined),
    };

    const result = await aggregator.aggregate([
      { source: never },
      { source: delayedSource('local-registry', candidate('b'.repeat(64), 'local-registry', 'registry'), 5) },
    ]);

    expect(result.perSource[0]?.candidateCount).toBe(0);
    expect(result.perSource[0]?.warnings[0]).toContain('timed out after 50ms');
    expect(result.batch.candidates).toHaveLength(1);
  });

  it('unifies the same agent reported by different sources by fingerprint', async () => {
    const aggregator = new DiscoveryAggregatorService({ now: clock });
    const fingerprint = 'a'.repeat(64);

    const result = await aggregator.aggregate([
      {
        source: new CountingSource('workspace-manifest', () => ({
          candidates: [candidate(fingerprint, 'workspace-manifest', 'found in workspace')],
          warnings: [],
        })),
      },
      {
        source: new CountingSource('local-registry', () => ({
          candidates: [candidate(fingerprint, 'local-registry', 'registered locally')],
          warnings: [],
        })),
      },
    ]);

    expect(result.batch.candidates).toHaveLength(1);
    expect(result.batch.candidates[0]?.sourceKind).toBe('workspace-manifest');
    expect(result.batch.candidates[0]?.evidence).toEqual(['found in workspace']);
    expect(result.perSource.map((outcome) => outcome.candidateCount)).toEqual([1, 1]);
  });

  it('skips the source when the cache holds the unchanged path+mtime', async () => {
    const store = makeCacheStore();
    const source = new CountingSource('local-registry', () => ({
      candidates: [candidate('f'.repeat(64), 'local-registry', 'registered locally')],
      warnings: [],
    }));
    const aggregator = new DiscoveryAggregatorService({ cacheStore: store, now: clock });
    const plan: DiscoverySourcePlan = { source, probeTarget: { path: '/opt/agent.bin', mtimeMs: 1000 } };

    const first = await aggregator.aggregate([plan]);
    expect(source.collectCalls).toBe(1);
    expect(first.perSource[0]?.servedFromCache).toBe(false);
    expect(first.batch.candidates).toHaveLength(1);

    const second = await aggregator.aggregate([plan]);
    expect(source.collectCalls).toBe(1);
    expect(second.perSource[0]?.servedFromCache).toBe(true);
    expect(second.batch.candidates).toHaveLength(1);
    expect(second.batch.candidates[0]?.fingerprint).toBe('f'.repeat(64));
    expect(second.warnings.join(' ')).toContain('served from discovery cache');

    store.close();
  });

  it('re-probes when the cached entry went stale', async () => {
    const store = makeCacheStore();
    const source = new CountingSource('local-registry', () => ({
      candidates: [candidate('f'.repeat(64), 'local-registry', 'registered locally')],
      warnings: [],
    }));
    const aggregator = new DiscoveryAggregatorService({ cacheStore: store, now: clock });
    const plan: DiscoverySourcePlan = { source, probeTarget: { path: '/opt/agent.bin', mtimeMs: 1000 } };

    await aggregator.aggregate([plan]);
    nowMs = BASE_MS + DEFAULT_DISCOVERY_CACHE_TTL_MS + 1;

    const second = await aggregator.aggregate([plan]);
    expect(source.collectCalls).toBe(2);
    expect(second.perSource[0]?.servedFromCache).toBe(false);

    store.close();
  });

  it('re-probes when the file mtime changed', async () => {
    const store = makeCacheStore();
    const source = new CountingSource('local-registry', () => ({
      candidates: [candidate('f'.repeat(64), 'local-registry', 'registered locally')],
      warnings: [],
    }));
    const aggregator = new DiscoveryAggregatorService({ cacheStore: store, now: clock });

    await aggregator.aggregate([{ source, probeTarget: { path: '/opt/agent.bin', mtimeMs: 1000 } }]);
    const second = await aggregator.aggregate([{ source, probeTarget: { path: '/opt/agent.bin', mtimeMs: 2000 } }]);

    expect(source.collectCalls).toBe(2);
    expect(second.perSource[0]?.servedFromCache).toBe(false);

    store.close();
  });

  it('caches the first candidate as representative and says so', async () => {
    const store = makeCacheStore();
    const source = new CountingSource('workspace-manifest', () => ({
      candidates: [
        candidate('a'.repeat(64), 'workspace-manifest', 'first'),
        candidate('b'.repeat(64), 'workspace-manifest', 'second'),
        candidate('c'.repeat(64), 'workspace-manifest', 'third'),
      ],
      warnings: [],
    }));
    const aggregator = new DiscoveryAggregatorService({ cacheStore: store, now: clock });
    const plan: DiscoverySourcePlan = { source, probeTarget: { path: '/workspace', mtimeMs: 1 } };

    const first = await aggregator.aggregate([plan]);
    expect(first.batch.candidates).toHaveLength(3);
    expect(first.warnings.join(' ')).toContain('caching the first as representative');

    const second = await aggregator.aggregate([plan]);
    expect(source.collectCalls).toBe(1);
    expect(second.batch.candidates).toHaveLength(1);
    expect(second.batch.candidates[0]?.fingerprint).toBe('a'.repeat(64));

    store.close();
  });

  it('never lets a cache failure hide the collected candidates', async () => {
    const store = makeCacheStore();
    const source = new CountingSource('local-registry', () => ({
      candidates: [candidate('f'.repeat(64), 'local-registry', 'registered locally')],
      warnings: [],
    }));
    const aggregator = new DiscoveryAggregatorService({ cacheStore: store, now: clock });

    const result = await aggregator.aggregate([{ source, probeTarget: { path: '', mtimeMs: 1 } }]);

    expect(source.collectCalls).toBe(1);
    expect(result.batch.candidates).toHaveLength(1);
    expect(result.warnings.join(' ')).toContain('discovery cache write failed');

    store.close();
  });

  it('returns an empty batch when no plans are given', async () => {
    const aggregator = new DiscoveryAggregatorService({ now: clock });
    const result = await aggregator.aggregate([]);
    expect(result.batch.candidates).toEqual([]);
    expect(result.perSource).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('rejects a non-positive source timeout at construction', () => {
    expect(() => new DiscoveryAggregatorService({ sourceTimeoutMs: 0 })).toThrow();
    expect(() => new DiscoveryAggregatorService({ sourceTimeoutMs: -1 })).toThrow();
    expect(() => new DiscoveryAggregatorService({ sourceTimeoutMs: Number.NaN })).toThrow();
  });
});
