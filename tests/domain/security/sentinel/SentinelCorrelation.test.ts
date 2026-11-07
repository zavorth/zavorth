import { describe, expect, it } from '@jest/globals';

import {
  correlateObservations,
  type CorrelationFinding,
  type SentinelObservation,
} from '../../../../src/domain/security/sentinel/SentinelCorrelation.js';

function observation(overrides: Partial<SentinelObservation> = {}): SentinelObservation {
  return {
    category: 'security',
    kind: 'egress-denied',
    summary: 'egress refused',
    personaId: 'analyst',
    ...overrides,
  };
}

describe('sentinel correlation', () => {
  it('reports nothing when there is nothing to correlate', () => {
    expect(correlateObservations([])).toEqual([]);
  });

  it('groups a burst of refusals for one persona into one finding', () => {
    const findings = correlateObservations([
      observation({ at: 1000 }),
      observation({ at: 2000 }),
      observation({ at: 3000 }),
    ]);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.personaId).toBe('analyst');
    expect(findings[0]?.count).toBe(3);
  });

  it('keeps two personas apart, so one persona’s burst is not blamed on another', () => {
    const findings = correlateObservations([
      observation({ personaId: 'a', at: 1000 }),
      observation({ personaId: 'a', at: 2000 }),
      observation({ personaId: 'b', at: 1500 }),
    ]);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.personaId).toBe('a');
  });

  it('does not group a slow trickle, only a burst', () => {
    const findings = correlateObservations([
      observation({ at: 1000 }),
      observation({ at: 60_000 }),
      observation({ at: 120_000 }),
    ]);

    expect(findings).toEqual([]);
  });

  it('escalates by how many, so the operator sees severity not a count', () => {
    const few = correlateObservations([observation({ at: 1000 }), observation({ at: 2000 })]);
    const many = correlateObservations(
      Array.from({ length: 10 }, (_, i) => observation({ at: 1000 + i * 10 })),
    );

    expect(few[0]?.severity).toBe('low');
    expect(many[0]?.severity).toBe('high');
  });

  it('reports what the burst was, not just that it happened', () => {
    const findings = correlateObservations([
      observation({ kind: 'egress-denied', at: 1000 }),
      observation({ kind: 'egress-denied', at: 2000 }),
    ]);

    expect(findings[0]?.kind).toBe('egress-denied');
    expect(findings[0]?.firstAt).toBe(1000);
    expect(findings[0]?.lastAt).toBe(2000);
  });

  it('ignores an observation with no kind, which cannot be correlated on', () => {
    const findings = correlateObservations([
      { category: 'security', kind: '', summary: 'malformed', at: 1000 } as SentinelObservation,
    ]);

    expect(findings).toEqual([]);
  });

  it('keeps the observation with no persona separate from the ones that have one', () => {
    const findings = correlateObservations([
      observation({ personaId: null, at: 1000 }),
      observation({ personaId: null, at: 2000 }),
      observation({ personaId: 'a', at: 1500 }),
    ]);

    expect(findings).toHaveLength(1);
    expect(findings[0]?.personaId).toBeNull();
  });

  it('caps its own work, so a flood of records is not correlated into an outage', () => {
    const flood = Array.from({ length: 5000 }, (_, i) =>
      observation({ at: 1000 + (i % 100), personaId: `p${i % 7}`, kind: `k${i % 4}` }),
    );

    expect(() => correlateObservations(flood, { cap: 500 })).not.toThrow();
    expect(correlateObservations(flood, { cap: 500 }).length).toBeLessThanOrEqual(7 * 4);
  });
});
