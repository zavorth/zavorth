import {
  type ChainEntry,
  DeclarativeChain,
} from '../../../../src/domain/ecosystem/selection/DeclarativeChain.js';

function entry(capabilityId: string, order: number, feeHint?: number): ChainEntry<string> {
  return { candidate: capabilityId, capabilityId, order, feeHint };
}

describe('DeclarativeChain (SelectionPlane P0)', () => {
  it('manual strategy is deterministic: order asc, ties broken by capability id', () => {
    const chain = new DeclarativeChain([entry('zulu', 2), entry('beta', 1), entry('alpha', 1)], 'manual');
    expect(chain.orderedCapabilityIds).toEqual(['alpha', 'beta', 'zulu']);
  });

  it('lowest-fee strategy sorts by declared fee hint; missing hints sink last', () => {
    const chain = new DeclarativeChain(
      [entry('gamma', 1), entry('alpha', 2, 5), entry('beta', 3, 1)],
      'lowest-fee',
    );
    expect(chain.orderedCapabilityIds).toEqual(['beta', 'alpha', 'gamma']);
  });

  it('falls back deterministically and audits every attempt as one sentence', async () => {
    const chain = new DeclarativeChain([entry('a', 1), entry('b', 2), entry('c', 3)]);
    const failing = new Set(['a', 'b']);
    const result = await chain.execute(async (item) => {
      if (failing.has(item.capabilityId)) {
        throw new Error(`boom ${item.capabilityId}`);
      }
    });
    expect(result.status).toBe('ok');
    expect(result.winner).toBe('c');
    expect(result.attempts.map((attempt) => attempt.outcome)).toEqual(['failed', 'failed', 'success']);
    expect(result.attempts[0]?.reason).toContain("Candidate 'a' failed: boom a.");
    expect(result.attempts[2]?.reason).toBe("Candidate 'c' succeeded after 3 attempt(s).");
  });

  it('skips quarantined candidates with an audited reason and continues', async () => {
    const chain = new DeclarativeChain([entry('a', 1), entry('b', 2)]);
    const quarantine = {
      isQuarantined: (capabilityId: string) => capabilityId === 'a',
    };
    const result = await chain.execute(async () => undefined, quarantine);
    expect(result.status).toBe('ok');
    expect(result.winner).toBe('b');
    expect(result.attempts[0]?.outcome).toBe('skipped-quarantined');
    expect(result.attempts[0]?.reason).toContain('circuit breaker quarantine');
  });

  it('reports exhaustion when every candidate fails', async () => {
    const chain = new DeclarativeChain([entry('a', 1), entry('b', 2)]);
    const result = await chain.execute(async () => {
      throw new Error('down');
    });
    expect(result.status).toBe('exhausted');
    expect(result.winner).toBeNull();
    expect(result.attempts).toHaveLength(2);
    expect(result.attempts.every((attempt) => attempt.outcome === 'failed')).toBe(true);
  });

  it('reports exhaustion on an empty chain without attempts', async () => {
    const chain = new DeclarativeChain<string>([]);
    const result = await chain.execute(async () => undefined);
    expect(result.status).toBe('exhausted');
    expect(result.attempts).toHaveLength(0);
    expect(result.winner).toBeNull();
  });

  it('reports first-try success in a single audited attempt', async () => {
    const chain = new DeclarativeChain([entry('a', 1)]);
    const result = await chain.execute(async () => undefined);
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0]?.reason).toBe("Candidate 'a' succeeded after 1 attempt(s).");
  });
});
