import { describe, expect, it } from '@jest/globals';

/**
 * The two egress paths must answer "may this persona reach this host?" the same
 * way. They used not to: the persona proxy matched wildcards and subdomains,
 * the global gate matched exactly, so the answer depended on which door a
 * request used - and nothing said which door was authoritative.
 *
 * This asserts the property, not the mechanism: give both paths the same
 * persona and the same host, and they must agree, including on the hosts that
 * used to disagree.
 */

import { LocalEgressProxy } from '../../../../src/domain/security/sentinel/LocalEgressProxy.js';
import { isPersonaDomainPermitted } from '../../../../src/domain/security/sentinel/PersonaDomainPolicy.js';
import { defaultAgentEgressPolicy } from '../../../../src/bootstrap/sentinelEgressBoundary.js';
import type { AgentIdentity } from '../../../../src/domain/security/sentinel/AgentIdentityContext.js';

const DECLARED = ['api.nasdaq.com', '*.example.org'];

const IDENTITY: AgentIdentity = { personaId: 'analyst', allowedDomains: DECLARED };

/** A proxy configured exactly as the persona runner configures it. */
function proxy(): LocalEgressProxy {
  return new LocalEgressProxy({ personaId: 'analyst', allowedDomains: [...DECLARED] });
}

describe('one egress decision, whichever door a request uses', () => {
  const policy = defaultAgentEgressPolicy();

  const hosts = [
    'api.nasdaq.com',
    'cdn.example.org',
    'deep.cdn.example.org',
    'example.org',
    'evil.example.com',
    'notnasdaq.com',
  ];

  it('agrees with the persona proxy on every host it is asked about', () => {
    for (const host of hosts) {
      const throughPolicy = policy.decide(IDENTITY, { host, method: 'GET' }).allowed;
      const throughProxy = proxy().isHostPermitted(host);
      expect({ host, allowed: throughProxy }).toEqual({ host, allowed: throughPolicy });
    }
  });

  it('agrees on the wildcard root, which the shorter match used to miss', () => {
    expect(isPersonaDomainPermitted('example.org', DECLARED)).toBe(true);
    expect(policy.decide(IDENTITY, { host: 'example.org', method: 'GET' }).allowed).toBe(true);
  });

  it('agrees on a suffix that only looks like a match', () => {
    expect(proxy().isHostPermitted('notnasdaq.com')).toBe(false);
    expect(policy.decide(IDENTITY, { host: 'notnasdaq.com', method: 'GET' }).allowed).toBe(false);
  });

  it('fails closed for a persona that declared nothing', () => {
    const bare: AgentIdentity = { personaId: 'newcomer', allowedDomains: [] };

    expect(new LocalEgressProxy({ personaId: 'newcomer', allowedDomains: [] }).isHostPermitted('api.nasdaq.com')).toBe(false);
    expect(defaultAgentEgressPolicy().decide(bare, { host: 'api.nasdaq.com', method: 'GET' }).allowed).toBe(false);
  });
});
