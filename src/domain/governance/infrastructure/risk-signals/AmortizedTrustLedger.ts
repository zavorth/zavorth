/**
 * Amortized trust ledger: a deterministic counter of clean executions per
 * trust domain (workspace + capability scope). Credit only ever dispenses
 * confirmation for light, reversible, in-zone actions consumed elsewhere;
 * it can NEVER waive inviolable capabilities — that ceiling is enforced by
 * AmortizedTrustSignalProvider as a deny, even at maximum credit.
 *
 * In-memory by design for v1 (no cross-restart persistence); injectable
 * clock keeps every transition deterministic under test.
 */
export type TrustDomainKey = string;

export interface TrustLedgerEntry {
  cleanExecutions: number;
  lastRecordedAtMs: number;
}

/** Hard ceiling: credit saturates here and never grows past it. */
export const MAX_TRUST_CREDIT = 1000;

export class AmortizedTrustLedger {
  private readonly entries = new Map<TrustDomainKey, TrustLedgerEntry>();

  public constructor(private readonly nowMs: () => number = () => Date.now()) {}

  public recordCleanExecution(domain: TrustDomainKey): TrustLedgerEntry {
    const current = this.entries.get(domain);
    const next: TrustLedgerEntry = {
      cleanExecutions: Math.min(MAX_TRUST_CREDIT, (current?.cleanExecutions ?? 0) + 1),
      lastRecordedAtMs: this.nowMs(),
    };
    this.entries.set(domain, next);
    return next;
  }

  public creditFor(domain: TrustDomainKey): number {
    return this.entries.get(domain)?.cleanExecutions ?? 0;
  }

  public resetForTests(): void {
    this.entries.clear();
  }
}

export function trustDomainFor(workspaceRoot: string | null, capabilityTag: string): TrustDomainKey {
  return `${(workspaceRoot || '').trim().toLowerCase()}::${capabilityTag.trim().toLowerCase()}`;
}
