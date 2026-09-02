import { describe, it, expect } from 'vitest';
import { TransportNegotiationService } from '../../../src/application/external-agents/TransportNegotiationService.js';
import { TransportProbeService } from '../../../src/application/external-agents/TransportProbeService.js';
import type { TransportProbe } from '../../../src/application/external-agents/TransportProbeService.js';
import type { TransportProbeDetail, TransportProbeRequest } from '../../../src/domain/external-agents/TransportProbeResult.js';

function probeOf(kind: TransportProbeDetail['kind'], status: TransportProbeDetail['status'], latencyMs = 10): TransportProbe {
  return {
    kind,
    probe: async (request: TransportProbeRequest) => ({
      kind: request.kind,
      status,
      at: '2026-08-31T00:00:00.000Z',
      latencyMs,
      error: status === 'ok' ? null : `${status}`,
      metadata: {},
    }),
  };
}

const input = { command: 'sample-agent-cli', endpoint: 'http://127.0.0.1:9000' };

describe('TransportNegotiationService', () => {
  it('builds a chain ordered by richness when multiple transports are reachable', async () => {
    const probeService = new TransportProbeService({
      probes: {
        acp: probeOf('acp', 'ok', 30),
        mcp: probeOf('mcp', 'ok', 20),
        http: probeOf('http', 'ok', 10),
        cli: probeOf('cli', 'ok', 5),
      },
    });
    const service = new TransportNegotiationService({ probeService });
    const result = await service.negotiate(input);
    expect(result.chain).not.toBeNull();
    expect(result.chain?.transports.map((t) => t.kind)).toEqual(['acp', 'mcp', 'http', 'cli']);
    expect(result.accepted).toHaveLength(4);
    expect(result.rejected).toHaveLength(0);
    expect(result.negotiatedAt).toBeTruthy();
  });

  it('keeps only ok probes in the chain; degraded/unavailable are rejected', async () => {
    const probeService = new TransportProbeService({
      probes: {
        acp: probeOf('acp', 'unavailable'),
        mcp: probeOf('mcp', 'degraded'),
        http: probeOf('http', 'unavailable'),
        cli: probeOf('cli', 'ok'),
      },
    });
    const service = new TransportNegotiationService({ probeService });
    const result = await service.negotiate(input);
    expect(result.chain?.transports.map((t) => t.kind)).toEqual(['cli']);
    expect(result.rejected.map((d) => d.kind).sort()).toEqual(['acp', 'http', 'mcp']);
    expect(result.rejected.every((d) => d.error !== null)).toBe(true);
  });

  it('returns a null chain when no transport is reachable (fail closed)', async () => {
    const probeService = new TransportProbeService({
      probes: {
        acp: probeOf('acp', 'unavailable'),
        mcp: probeOf('mcp', 'unavailable'),
        http: probeOf('http', 'unavailable'),
        cli: probeOf('cli', 'unavailable'),
      },
    });
    const service = new TransportNegotiationService({ probeService });
    const result = await service.negotiate(input);
    expect(result.chain).toBeNull();
    expect(result.accepted).toHaveLength(0);
    expect(result.rejected).toHaveLength(4);
  });

  it('probes all four transports using the shared hints', async () => {
    const seen: TransportProbeRequest[] = [];
    const makeProbe = (kind: TransportProbeDetail['kind']): TransportProbe => ({
      kind,
      probe: async (request: TransportProbeRequest) => {
        seen.push(request);
        return { kind: request.kind, status: 'unavailable', at: '', latencyMs: null, error: 'test', metadata: {} };
      },
    });
    const service = new TransportNegotiationService({
      probeService: new TransportProbeService({
        probes: { acp: makeProbe('acp'), mcp: makeProbe('mcp'), http: makeProbe('http'), cli: makeProbe('cli') },
      }),
    });
    await service.negotiate(input);
    expect(seen).toHaveLength(4);
    for (const request of seen) {
      expect(request.command).toBe('sample-agent-cli');
      expect(request.endpoint).toBe('http://127.0.0.1:9000');
    }
  });
});
