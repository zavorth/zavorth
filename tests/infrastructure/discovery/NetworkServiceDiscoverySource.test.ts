import { NetworkServiceDiscoverySource } from '../../../src/infrastructure/discovery/NetworkServiceDiscoverySource.js';

describe('NetworkServiceDiscoverySource (discovery P1.b.3)', () => {
  it('stays opt-in: disabled by default with an honest warning', async () => {
    const source = new NetworkServiceDiscoverySource({ targets: ['127.0.0.1:8080'] });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toEqual(['network service scan is opt-in and disabled by default']);
  });

  it('reports when enabled without targets', async () => {
    const source = new NetworkServiceDiscoverySource({ enabled: true });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toEqual(['network service scan enabled but no targets configured']);
  });

  it('serves a raw candidate for every target that answers the TCP probe', async () => {
    const source = new NetworkServiceDiscoverySource({
      enabled: true,
      targets: ['127.0.0.1:8080', '127.0.0.1:9999'],
      probeTcp: async (_host, port) => port === 8080,
    });

    const result = await source.collect();
    expect(result.warnings).toEqual([]);
    expect(result.candidates).toHaveLength(1);
    const candidate = result.candidates[0];
    expect(candidate?.sourceKind).toBe('network-service');
    expect(candidate?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(candidate?.evidence[0]).toContain('TCP probe answered on 127.0.0.1:8080');
    expect(candidate?.rawManifest).toEqual({ host: '127.0.0.1', port: 8080, tcpOpen: true });
  });

  it('skips closed ports silently — a closed door is not a failure', async () => {
    const source = new NetworkServiceDiscoverySource({
      enabled: true,
      targets: ['127.0.0.1:9999'],
      probeTcp: async () => false,
    });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('skips invalid targets and degrades probe failures into warnings', async () => {
    const source = new NetworkServiceDiscoverySource({
      enabled: true,
      targets: ['no-port-here', '127.0.0.1:7000'],
      probeTcp: async () => {
        throw new Error('unreachable');
      },
    });

    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings.join(' ')).toContain('skipped invalid network target: no-port-here');
    expect(result.warnings.join(' ')).toContain('network probe failed for 127.0.0.1:7000: unreachable');
  });

  it('rejects a non-positive probe timeout at construction', () => {
    expect(() => new NetworkServiceDiscoverySource({ enabled: true, timeoutMs: 0 })).toThrow();
    expect(() => new NetworkServiceDiscoverySource({ enabled: true, timeoutMs: -1 })).toThrow();
  });
});
