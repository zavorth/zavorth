import { INVARIOLABLE_MANDATE_CAPABILITY_TAGS } from '../approvals/UnifiedApprovalHarnessService.js';
import {
  abstainVote,
  denyVote,
  normalizeCapabilityTag,
  type IRiskSignalProvider,
  type RiskSignalInput,
  type RiskSignalVote,
} from './RiskSignalProvider.js';

/**
 * Declared-capability signal: containment of the call's capability tags
 * inside the active mandate scope. Denies when a tag falls outside the
 * mandate tags, or when an inviolable tag (unrestricted shell, external
 * network, credentials, permanent deletion) appears without explicit
 * per-call human approval. Never approves: absence of violation abstains
 * and leaves the legacy machinery in charge.
 */
export class DeclaredCapabilitySignalProvider implements IRiskSignalProvider {
  public readonly id = 'declared-capability';

  public vote(input: RiskSignalInput): RiskSignalVote {
    for (const rawTag of input.capabilityTags) {
      const tag = normalizeCapabilityTag(rawTag);
      if (!tag) {
        continue;
      }
      if (!input.hasExplicitApproval && isInviolableTag(tag)) {
        return denyVote(
          this.id,
          `capability "${tag}" is inviolable and requires explicit per-call approval`,
          { capabilityTag: tag },
        );
      }
      if (input.mandateTags && !isTagCovered(tag, input.mandateTags)) {
        return denyVote(
          this.id,
          `capability "${tag}" is outside the active mandate tags`,
          { capabilityTag: tag },
        );
      }
    }
    return abstainVote(this.id, 'all call capabilities are inside the mandate scope');
  }
}

function isInviolableTag(tag: string): boolean {
  return INVARIOLABLE_MANDATE_CAPABILITY_TAGS.some(
    (inviolable) => normalizeCapabilityTag(inviolable) === tag,
  );
}

function isTagCovered(tag: string, mandateTags: readonly string[]): boolean {
  return mandateTags.some((mandateTag) => normalizeCapabilityTag(mandateTag) === tag);
}
