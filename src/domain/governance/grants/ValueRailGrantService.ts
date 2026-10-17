import {
  type GovernedGrant,
  type GrantBudget,
  type CreateGovernedGrantInput,
  createGrant,
  isGrantActive,
  isSpendCeilingReached,
  isGrantExhaustedByOperations,
  effectiveGrantStatus,
  consumeOperation,
  revokeGrant,
} from './GrantKernel.js';

export interface CreateValueRailGrantInput {
  readonly grantId?: string;
  readonly principal: string;
  readonly capability?: string;
  readonly budget: {
    readonly limitAmount: number;
    readonly currency: string;
    readonly maxOperations?: number;
  };
  readonly ttlMs?: number;
  readonly grantedBy?: string;
}

export interface ValueRailGrantViabilityResult {
  readonly viable: boolean;
  readonly error?: string;
  readonly effectiveStatus?: string;
}

export class ValueRailGrantService {
  private readonly grants = new Map<string, GovernedGrant>();

  public registerGrant(grant: GovernedGrant): void {
    if (grant.domain !== 'value-rail') {
      throw new Error(`[ValueRailGrantService] Grant domain must be 'value-rail' (received '${grant.domain}')`);
    }
    this.grants.set(grant.grantId, grant);
  }

  public createValueRailGrant(input: CreateValueRailGrantInput, now: Date = new Date()): GovernedGrant {
    const kernelInput: CreateGovernedGrantInput = {
      domain: 'value-rail',
      principal: input.principal,
      capability: input.capability ?? 'rail:*',
      budget: {
        limitAmount: input.budget.limitAmount,
        currency: input.budget.currency,
        ...(input.budget.maxOperations !== undefined ? { maxOperations: input.budget.maxOperations } : {}),
      },
      ttlMs: input.ttlMs ?? 24 * 60 * 60 * 1000, // Default: 24h
      grantedBy: input.grantedBy ?? 'value-hub-controller',
      ...(input.grantId ? { grantId: input.grantId } : {}),
    };

    const grant = createGrant(kernelInput, now);
    this.grants.set(grant.grantId, grant);
    return grant;
  }

  public getGrant(grantId: string): GovernedGrant | undefined {
    return this.grants.get(grantId);
  }

  public listGrants(): readonly GovernedGrant[] {
    return Array.from(this.grants.values());
  }

  public clearGrants(): void {
    this.grants.clear();
  }

  public resolveGrant(tokenOrId?: string): GovernedGrant | undefined {
    if (!tokenOrId) {
      return undefined;
    }
    return this.grants.get(tokenOrId);
  }

  public checkGrantViability(
    grant: GovernedGrant,
    amount: number,
    currency: string,
    now: Date = new Date(),
  ): ValueRailGrantViabilityResult {
    const status = effectiveGrantStatus(grant, now);

    if (status === 'revoked') {
      return {
        viable: false,
        effectiveStatus: status,
        error: `Grant mandate '${grant.grantId}' has been revoked (${grant.revocationReason ?? 'no reason provided'})`,
      };
    }

    if (status === 'expired') {
      return {
        viable: false,
        effectiveStatus: status,
        error: `Grant mandate '${grant.grantId}' expired at ${grant.expiresAt}`,
      };
    }

    if (status === 'exhausted' || isSpendCeilingReached(grant) || isGrantExhaustedByOperations(grant)) {
      return {
        viable: false,
        effectiveStatus: 'exhausted',
        error: `Grant mandate '${grant.grantId}' is exhausted (used: ${grant.budget.usedAmount}/${grant.budget.limitAmount} ${grant.budget.currency}, operations: ${grant.budget.usedOperations ?? 0}/${grant.budget.maxOperations ?? 'unlimited'})`,
      };
    }

    if (!isGrantActive(grant, now)) {
      return {
        viable: false,
        effectiveStatus: status,
        error: `Grant mandate '${grant.grantId}' is not active (current status: ${status})`,
      };
    }

    // Currency verification: strict budget ISO currency match
    const normalizedGrantCurrency = grant.budget.currency.toUpperCase().trim();
    const normalizedRequestedCurrency = currency.toUpperCase().trim();
    if (normalizedGrantCurrency !== normalizedRequestedCurrency) {
      return {
        viable: false,
        effectiveStatus: status,
        error: `Grant currency mismatch: grant '${grant.grantId}' authorizes ${normalizedGrantCurrency}, but transaction requested ${normalizedRequestedCurrency}`,
      };
    }

    // Spend headroom check
    if (Number.isFinite(grant.budget.limitAmount)) {
      const remainingSpend = grant.budget.limitAmount - grant.budget.usedAmount;
      if (amount > remainingSpend) {
        return {
          viable: false,
          effectiveStatus: status,
          error: `Grant spend ceiling exceeded: requested ${amount} ${currency}, but only ${remainingSpend} ${currency} remains in grant '${grant.grantId}'`,
        };
      }
    }

    return {
      viable: true,
      effectiveStatus: 'active',
    };
  }

  public consumeGrant(grantId: string, amount: number, now: Date = new Date()): GovernedGrant {
    const current = this.grants.get(grantId);
    if (!current) {
      throw new Error(`[ValueRailGrantService] Cannot consume non-existent grant '${grantId}'`);
    }

    const updated = consumeOperation(current, { amount, now });
    this.grants.set(grantId, updated);
    return updated;
  }

  public revokeGrant(grantId: string, reason: string): GovernedGrant {
    const current = this.grants.get(grantId);
    if (!current) {
      throw new Error(`[ValueRailGrantService] Cannot revoke non-existent grant '${grantId}'`);
    }

    const updated = revokeGrant(current, reason);
    this.grants.set(grantId, updated);
    return updated;
  }
}

let globalValueRailGrantServiceInstance: ValueRailGrantService | null = null;

export function getGlobalValueRailGrantService(): ValueRailGrantService {
  if (!globalValueRailGrantServiceInstance) {
    globalValueRailGrantServiceInstance = new ValueRailGrantService();
  }
  return globalValueRailGrantServiceInstance;
}

export function resetGlobalValueRailGrantService(): void {
  if (globalValueRailGrantServiceInstance) {
    globalValueRailGrantServiceInstance.clearGrants();
  }
  globalValueRailGrantServiceInstance = null;
}
