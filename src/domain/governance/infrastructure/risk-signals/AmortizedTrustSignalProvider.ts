import { AmortizedTrustLedger, trustDomainFor } from './AmortizedTrustLedger.js';
import {
  abstainVote,
  denyVote,
  normalizeCapabilityTag,
  type IRiskSignalProvider,
  type RiskSignalInput,
  type RiskSignalVote,
} from './RiskSignalProvider.js';

/**
 * Amortized-trust signal with a hard blast-radius ceiling (architectural
 * rule 3): clean-history credit is advisory only and can NEVER waive an
 * inviolable capability (unrestricted shell, external network,
 * credentials, permanent deletion) without explicit per-call approval.
 * This provider therefore only ever denies — at maximum credit, on a
 * plain workspace, it abstains and lets the legacy machinery decide.
 */
export class AmortizedTrustSignalProvider implements IRiskSignalProvider {
  public readonly id = 'amortized-trust';

  public constructor(private readonly ledger: AmortizedTrustLedger = new AmortizedTrustLedger()) {}

  public recordCleanExecution(workspaceRoot: string | null, capabilityTag: string): void {
    this.ledger.recordCleanExecution(trustDomainFor(workspaceRoot, capabilityTag));
  }

  public creditFor(workspaceRoot: string | null, capabilityTag: string): number {
    return this.ledger.creditFor(trustDomainFor(workspaceRoot, capabilityTag));
  }

  public vote(input: RiskSignalInput): RiskSignalVote {
    for (const rawTag of input.capabilityTags) {
      const tag = normalizeCapabilityTag(rawTag);
      if (!tag) {
        continue;
      }
      if (!input.hasExplicitApproval && isInviolableTag(tag)) {
        return denyVote(
          this.id,
          `trust ceiling: capability "${tag}" is never waived by clean history without explicit approval`,
          { capabilityTag: tag, credit: this.creditFor(input.workspaceRoot, tag) },
        );
      }
    }
    return abstainVote(this.id, 'trust credit is advisory only and never authorizes');
  }
}

function isInviolableTag(tag: string): boolean {
  return tag === 'shell.unrestricted'
    || tag === 'network.external'
    || tag === 'credentials'
    || tag === 'delete.permanent';
}
