/**
 * GrantKernel (Phase P0.5) — canonical universal mandate lifecycle.
 *
 * One concept of temporary, scoped, capped delegation serves the whole
 * federation triad: tools, external agents and value rails. The agent never
 * holds raw secrets or instruments — only grant tokens. Pure functions over
 * immutable records: every operation returns a new grant, nothing mutates
 * in place. Statuses are both stored (observability) and derivable
 * (effectiveGrantStatus) so stale records cannot lie.
 *
 * Multi-currency by design: budgets carry an ISO currency code, breaking
 * the legacy USD-only ceiling. 'exhausted' is a first-class status distinct
 * from 'revoked' and 'expired'.
 */
export const GRANT_STATUSES = ['active', 'revoked', 'expired', 'exhausted'] as const;
export type GrantStatus = (typeof GRANT_STATUSES)[number];

export const GRANT_DOMAINS = ['tools', 'external-agents', 'value-rail'] as const;
export type GrantDomain = (typeof GRANT_DOMAINS)[number];

export interface GrantBudget {
  /** Spend cap. Number.POSITIVE_INFINITY means "no monetary cap". */
  readonly limitAmount: number;
  /** ISO 4217-style code, e.g. 'USD', 'BRL', 'USDT'. */
  readonly currency: string;
  readonly usedAmount: number;
  /** Optional call-frequency cap per grant. */
  readonly maxOperations?: number;
  readonly usedOperations?: number;
}

export interface GovernedGrant {
  readonly grantId: string;
  readonly domain: GrantDomain;
  /** Who receives the mandate (agent run, external agent profile, tool session). */
  readonly principal: string;
  /** What the mandate allows (e.g. 'tool:x', 'provider:y', 'rail:card-issuance'). */
  readonly capability: string;
  readonly budget: GrantBudget;
  readonly issuedAt: string;
  readonly expiresAt: string;
  readonly status: GrantStatus;
  readonly grantedBy: string;
  readonly revocationReason?: string | null;
}

export interface GrantBudgetInput {
  readonly limitAmount: number;
  readonly currency: string;
  readonly maxOperations?: number;
}

export interface CreateGovernedGrantInput {
  readonly domain: GrantDomain;
  readonly principal: string;
  readonly capability: string;
  readonly budget: GrantBudgetInput;
  readonly ttlMs: number;
  readonly grantedBy?: string;
  readonly grantId?: string;
}

export interface ConsumeOperationInput {
  readonly amount?: number;
  readonly now?: Date;
}

function fail(message: string): never {
  throw new Error(`[GrantKernel] ${message}`);
}

export function createGrant(input: CreateGovernedGrantInput, now: Date = new Date()): GovernedGrant {
  if (!input.principal) {
    fail('principal is required');
  }
  if (!input.capability) {
    fail('capability is required');
  }
  const { limitAmount, currency } = input.budget;
  const unlimitedCap = limitAmount === Number.POSITIVE_INFINITY;
  if (!unlimitedCap && (!Number.isFinite(limitAmount) || limitAmount < 0)) {
    fail('budget.limitAmount must be a non-negative finite number or POSITIVE_INFINITY');
  }
  if (!/^[A-Z]{3,8}$/.test(currency)) {
    fail('budget.currency must be an uppercase 3-8 letter ISO or ticker code');
  }
  const maxOperations = input.budget.maxOperations;
  if (maxOperations !== undefined && (!Number.isInteger(maxOperations) || maxOperations < 1)) {
    fail('budget.maxOperations must be a positive integer');
  }
  if (!Number.isFinite(input.ttlMs) || input.ttlMs <= 0) {
    fail('ttlMs must be a positive number');
  }
  const issuedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + input.ttlMs).toISOString();
  return {
    grantId: input.grantId ?? `grant-${input.domain}-${now.getTime()}-${input.principal}`,
    domain: input.domain,
    principal: input.principal,
    capability: input.capability,
    budget: { limitAmount, currency: currency.trim(), usedAmount: 0, ...(maxOperations !== undefined ? { maxOperations } : {}) },
    issuedAt,
    expiresAt,
    status: 'active',
    grantedBy: input.grantedBy ?? 'system',
  };
}

/** True when the used amount reached the declared cap (Infinity never reaches). */
export function isSpendCeilingReached(grant: GovernedGrant): boolean {
  return grant.budget.usedAmount >= grant.budget.limitAmount;
}

/** True when the operation count reached the declared cap (absent cap never exhausts). */
export function isGrantExhaustedByOperations(grant: GovernedGrant): boolean {
  const cap = grant.budget.maxOperations;
  if (cap === undefined) {
    return false;
  }
  return (grant.budget.usedOperations ?? 0) >= cap;
}

/** Fail-closed on unparsable expiry timestamps: an unknown deadline is past. */
export function isGrantExpired(grant: GovernedGrant, now: Date = new Date()): boolean {
  const expiryTime = new Date(grant.expiresAt).getTime();
  if (Number.isNaN(expiryTime)) {
    return true;
  }
  return now.getTime() >= expiryTime;
}

export function isGrantActive(grant: GovernedGrant, now: Date = new Date()): boolean {
  if (grant.status !== 'active') {
    return false;
  }
  if (isGrantExpired(grant, now)) {
    return false;
  }
  if (isSpendCeilingReached(grant)) {
    return false;
  }
  if (isGrantExhaustedByOperations(grant)) {
    return false;
  }
  return true;
}

/** Derives the live status without mutating the record. */
export function effectiveGrantStatus(grant: GovernedGrant, now: Date = new Date()): GrantStatus {
  if (grant.status === 'revoked') {
    return 'revoked';
  }
  if (isGrantExpired(grant, now)) {
    return 'expired';
  }
  if (isSpendCeilingReached(grant) || isGrantExhaustedByOperations(grant)) {
    return 'exhausted';
  }
  return grant.status;
}

/**
 * Records one operation against the grant: returns a new grant with the
 * amount and operation counters advanced, flipping an active grant to
 * 'exhausted' exactly when a cap is hit. Consuming an inactive grant is
 * fail-closed. The input record is never mutated.
 */
export function consumeOperation(grant: GovernedGrant, input: ConsumeOperationInput = {}): GovernedGrant {
  const amount = input.amount ?? 0;
  if (!Number.isFinite(amount) || amount < 0) {
    fail('operation amount must be a non-negative finite number');
  }
  if (grant.status !== 'active' || isGrantExpired(grant, input.now ?? new Date())) {
    fail(`cannot consume operation on inactive grant '${grant.grantId}'`);
  }
  const usedAmount = grant.budget.usedAmount + amount;
  const usedOperations = (grant.budget.usedOperations ?? 0) + 1;
  const exhausted =
    usedAmount >= grant.budget.limitAmount ||
    (grant.budget.maxOperations !== undefined && usedOperations >= grant.budget.maxOperations);
  return {
    ...grant,
    budget: { ...grant.budget, usedAmount, usedOperations },
    status: exhausted && grant.status === 'active' ? 'exhausted' : grant.status,
  };
}

/** Revokes an active mandate; the reason is mandatory for auditability. */
export function revokeGrant(grant: GovernedGrant, reason: string): GovernedGrant {
  if (!reason) {
    fail('revocation reason is required');
  }
  return { ...grant, status: 'revoked', revocationReason: reason };
}
