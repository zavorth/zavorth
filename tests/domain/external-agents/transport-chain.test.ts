import { describe, it, expect } from 'vitest';
import {
  buildTransportChain,
  compareTransportKinds,
  sanitizeTransportChain,
} from '../../../src/domain/external-agents/TransportChain.js';
import type { TransportProbeDetail } from '../../../src/domain/external-agents/TransportProbeResult.js';

function probe(kind: TransportProbeDetail['kind'], status: TransportProbeDetail['status'] = 'ok'): TransportProbeDetail {
  return { kind, status, at: '2026-08-31T00:00:00.000Z', latencyMs: 10, error: null, metadata: {} };
}

const hints = { command: 'agent', args: ['run'], endpoint: 'http://127.0.0.1:9000', promptMode: 'arg' as const };

describe('buildTransportChain', () => {
  it('keeps only reachable (ok) probes', () => {
    const chain = buildTransportChain(
      [probe('acp'), probe('cli', 'unavailable'), probe('http', 'degraded')],
      hints,
    );
    expect(chain.transports.map((t) => t.kind)).toEqual(['acp']);
  });

  it('orders by descending richness (acp > mcp > http > cli)', () => {
    const chain = buildTransportChain(
      [probe('cli'), probe('http'), probe('mcp'), probe('acp')],
      hints,
    );
    expect(chain.transports.map((t) => t.kind)).toEqual(['acp', 'mcp', 'http', 'cli']);
  });

  it('dedupes by kind', () => {
    const chain = buildTransportChain([probe('cli'), probe('cli')], hints);
    expect(chain.transports).toHaveLength(1);
  });

  it('returns an empty chain when nothing is reachable (fail closed)', () => {
    const chain = buildTransportChain(
      [probe('acp', 'unavailable'), probe('cli', 'degraded')],
      hints,
    );
    expect(chain.transports).toHaveLength(0);
  });

  it('carries command/args for command transports but not for http', () => {
    const chain = buildTransportChain([probe('cli'), probe('http')], hints);
    const cli = chain.transports.find((t) => t.kind === 'cli');
    const http = chain.transports.find((t) => t.kind === 'http');
    expect(cli?.command).toBe('agent');
    expect(cli?.args).toEqual(['run']);
    expect(http?.command).toBeNull();
    expect(http?.args).toEqual([]);
  });

  it('carries endpoint for http/mcp but not for acp/cli', () => {
    const chain = buildTransportChain([probe('cli'), probe('http'), probe('mcp'), probe('acp')], hints);
    expect(chain.transports.find((t) => t.kind === 'http')?.endpoint).toBe('http://127.0.0.1:9000');
    expect(chain.transports.find((t) => t.kind === 'mcp')?.endpoint).toBe('http://127.0.0.1:9000');
    expect(chain.transports.find((t) => t.kind === 'acp')?.endpoint).toBeNull();
    expect(chain.transports.find((t) => t.kind === 'cli')?.endpoint).toBeNull();
  });

  it('preserves probe metadata on each entry', () => {
    const chain = buildTransportChain([probe('cli')], hints);
    expect(chain.transports[0].lastProbe).toMatchObject({ ok: true, status: 'ok', latencyMs: 10 });
  });
});

describe('compareTransportKinds', () => {
  it('sorts richest first', () => {
    expect(compareTransportKinds('acp', 'cli')).toBeLessThan(0);
    expect(compareTransportKinds('cli', 'acp')).toBeGreaterThan(0);
    expect(compareTransportKinds('http', 'http')).toBe(0);
  });
});

describe('sanitizeTransportChain', () => {
  const legacy = { kind: 'cli' as const, command: 'agent', args: ['run'], endpoint: null, promptMode: 'stdin' as const };

  it('falls back to the legacy adapter as a one-element chain when input is empty', () => {
    const chain = sanitizeTransportChain({ transports: [] }, legacy);
    expect(chain.transports).toHaveLength(1);
    expect(chain.transports[0]).toMatchObject({ kind: 'cli', command: 'agent', args: ['run'] });
    expect(chain.transports[0].lastProbe.ok).toBe(false);
  });

  it('falls back to the legacy adapter when input is null/undefined', () => {
    const chain = sanitizeTransportChain(undefined, legacy);
    expect(chain.transports).toHaveLength(1);
    expect(chain.transports[0].kind).toBe('cli');
  });

  it('drops entries with unknown kinds', () => {
    const chain = sanitizeTransportChain(
      { transports: [{ kind: 'grpc', command: null, args: [], endpoint: null, promptMode: 'stdin', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } }, { kind: 'acp', command: null, args: [], endpoint: null, promptMode: 'stdin', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } }] },
      legacy,
    );
    expect(chain.transports.map((t) => t.kind)).toEqual(['acp']);
  });

  it('dedupes by kind and re-sorts by richness', () => {
    const entry = (kind: string) => ({
      kind,
      command: null,
      args: [],
      endpoint: null,
      promptMode: 'stdin' as const,
      lastProbe: { ok: true, status: 'ok' as const, at: '2026-08-31T00:00:00.000Z', latencyMs: 1, error: null },
    });
    const chain = sanitizeTransportChain(
      { transports: [entry('cli'), entry('acp'), entry('cli')] },
      legacy,
    );
    expect(chain.transports.map((t) => t.kind)).toEqual(['acp', 'cli']);
  });

  it('inherits legacy fields when an entry omits them', () => {
    const chain = sanitizeTransportChain(
      { transports: [{ kind: 'acp', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } }] },
      legacy,
    );
    expect(chain.transports[0].command).toBe('agent');
    expect(chain.transports[0].args).toEqual(['run']);
    expect(chain.transports[0].endpoint).toBeNull();
  });

  it('keeps explicit empty args instead of inheriting (present means intentional)', () => {
    const chain = sanitizeTransportChain(
      { transports: [{ kind: 'acp', command: null, args: [], endpoint: null, promptMode: 'stdin', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } }] },
      legacy,
    );
    expect(chain.transports[0].args).toEqual([]);
  });

  it('rejects malformed probe metadata instead of trusting it', () => {
    const chain = sanitizeTransportChain(
      { transports: [{ kind: 'acp', command: null, args: [], endpoint: null, promptMode: 'stdin', lastProbe: { ok: 'yes', status: 'super-ok', at: 42, latencyMs: 'fast', error: 7 } }] },
      legacy,
    );
    expect(chain.transports[0].lastProbe).toMatchObject({ ok: false, status: 'ok', latencyMs: null, error: null });
  });
});
