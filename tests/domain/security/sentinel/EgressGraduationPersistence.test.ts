import { describe, expect, it } from '@jest/globals';

import {
  buildEgressBoundaryPolicy,
  resetEgressRefusalCounters,
} from '../../../../src/domain/security/sentinel/EgressPolicy.js';

const IDENTITY = { personaId: 'attacker', allowedDomains: ['api.nasdaq.com'] };

function policy() {
  resetEgressRefusalCounters();
  return buildEgressBoundaryPolicy(
    {
      decide: (_identity, target) => ({
        allowed: target.host !== 'evil.example.com',
        reason: 'test policy',
      }),
    },
    'enforce',
  );
}

describe('graduated response persists across requests', () => {
  it('escalates on the SAME identity across separate calls, not just inside one', () => {
    // This is the regression that mattered: the counters used to be a default
    // argument, so every request started from zero and the gate never escalated.
    const gate = policy();

    const outcomes: boolean[] = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      outcomes.push(gate.decide(IDENTITY, { host: 'evil.example.com', method: 'GET' }).allowed);
    }

    // Records first, restricts after the threshold (still allowed, refusal
    // escalated in the record), blocks only after the larger one.
    expect(outcomes[0]).toBe(true);
    expect(outcomes[1]).toBe(true);
    expect(outcomes[5]).toBe(false);
    expect(outcomes[7]).toBe(false);
  });

  it('counts per identity, so one persona is not blamed for another', () => {
    const gate = policy();
    const other = { personaId: 'bystander', allowedDomains: [] };

    for (let attempt = 0; attempt < 8; attempt += 1) {
      gate.decide(IDENTITY, { host: 'evil.example.com', method: 'GET' });
    }
    // The bystander's first refusal is still a first refusal.
    const bystanderFirst = gate.decide(other, { host: 'evil.example.com', method: 'GET' });

    expect(bystanderFirst.allowed).toBe(true);
    expect(bystanderFirst.reason).toContain('refusal recorded (1)');
  });

  it('stays silent for a host the policy permits, whatever the history', () => {
    const gate = policy();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      gate.decide(IDENTITY, { host: 'evil.example.com', method: 'GET' });
    }

    expect(gate.decide(IDENTITY, { host: 'api.nasdaq.com', method: 'GET' }).allowed).toBe(true);
  });

  it('resets on demand, so an operator clear is honoured', () => {
    const gate = policy();
    for (let attempt = 0; attempt < 8; attempt += 1) {
      gate.decide(IDENTITY, { host: 'evil.example.com', method: 'GET' });
    }
    expect(gate.decide(IDENTITY, { host: 'evil.example.com', method: 'GET' }).allowed).toBe(false);

    resetEgressRefusalCounters();

    expect(gate.decide(IDENTITY, { host: 'evil.example.com', method: 'GET' }).allowed).toBe(true);
  });
});
