import { describe, it, expect } from 'vitest';
import { resolveInvocationChain } from '../../../src/application/external-agents/TransportChainResolverService.js';
import type { TransportChainEntry } from '../../../src/domain/external-agents/TransportChain.js';

function entry(kind: TransportChainEntry['kind'], overrides: Partial<TransportChainEntry> = {}): TransportChainEntry {
  return {
    kind,
    command: kind === 'cli' || kind === 'acp' ? 'agent-cli' : null,
    args: [],
    endpoint: kind === 'http' || kind === 'mcp' ? 'http://127.0.0.1:9000' : null,
    promptMode: 'stdin',
    lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null },
    ...overrides,
  };
}

describe('resolveInvocationChain', () => {
  it('returns the persisted chain ordered by richness', () => {
    const chain = resolveInvocationChain({
      transports: [entry('cli'), entry('acp')],
      adapter: 'cli',
      command: 'agent-cli',
      args: [],
      endpoint: null,
      promptMode: 'stdin',
    });
    expect(chain.map((t) => t.kind)).toEqual(['acp', 'cli']);
  });

  it('falls back to a one-element legacy chain derived from adapter when transports are missing', () => {
    const chain = resolveInvocationChain({
      transports: null,
      adapter: 'http',
      command: null,
      args: [],
      endpoint: 'http://127.0.0.1:9000',
      promptMode: 'stdin',
    });
    expect(chain).toHaveLength(1);
    expect(chain[0].kind).toBe('http');
    expect(chain[0].endpoint).toBe('http://127.0.0.1:9000');
  });

  it('filters entries whose transport kind lacks resources', () => {
    const chain = resolveInvocationChain({
      transports: [
        entry('acp', { command: null }),
        entry('http', { endpoint: null }),
        entry('cli'),
      ],
      adapter: 'cli',
      command: 'agent-cli',
      args: [],
      endpoint: null,
      promptMode: 'stdin',
    });
    expect(chain.map((t) => t.kind)).toEqual(['cli']);
  });

  it('returns an empty chain when nothing has resources (fail closed)', () => {
    const chain = resolveInvocationChain({
      transports: [entry('acp', { command: null }), entry('cli', { command: null })],
      adapter: 'cli',
      command: null,
      args: [],
      endpoint: null,
      promptMode: 'stdin',
    });
    expect(chain).toHaveLength(0);
  });
});
