import { AcpPortDiscoverySource } from '../../../src/infrastructure/discovery/AcpPortDiscoverySource.js';

describe('AcpPortDiscoverySource (discovery P1.b.3)', () => {
  it('reports an honest warning when no ACP ports are configured', async () => {
    const source = new AcpPortDiscoverySource({});
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toEqual(['no ACP ports configured']);
  });

  it('serves a candidate with the initialize result when the handshake answers', async () => {
    const source = new AcpPortDiscoverySource({
      ports: [7742],
      probeTcp: async () => true,
      handshake: async () => ({ ok: true, result: { protocolVersion: 1, authMethods: [{ name: 'token' }] } }),
    });

    const result = await source.collect();
    expect(result.warnings).toEqual([]);
    expect(result.candidates).toHaveLength(1);
    const candidate = result.candidates[0];
    expect(candidate?.sourceKind).toBe('acp-port');
    expect(candidate?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(candidate?.evidence[0]).toContain('ACP initialize handshake answered on 127.0.0.1:7742');
    const manifest = candidate?.rawManifest as Record<string, unknown> | undefined;
    expect(manifest?.handshake).toBe('initialize');
    expect(manifest?.protocolVersion).toBe(1);
  });

  it('surfaces an open port without handshake as raw evidence for triage', async () => {
    const source = new AcpPortDiscoverySource({
      ports: [9000],
      probeTcp: async () => true,
      handshake: async () => ({ ok: false, reason: 'no ACP initialize response within 1500ms' }),
    });

    const result = await source.collect();
    expect(result.candidates).toHaveLength(1);
    const candidate = result.candidates[0];
    expect(candidate?.evidence[0]).toContain('open but no ACP initialize response arrived');
    const manifest = candidate?.rawManifest as Record<string, unknown> | undefined;
    expect(manifest?.tcpOpen ?? manifest?.handshake).toBeDefined();
    expect((manifest?.reason as string | undefined) ?? '').toContain('no ACP initialize response');
  });

  it('skips closed ports silently and never fails the run', async () => {
    const source = new AcpPortDiscoverySource({
      ports: [7001, 7002],
      probeTcp: async () => false,
      handshake: async () => ({ ok: true, result: {} }),
    });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('degrades probe and handshake failures into warnings', async () => {
    const source = new AcpPortDiscoverySource({
      ports: [7003, 0, 7004],
      probeTcp: async (_host, port) => {
        if (port === 7003) {
          throw new Error('socket exploded');
        }
        return false;
      },
      handshake: async () => ({ ok: true, result: {} }),
    });

    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings.join(' ')).toContain('acp port probe failed for 127.0.0.1:7003');
    expect(result.warnings.join(' ')).toContain('skipped invalid ACP port');
  });

  it('rejects a non-positive probe timeout at construction', () => {
    expect(() => new AcpPortDiscoverySource({ ports: [7005], timeoutMs: 0 })).toThrow();
    expect(() => new AcpPortDiscoverySource({ ports: [7005], timeoutMs: Number.NaN })).toThrow();
  });
});
