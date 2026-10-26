import type { DiscoveryCollectionResult, DiscoverySource } from '../../../src/domain/external-agents/discovery/DiscoverySource.js';
import { collectFromDiscoverySource } from '../../../src/domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoverySourceKind } from '../../../src/domain/external-agents/discovery/DiscoverySourceKind.js';

const CANDIDATE: Record<string, unknown> = {
  fingerprint: 'c'.repeat(64),
  sourceKind: 'local-registry',
  evidence: ['registry file listed the agent profile'],
};

class HealthyStubSource implements DiscoverySource {
  readonly sourceKind: DiscoverySourceKind = 'mcp-config';
  public constructor(private readonly result: DiscoveryCollectionResult) {}
  public collect(): Promise<DiscoveryCollectionResult> {
    return Promise.resolve(this.result);
  }
}

class ExplodingStubSource implements DiscoverySource {
  readonly sourceKind: DiscoverySourceKind = 'http-openapi';
  public constructor(private readonly error: unknown) {}
  public collect(): Promise<DiscoveryCollectionResult> {
    return Promise.reject(this.error);
  }
}

class GarbageStubSource implements DiscoverySource {
  readonly sourceKind: DiscoverySourceKind = 'running-daemon';
  public constructor(private readonly payload: unknown) {}
  public collect(): Promise<DiscoveryCollectionResult> {
    return Promise.resolve(this.payload as DiscoveryCollectionResult);
  }
}

describe('DiscoverySource fail-soft contract (discovery P1.b.1)', () => {
  it('passes healthy collections through untouched', async () => {
    const result = await collectFromDiscoverySource(
      new HealthyStubSource({
        candidates: [CANDIDATE as DiscoveryCollectionResult['candidates'][number]],
        warnings: ['mcp config parsed with 3 servers'],
      }),
    );
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.fingerprint).toBe('c'.repeat(64));
    expect(result.warnings).toEqual(['mcp config parsed with 3 servers']);
  });

  it('never propagates a throwing collect(): error becomes a one-sentence warning', async () => {
    const result = await collectFromDiscoverySource(new ExplodingStubSource(new Error('connection refused')));
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('http-openapi');
    expect(result.warnings[0]).toContain('connection refused');
  });

  it('stringifies non-Error rejections into the warning receipt', async () => {
    const result = await collectFromDiscoverySource(new ExplodingStubSource('socket hang up'));
    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('socket hang up');
  });

  it('treats a malformed collection as an offline source, never as a crash', async () => {
    const nullResult = await collectFromDiscoverySource(new GarbageStubSource(null));
    expect(nullResult.candidates).toEqual([]);
    expect(nullResult.warnings[0]).toContain('malformed collection');

    const noListResult = await collectFromDiscoverySource(new GarbageStubSource({ candidates: 'nope' }));
    expect(noListResult.candidates).toEqual([]);
    expect(noListResult.warnings[0]).toContain('malformed candidate list');
  });

  it('drops structurally invalid candidates fail-closed with a counted receipt', async () => {
    const hostile: unknown = JSON.parse(
      `{"fingerprint":"${'d'.repeat(64)}","sourceKind":"acp-port","evidence":["x"],"__proto__":{"polluted":true}}`,
    );
    const result = await collectFromDiscoverySource(
      new GarbageStubSource({
        candidates: [CANDIDATE, { junk: true }, 'not-an-object', hostile],
        warnings: ['source note', ''],
      }),
    );
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.sourceKind).toBe('local-registry');
    expect(result.warnings).toEqual(['source note', 'discovery source "running-daemon" dropped 3 invalid candidate(s) fail-closed']);
  });

  it('filters non-string warnings from a sloppy source', async () => {
    const result = await collectFromDiscoverySource(
      new GarbageStubSource({ candidates: [CANDIDATE], warnings: [42, 'ok', null] }),
    );
    expect(result.candidates).toHaveLength(1);
    expect(result.warnings).toEqual(['ok']);
  });
});
