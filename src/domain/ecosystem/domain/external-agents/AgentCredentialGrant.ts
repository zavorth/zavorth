/**
 * Agent Credential Grant (PLANO-5 L5) — thin consumer of the canonical
 * GrantKernel (Phase P0.5). The universal mandate lifecycle (multi-currency
 * budgets, maxOperations caps, 'exhausted' status) lives in
 * domain/governance/grants/GrantKernel; this module preserves the external
 * agents contract shape exactly and delegates every lifecycle verdict to the
 * kernel. Long-lived API keys still never leak into child process
 * environments; brokers enforce usage and spend limits against these grants.
 */
import type { ActorKind } from '../../../governance/domain/actors/ActorIdentity.js';
import {
  type GovernedGrant,
  isGrantActive as kernelIsGrantActive,
  isSpendCeilingReached as kernelIsSpendCeilingReached,
} from '../../../governance/grants/GrantKernel.js';

export type CredentialGrantScope = 'llm_inference' | 'tools' | 'full';

/** Legacy subset of the canonical GrantStatus union; remains assignable to it. */
export type CredentialGrantStatus = 'active' | 'revoked' | 'expired';

export interface AgentCredentialGrant {
  readonly id: string;
  readonly profileId: string;
  readonly providerId: string;
  readonly providerEnvName: string;
  readonly scope: CredentialGrantScope;
  readonly status: CredentialGrantStatus;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly ttlMs: number;
  readonly spendCeilingUsdPerDay?: number;
  readonly spendUsedUsdToday?: number;
  readonly revocationReason?: string | null;
  readonly grantedBy: string;
  readonly ephemeralToken: string;
}

export interface CreateAgentCredentialGrantInput {
  readonly profileId: string;
  readonly providerId: string;
  readonly providerEnvName?: string;
  readonly rawSecret: string;
  readonly scope?: CredentialGrantScope;
  readonly ttlMs?: number;
  readonly spendCeilingUsdPerDay?: number;
  readonly grantedBy?: string;
  readonly actorKind?: ActorKind;
  readonly approvalGranted?: boolean;
}

/**
 * Projects the legacy external-agent grant onto the canonical GovernedGrant.
 * A missing USD ceiling maps to an unlimited budget; the legacy per-day
 * reset remains a broker-side data concern, not a verdict concern.
 */
export function toGovernedGrant(grant: AgentCredentialGrant): GovernedGrant {
  const ceiling =
    typeof grant.spendCeilingUsdPerDay === 'number' ? grant.spendCeilingUsdPerDay : Number.POSITIVE_INFINITY;
  const used = typeof grant.spendUsedUsdToday === 'number' ? grant.spendUsedUsdToday : 0;
  return {
    grantId: grant.id,
    domain: 'external-agents',
    principal: grant.profileId,
    capability: grant.providerId,
    budget: { limitAmount: ceiling, currency: 'USD', usedAmount: used },
    issuedAt: grant.createdAt,
    expiresAt: grant.expiresAt,
    status: grant.status,
    grantedBy: grant.grantedBy,
    revocationReason: grant.revocationReason,
  };
}

export function isGrantActive(grant: AgentCredentialGrant, now: Date = new Date()): boolean {
  return kernelIsGrantActive(toGovernedGrant(grant), now);
}

export function isSpendCeilingReached(grant: AgentCredentialGrant): boolean {
  return kernelIsSpendCeilingReached(toGovernedGrant(grant));
}
