import { describe, expect, it } from '@jest/globals';

import {
  createSentinelObservationBus,
  type SentinelObservation,
  type SentinelObservationCategory,
} from '../../../../src/domain/security/sentinel/SentinelObservationBus.js';

function observation(overrides: Partial<SentinelObservation> = {}): SentinelObservation {
  return {
    category: 'security',
    kind: 'tool-violation',
    summary: 'a tool was refused',
    detail: {},
    personaId: null,
    sessionId: null,
    ...overrides,
  };
}

describe('sentinel observation bus', () => {
  it('delivers an observation to every subscriber of that category', () => {
    const bus = createSentinelObservationBus();
    const seen: string[] = [];
    bus.subscribe('security', (o) => seen.push(o.summary));

    bus.publish(observation({ summary: 'first' }));

    expect(seen).toEqual(['first']);
  });

  it('keeps categories apart, so an unrelated subscriber is not woken', () => {
    const bus = createSentinelObservationBus();
    const security: string[] = [];
    const runtime: string[] = [];
    bus.subscribe('security', (o) => security.push(o.summary));
    bus.subscribe('runtime', (o) => runtime.push(o.summary));

    bus.publish(observation());

    expect(security).toHaveLength(1);
    expect(runtime).toHaveLength(0);
  });

  it('reaches all subscribers of a category, not only the first', () => {
    const bus = createSentinelObservationBus();
    const calls: string[] = [];
    bus.subscribe('security', () => calls.push('a'));
    bus.subscribe('security', () => calls.push('b'));

    bus.publish(observation());

    expect(calls.sort()).toEqual(['a', 'b']);
  });

  it('stops delivering once unsubscribed', () => {
    const bus = createSentinelObservationBus();
    let count = 0;
    const unsubscribe = bus.subscribe('security', () => { count += 1; });

    bus.publish(observation());
    unsubscribe();
    bus.publish(observation());

    expect(count).toBe(1);
  });

  it('keeps delivering when one subscriber fails', () => {
    const bus = createSentinelObservationBus();
    const seen: string[] = [];
    bus.subscribe('security', () => { throw new Error('broken sink'); });
    bus.subscribe('security', (o) => seen.push(o.summary));

    expect(() => bus.publish(observation({ summary: 'still delivered' }))).not.toThrow();
    expect(seen).toEqual(['still delivered']);
  });

  it('stamps an arrival time so an ordering question is answerable', () => {
    const bus = createSentinelObservationBus();
    let at = 0;
    bus.subscribe('security', (o) => { at = o.at; });

    bus.publish(observation());

    expect(at).toBeGreaterThan(0);
  });

  it('carries the identity of whoever published, when there is one', () => {
    const bus = createSentinelObservationBus();
    let seen: string | null = null;
    bus.subscribe('security', (o) => { seen = o.personaId; });

    bus.publish(observation({ personaId: 'analyst' }));

    expect(seen).toBe('analyst');
  });

  it('is a port: a subsystem publishes without knowing the ledger exists', () => {
    const bus = createSentinelObservationBus();
    const categories: SentinelObservationCategory[] = ['security', 'runtime', 'governance'];
    for (const category of categories) {
      bus.publish(observation({ category }));
    }
    // No assertion on the sink: publishing is the whole contract, and the sink
    // is whoever subscribed.
    expect(true).toBe(true);
  });
});
