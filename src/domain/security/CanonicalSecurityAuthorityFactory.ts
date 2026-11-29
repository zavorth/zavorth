import type { SecurityAuthorizationPort } from '../../contracts/security/SecurityAuthorizationContracts.js';
import type { ApprovalLeaseService } from '../governance/approval-leases/ApprovalLeaseService.js';
import type { AgentSecurityPolicyEngine } from './AgentSecurityPolicyEngine.js';
import {
  createDefaultPolicyBrokerAuthority,
  PolicyBackedAuthorizationAdapter,
  type PolicyBackedAuthorizationAdapterDependencies,
  type PolicyBrokerAuthority,
  type SecurityRevocationAuthority,
} from './PolicyBackedAuthorizationAdapter.js';
import { SecurityRevocationAuthorityService } from './SecurityRevocationAuthorityService.js';
import type { ControlSessionRevocationPort } from './LocalControlSessionService.js';

/**
 * The canonical revocation authority answers both the policy adapter and the
 * local control-session service, so a revoked principal, tenant, or session
 * denies the next authorization decision and the next session check alike.
 */
export type CanonicalRevocationAuthority = SecurityRevocationAuthority & ControlSessionRevocationPort;

export type CanonicalSecurityAuthority = {
  authorizationPort: SecurityAuthorizationPort;
  policyBroker: PolicyBrokerAuthority;
  revocationAuthority: CanonicalRevocationAuthority;
};

export type CanonicalSecurityAuthorityOptions = {
  policyBroker?: PolicyBrokerAuthority;
  revocationAuthority?: CanonicalRevocationAuthority;
  toolPolicyEngine?: Pick<AgentSecurityPolicyEngine, 'evaluateToolInvocation'>;
  approvalLeaseService?: Pick<ApprovalLeaseService, 'evaluateLease'>;
  now?: () => Date;
};

/**
 * Creates one canonical authority composition: the shared broker-backed adapter,
 * its broker authority, and its revocation authority. Protected compositions
 * must use this factory rather than constructing separate authorization engines.
 */
export function createCanonicalSecurityAuthority(
  options: CanonicalSecurityAuthorityOptions = {},
): CanonicalSecurityAuthority {
  const policyBroker = options.policyBroker || createDefaultPolicyBrokerAuthority();
  const revocationAuthority = options.revocationAuthority || new SecurityRevocationAuthorityService();
  const dependencies: PolicyBackedAuthorizationAdapterDependencies = {
    broker: policyBroker,
    revocationAuthority,
    ...(options.toolPolicyEngine ? { toolPolicyEngine: options.toolPolicyEngine } : {}),
    ...(options.approvalLeaseService ? { approvalLeaseService: options.approvalLeaseService } : {}),
    ...(options.now ? { now: options.now } : {}),
  };

  return {
    authorizationPort: new PolicyBackedAuthorizationAdapter(dependencies),
    policyBroker,
    revocationAuthority,
  };
}

let canonicalSecurityAuthority: CanonicalSecurityAuthority | null = null;

/**
 * Returns the process-wide canonical authority composition.
 *
 * Options seed the composition the first time it is built and are ignored
 * afterwards, because the authority is process-wide by design: a second caller
 * must join the same authorization and revocation state rather than start a
 * parallel one. A caller that needs isolated state — a test, or a runtime with
 * its own state root — composes its own authority through
 * `createCanonicalSecurityAuthority` and installs it with
 * `setCanonicalSecurityAuthorityForTests`.
 */
export function getCanonicalSecurityAuthority(
  options: CanonicalSecurityAuthorityOptions = {},
): CanonicalSecurityAuthority {
  if (!canonicalSecurityAuthority) {
    canonicalSecurityAuthority = createCanonicalSecurityAuthority(options);
  }
  return canonicalSecurityAuthority;
}

export function setCanonicalSecurityAuthorityForTests(authority: CanonicalSecurityAuthority | null): void {
  canonicalSecurityAuthority = authority;
}