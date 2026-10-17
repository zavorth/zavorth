import {
  type AgentCredentialGrant,
  isGrantActive,
  isSpendCeilingReached,
  toGovernedGrant,
} from '../../../../src/domain/ecosystem/domain/external-agents/AgentCredentialGrant.js';
import type { GrantStatus } from '../../../../src/domain/governance/grants/GrantKernel.js';

const NOW = new Date('2026-10-17T12:00:00.000Z');

function legacy(over: Partial<AgentCredentialGrant> = {}): AgentCredentialGrant {
  return {
    id: 'grant-1',
    profileId: 'profile-1',
    providerId: 'anthropic',
    providerEnvName: 'ANTHROPIC_API_KEY',
    scope: 'llm_inference',
    status: 'active',
    createdAt: NOW.toISOString(),
    expiresAt: new Date(NOW.getTime() + 60_000).toISOString(),
    ttlMs: 60_000,
    grantedBy: 'owner',
    ephemeralToken: 'tok_abc',
    ...over,
  };
}

describe('AgentCredentialGrant delegation to the GrantKernel (Phase P0.5)', () => {
  it('keeps legacy verdicts: active future grant stays active', () => {
    expect(isGrantActive(legacy(), NOW)).toBe(true);
  });

  it('keeps legacy verdicts: expired, revoked and broken grants are inactive', () => {
    expect(isGrantActive(legacy({ expiresAt: new Date(NOW.getTime() - 1).toISOString() }), NOW)).toBe(false);
    expect(isGrantActive(legacy({ status: 'revoked' }), NOW)).toBe(false);
    expect(isGrantActive(legacy({ expiresAt: 'garbage' }), NOW)).toBe(false);
  });

  it('keeps legacy USD-per-day ceiling semantics', () => {
    expect(isGrantActive(legacy({ spendCeilingUsdPerDay: 10, spendUsedUsdToday: 10 }), NOW)).toBe(false);
    expect(isGrantActive(legacy({ spendCeilingUsdPerDay: 10, spendUsedUsdToday: 9 }), NOW)).toBe(true);
    expect(isGrantActive(legacy({ spendUsedUsdToday: 999 }), NOW)).toBe(true);
    expect(isSpendCeilingReached(legacy({ spendUsedUsdToday: 999 }))).toBe(false);
    expect(isSpendCeilingReached(legacy({ spendCeilingUsdPerDay: 10, spendUsedUsdToday: 10 }))).toBe(true);
  });

  it('projects the legacy grant onto the canonical GovernedGrant', () => {
    const projected = toGovernedGrant(legacy({ spendCeilingUsdPerDay: 10, spendUsedUsdToday: 4 }));
    expect(projected.domain).toBe('external-agents');
    expect(projected.budget.currency).toBe('USD');
    expect(projected.budget.limitAmount).toBe(10);
    expect(projected.budget.usedAmount).toBe(4);
    expect(projected.grantId).toBe('grant-1');
    expect(projected.principal).toBe('profile-1');
    expect(projected.capability).toBe('anthropic');
    const uncapped = toGovernedGrant(legacy());
    expect(uncapped.budget.limitAmount).toBe(Number.POSITIVE_INFINITY);
  });

  it('legacy status union remains a subset of the canonical GrantStatus', () => {
    const legacyStatus: GrantStatus = 'active';
    const exhaustive: GrantStatus[] = ['active', 'revoked', 'expired', 'exhausted'];
    expect(exhaustive).toContain(legacyStatus);
  });
});
