/**
 * The one answer to "may this persona reach this host?".
 *
 * Two egress paths used to answer it separately: the persona proxy had wildcard
 * and subdomain matching, and the global gate had exact matching. The same
 * question therefore had two answers depending on which door a request used -
 * a host permitted through one and refused through the other, with no rule for
 * which was right.
 *
 * There is one decision now. It lives here, it fails closed on an empty or
 * absent declaration (a persona that declares nothing asked for nothing), and
 * it treats the explicit wildcard as a deliberate opt-in rather than a default.
 */

import type { AgentIdentity } from './AgentIdentityContext.js';
import type { AgentEgressPolicy, EgressTarget } from './EgressPolicy.js';

/** Whether a host is covered by a declared domain list. */
export function isPersonaDomainPermitted(host: string, domains: readonly string[] | null | undefined): boolean {
  if (!domains || domains.length === 0) return false;

  const cleanHost = String(host).trim().toLowerCase();
  if (!cleanHost) return false;

  return domains.some((rawDomain) => {
    const domain = String(rawDomain).trim().toLowerCase();
    if (!domain) return false;
    if (domain === '*') return true;
    if (domain.startsWith('*.')) {
      const root = domain.slice(2);
      return cleanHost === root || cleanHost.endsWith(`.${root}`);
    }
    return cleanHost === domain || cleanHost.endsWith(`.${domain}`);
  });
}

/** The shared policy: an identity is confined to the domains it declared. */
export function personaDomainPolicy(): AgentEgressPolicy {
  return {
    decide: (identity: AgentIdentity | null, target: EgressTarget) => {
      const declared = identity?.allowedDomains ?? null;
      const allowed = identity !== null && isPersonaDomainPermitted(target.host, declared);
      return {
        allowed,
        reason: allowed ? 'host declared by the persona' : `persona did not declare ${target.host}`,
      };
    },
  };
}
