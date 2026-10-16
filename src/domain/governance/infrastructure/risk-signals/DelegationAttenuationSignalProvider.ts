import {
  findLineageAmplification,
  isAttenuatedCapabilitySubset,
} from '../../posture/DelegationLineagePolicy.js';
import {
  abstainVote,
  denyVote,
  normalizeCapabilityTag,
  type IRiskSignalProvider,
  type RiskSignalInput,
  type RiskSignalVote,
} from './RiskSignalProvider.js';

/**
 * Delegation-attenuation signal: arithmetic over the real delegation chain.
 * Denies when any child link widens its parent's attenuated subset, or
 * when a call capability falls outside the leaf link subset. Reuses the
 * pure lineage functions (no duplicated logic). Without lineage the
 * provider abstains and the legacy posture machinery governs.
 */
export class DelegationAttenuationSignalProvider implements IRiskSignalProvider {
  public readonly id = 'delegation-attenuation';

  public vote(input: RiskSignalInput): RiskSignalVote {
    const lineage = input.lineage;
    if (!lineage || lineage.length === 0) {
      return abstainVote(this.id, 'no delegation lineage present');
    }
    const amplification = findLineageAmplification(lineage);
    if (amplification) {
      return denyVote(
        this.id,
        `lineage amplification at link ${amplification.index}: "${amplification.childAgentId}" is wider than "${amplification.parentAgentId ?? 'root'}"`,
        { linkIndex: amplification.index },
      );
    }
    const leaf = lineage[lineage.length - 1];
    for (const rawTag of input.capabilityTags) {
      const tag = normalizeCapabilityTag(rawTag);
      if (!tag) {
        continue;
      }
      if (!isAttenuatedCapabilitySubset(leaf.attenuatedCapabilities, [tag])) {
        return denyVote(
          this.id,
          `capability "${tag}" is outside the leaf attenuated subset`,
          { capabilityTag: tag },
        );
      }
    }
    return abstainVote(this.id, 'lineage holds attenuation for every call capability');
  }
}
