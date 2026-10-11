/**
 * Agent Credential Grant (PLANO-5 L5).
 *
 * Scoped, ephemeral credential grants for external agents.
 * Ensures long-lived API keys never leak into child process environments.
 * External agents receive an ephemeral broker token and loopback endpoint,
 * with real usage and spend limits enforced by the gateway broker.
 *
 * Strictly typed (Zero any) and EN-First.
 */

export type CredentialGrantScope = 'llm_inference' | 'tools' | 'full';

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

import type { ActorKind } from '../../../actors/ActorIdentity.js';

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

export function isGrantActive(grant: AgentCredentialGrant, now: Date = new Date()): boolean {
  if (grant.status !== 'active') {
    return false;
  }
  const expiryTime = new Date(grant.expiresAt).getTime();
  if (Number.isNaN(expiryTime) || now.getTime() >= expiryTime) {
    return false;
  }
  if (
    typeof grant.spendCeilingUsdPerDay === 'number' &&
    typeof grant.spendUsedUsdToday === 'number' &&
    grant.spendUsedUsdToday >= grant.spendCeilingUsdPerDay
  ) {
    return false;
  }
  return true;
}

export function isSpendCeilingReached(grant: AgentCredentialGrant): boolean {
  if (typeof grant.spendCeilingUsdPerDay !== 'number') {
    return false;
  }
  const used = grant.spendUsedUsdToday ?? 0;
  return used >= grant.spendCeilingUsdPerDay;
}
