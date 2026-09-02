import { describe, it, expect } from 'vitest';
import { TransportProbeService } from '../../../src/application/external-agents/TransportProbeService.js';
import type { TransportProbe } from '../../../src/application/external-agents/TransportProbeService.js';
import type { TransportProbeDetail, TransportProbeRequest } from '../../../src/domain/external-agents/TransportProbeResult.js';

function okDetail(kind: TransportProbeDetail['kind'], latencyMs: number): TransportProbeDetail {
  return { kind, status: 'ok', at: new Date().toISOString(), latencyMs, error: null, metadata: {} };
}

function requestFor(kind: TransportProbeDetail['kind']): TransportProbeRequest {
  return { kind, command: null, args: null, endpoint: null, cwd: null };
}

describe('TransportProbeService', () => {
  it('returns unavailable when no probe is registered for the kind', async () => {
    const service = new TransportProbeService({ probes: {} });
    const detail = await service.probeOne(requestFor('acp'));
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('No probe registered');
  });

  it('delegates to the registered probe for the matching kind', async () => {
    const calls: string[] = [];
    const fakeProbe: TransportProbe = {
      kind: 'http',
      probe: async (request) => {
        calls.push(request.kind);
        return okDetail('http', 42);
      },
    };
    const service = new TransportProbeService({ probes: { http: fakeProbe } });
    const detail = await service.probeOne(requestFor('http'));
    expect(detail.status).toBe('ok');
    expect(detail.latencyMs).toBe(42);
    expect(calls).toEqual(['http']);
  });

  it('converts a throwing probe into an unavailable outcome (no silent catch, no crash)', async () => {
    const failingProbe: TransportProbe = {
      kind: 'cli',
      probe: async () => {
        throw new Error('boom in probe internals');
      },
    };
    const service = new TransportProbeService({ probes: { cli: failingProbe } });
    const detail = await service.probeOne(requestFor('cli'));
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('boom in probe internals');
  });

  it('probeAll runs all probes and returns outcomes in input order', async () => {
    const service = new TransportProbeService({
      probes: {
        acp: { kind: 'acp', probe: async () => okDetail('acp', 10) },
        cli: { kind: 'cli', probe: async () => okDetail('cli', 20) },
      },
    });
    const details = await service.probeAll([requestFor('acp'), requestFor('cli')]);
    expect(details.map((d) => d.kind)).toEqual(['acp', 'cli']);
    expect(details.every((d) => d.status === 'ok')).toBe(true);
  });

  it('probeAll keeps going when one kind has no registered probe', async () => {
    const service = new TransportProbeService({
      probes: {
        mcp: { kind: 'mcp', probe: async () => okDetail('mcp', 30) },
      },
    });
    const details = await service.probeAll([requestFor('mcp'), requestFor('http')]);
    expect(details[0].status).toBe('ok');
    expect(details[1].status).toBe('unavailable');
    expect(details[1].error).toContain('No probe registered');
  });

  it('probeCandidate probes all four transport kinds with shared hints', async () => {
    const seen: TransportProbeRequest[] = [];
    const makeProbe = (kind: TransportProbeDetail['kind']): TransportProbe => ({
      kind,
      probe: async (request) => {
        seen.push(request);
        return okDetail(kind, 5);
      },
    });
    const service = new TransportProbeService({
      probes: { acp: makeProbe('acp'), mcp: makeProbe('mcp'), http: makeProbe('http'), cli: makeProbe('cli') },
    });
    const details = await service.probeCandidate({ command: 'sample-agent-cli', endpoint: null });
    expect(details).toHaveLength(4);
    for (const request of seen) {
      expect(request.command).toBe('sample-agent-cli');
    }
  });
});
