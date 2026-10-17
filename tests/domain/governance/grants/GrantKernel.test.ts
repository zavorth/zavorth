import {
  consumeOperation,
  createGrant,
  effectiveGrantStatus,
  type GovernedGrant,
  isGrantActive,
  isGrantExhaustedByOperations,
  isGrantExpired,
  isSpendCeilingReached,
  revokeGrant,
} from '../../../../src/domain/governance/grants/GrantKernel.js';

const NOW = new Date('2026-10-17T12:00:00.000Z');

function grant(over: Partial<GovernedGrant> = {}): GovernedGrant {
  return {
    grantId: 'grant.test',
    domain: 'value-rail',
    principal: 'run-1',
    capability: 'rail:card-issuance',
    budget: { limitAmount: 100, currency: 'BRL', usedAmount: 0 },
    issuedAt: NOW.toISOString(),
    expiresAt: new Date(NOW.getTime() + 60_000).toISOString(),
    status: 'active',
    grantedBy: 'owner',
    ...over,
  };
}

describe('GrantKernel (Phase P0.5)', () => {
  it('creates an active grant with derived ISO timestamps and zeroed budget', () => {
    const created = createGrant(
      {
        domain: 'tools',
        principal: 'run-42',
        capability: 'tool:browser',
        budget: { limitAmount: 50, currency: 'USD', maxOperations: 5 },
        ttlMs: 60_000,
        grantedBy: 'owner',
        grantId: 'grant-x',
      },
      NOW,
    );
    expect(created.status).toBe('active');
    expect(created.grantId).toBe('grant-x');
    expect(created.issuedAt).toBe(NOW.toISOString());
    expect(created.expiresAt).toBe(new Date(NOW.getTime() + 60_000).toISOString());
    expect(created.budget.usedAmount).toBe(0);
    expect(created.budget.maxOperations).toBe(5);
    expect(isGrantActive(created, NOW)).toBe(true);
  });

  it('validates inputs fail-closed', () => {
    const base = {
      domain: 'tools' as const,
      principal: 'run-1',
      capability: 'tool:x',
      budget: { limitAmount: 10, currency: 'USD' },
      ttlMs: 60_000,
    };
    expect(() => createGrant({ ...base, principal: '' }, NOW)).toThrow('[GrantKernel]');
    expect(() => createGrant({ ...base, budget: { limitAmount: 10, currency: 'us' } }, NOW)).toThrow('[GrantKernel]');
    expect(() => createGrant({ ...base, budget: { limitAmount: -1, currency: 'USD' } }, NOW)).toThrow('[GrantKernel]');
    expect(() => createGrant({ ...base, budget: { limitAmount: 10, currency: 'USD', maxOperations: 0 } }, NOW)).toThrow('[GrantKernel]');
    expect(() => createGrant({ ...base, ttlMs: 0 }, NOW)).toThrow('[GrantKernel]');
    expect(() => createGrant({ ...base, budget: { limitAmount: Number.POSITIVE_INFINITY, currency: 'USDT' } }, NOW)).not.toThrow();
  });

  it('treats POSITIVE_INFINITY as an uncapped budget that never exhausts by money', () => {
    const unlimited = grant({ budget: { limitAmount: Number.POSITIVE_INFINITY, currency: 'USDT', usedAmount: 1_000_000 } });
    expect(isSpendCeilingReached(unlimited)).toBe(false);
    expect(isGrantActive(unlimited, NOW)).toBe(true);
  });

  it('temporal expiry deactivates the grant and derives status without mutation', () => {
    const expired = grant({ expiresAt: new Date(NOW.getTime() - 1).toISOString() });
    expect(isGrantExpired(expired, NOW)).toBe(true);
    expect(isGrantActive(expired, NOW)).toBe(false);
    expect(effectiveGrantStatus(expired, NOW)).toBe('expired');
    expect(expired.status).toBe('active');
  });

  it('treats an unparsable expiry as expired (fail-closed)', () => {
    const broken = grant({ expiresAt: 'not-a-date' });
    expect(isGrantExpired(broken, NOW)).toBe(true);
    expect(isGrantActive(broken, NOW)).toBe(false);
  });

  it('flips to exhausted when the monetary ceiling is hit and fails closed afterwards', () => {
    const active = grant();
    const afterFirst = consumeOperation(active, { amount: 60, now: NOW });
    expect(afterFirst.status).toBe('active');
    expect(afterFirst.budget.usedAmount).toBe(60);
    const afterSecond = consumeOperation(afterFirst, { amount: 40, now: NOW });
    expect(afterSecond.status).toBe('exhausted');
    expect(isSpendCeilingReached(afterSecond)).toBe(true);
    expect(isGrantActive(afterSecond, NOW)).toBe(false);
    expect(() => consumeOperation(afterSecond, { amount: 1, now: NOW })).toThrow(/inactive grant 'grant.test'/);
  });

  it('exhausts by maxOperations even when the money cap is untouched', () => {
    const capped = grant({ budget: { limitAmount: Number.POSITIVE_INFINITY, currency: 'BRL', usedAmount: 0, maxOperations: 2 } });
    const first = consumeOperation(capped, { now: NOW });
    expect(first.status).toBe('active');
    const second = consumeOperation(first, { now: NOW });
    expect(second.status).toBe('exhausted');
    expect(isGrantExhaustedByOperations(second)).toBe(true);
    expect(second.budget.usedAmount).toBe(0);
    expect(() => consumeOperation(second, { now: NOW })).toThrow('[GrantKernel]');
  });

  it('revocation stores the audit reason and deactivates immediately', () => {
    const revoked = revokeGrant(grant(), 'owner request');
    expect(revoked.status).toBe('revoked');
    expect(revoked.revocationReason).toBe('owner request');
    expect(isGrantActive(revoked, NOW)).toBe(false);
    expect(() => consumeOperation(revoked, { now: NOW })).toThrow('[GrantKernel]');
    expect(() => revokeGrant(grant(), '')).toThrow('[GrantKernel]');
  });

  it('isolates budgets per currency: exhausting BRL never affects USDT', () => {
    const brl = grant({ budget: { limitAmount: 100, currency: 'BRL', usedAmount: 0 } });
    const usdt = grant({ grantId: 'grant.usdt', budget: { limitAmount: 100, currency: 'USDT', usedAmount: 0 } });
    const brlExhausted = consumeOperation(consumeOperation(brl, { amount: 60, now: NOW }), { amount: 40, now: NOW });
    expect(brlExhausted.status).toBe('exhausted');
    expect(isGrantActive(usdt, NOW)).toBe(true);
    expect(usdt.budget.usedAmount).toBe(0);
    expect(usdt.status).toBe('active');
  });

  it('consumeOperation is pure: the input record is never mutated', () => {
    const original = grant();
    const consumed = consumeOperation(original, { amount: 25, now: NOW });
    expect(original.budget.usedAmount).toBe(0);
    expect(original.budget.usedOperations).toBeUndefined();
    expect(original.status).toBe('active');
    expect(consumed.budget.usedAmount).toBe(25);
    expect(consumed.budget.usedOperations).toBe(1);
  });

  it('observability: counters accumulate across operations', () => {
    let current = grant();
    current = consumeOperation(current, { amount: 10, now: NOW });
    current = consumeOperation(current, { amount: 20, now: NOW });
    expect(current.budget.usedAmount).toBe(30);
    expect(current.budget.usedOperations).toBe(2);
    expect(effectiveGrantStatus(current, NOW)).toBe('active');
  });
});
