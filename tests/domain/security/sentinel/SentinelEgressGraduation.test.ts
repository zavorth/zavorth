import { describe, expect, it } from '@jest/globals';

import {
  graduatedEgressResponse,
  toEgressEnforcementLevel,
  type EgressEnforcementLevel,
} from '../../../../src/domain/security/sentinel/SentinelEgressGraduation.js';
import type { EgressDecision } from '../../../../src/domain/security/sentinel/EgressPolicy.js';

function refusal(reason = 'persona did not declare evil.example.com'): EgressDecision {
  return { allowed: false, reason };
}

function respond(
  decision: EgressDecision,
  level: EgressEnforcementLevel,
  recentRefusals = 0,
) {
  return graduatedEgressResponse({ decision, level, recentRefusals });
}

describe('graduated egress response', () => {
  it('stays silent for an allowed request, whatever the history', () => {
    expect(respond({ allowed: true, reason: 'known provider' }, 'observe').action).toBe('allow');
    expect(respond({ allowed: true, reason: 'known provider' }, 'observe', 40).action).toBe('allow');
  });

  it('observes without blocking when enforcement is off, and says why', () => {
    const response = respond(refusal(), 'observe');

    expect(response.action).toBe('allow');
    expect(response.explanation).toContain('observed refusal');
  });

  it('records a first refusal without acting on the request', () => {
    const response = respond(refusal(), 'restrict');

    expect(response.action).toBe('allow');
    expect(response.escalated).toBe(false);
    expect(response.nextRefusals).toBe(1);
  });

  it('restricts after a threshold of refusals for the same persona', () => {
    const first = respond(refusal(), 'restrict');
    const response = respond(refusal(), 'restrict', first.nextRefusals);

    expect(response.action).toBe('restrict');
    expect(response.escalated).toBe(true);
  });

  it('blocks only when the refusals keep coming past the restrict threshold', () => {
    const atRestrict = respond(refusal(), 'restrict', 5);
    const response = respond(refusal(), 'restrict', atRestrict.nextRefusals);

    expect(response.action).toBe('block');
    expect(response.escalated).toBe(true);
  });

  it('never blocks on the first refusal, whatever the level', () => {
    expect(respond(refusal(), 'enforce').action).toBe('allow');
    expect(respond(refusal(), 'restrict').action).toBe('allow');
  });

  it('explains the level in terms an operator can act on', () => {
    expect(respond(refusal(), 'restrict', 8).explanation).toContain('refusals');
    expect(respond(refusal(), 'observe', 3).explanation).toContain('observed refusal');
  });

  it('never hard-fails a host that the policy would have allowed anyway', () => {
    expect(respond({ allowed: true, reason: 'declared' }, 'enforce', 50).action).toBe('allow');
  });

  it('counts nothing against a request that was allowed, so history resets', () => {
    const response = respond({ allowed: true, reason: 'declared' }, 'enforce', 9);

    expect(response.nextRefusals).toBe(0);
  });

  it('maps the configured two-value dial onto the graduated levels', () => {
    expect(toEgressEnforcementLevel('observe')).toBe('observe');
    expect(toEgressEnforcementLevel('enforce')).toBe('enforce');
  });
});
