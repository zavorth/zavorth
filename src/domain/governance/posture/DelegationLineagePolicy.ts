import type {
  ApprovalPostureAgentLineage,
  ApprovalPostureAgentLineageLink,
  ApprovalPostureDelegationCard,
} from './ApprovalPostureContract.js';

export type DelegationLineageEvaluation = {
  /** True when no child link widens the attenuated subset of its parent. */
  attenuated: boolean;
  /** True when the requested capability stays inside the leaf link subset. */
  withinScope: boolean;
  /** Delegation card to register on an approval spine; null when the chain holds. */
  card: ApprovalPostureDelegationCard | null;
  reason: string;
};

export type DelegationLineageAmplification = {
  index: number;
  childAgentId: string;
  parentAgentId: string | null;
};

function normalizeCapabilityPattern(value: string): string {
  return String(value || '').trim().toLowerCase();
}

/**
 * Language containment for the shared capability pattern grammar:
 * every capability matched by `covered` must also be matched by `covering`.
 * Patterns share the grammar of `matchesCapabilityPattern` in the resolver
 * (`*` suffix wildcards, `prefix.*` namespace wildcards, `*` full wildcard).
 */
export function capabilityPatternCoversPattern(covering: string, covered: string): boolean {
  const cover = normalizeCapabilityPattern(covering);
  const under = normalizeCapabilityPattern(covered);
  if (!cover || !under) {
    return false;
  }
  if (cover === '*') {
    return true;
  }
  if (cover.endsWith('.*')) {
    const coverPrefix = cover.slice(0, -2);
    if (under === coverPrefix || under.startsWith(`${coverPrefix}.`)) {
      return true;
    }
    // A namespace wildcard covers a narrower wildcard of the same namespace.
    return under.endsWith('.*') && under.slice(0, -2).startsWith(`${coverPrefix}.`);
  }
  if (cover.endsWith('*')) {
    const coverPrefix = cover.slice(0, -1);
    if (under.startsWith(coverPrefix)) {
      return true;
    }
    return under.endsWith('*') && under.slice(0, -1).startsWith(coverPrefix);
  }
  // A concrete pattern covers only itself — never any wildcard.
  return cover === under;
}

/**
 * Strict attenuation check: every capability pattern the child holds must be
 * covered by some pattern the parent holds. An empty child set is the most
 * attenuated grant and always valid.
 */
export function isAttenuatedCapabilitySubset(
  parent: readonly string[],
  child: readonly string[],
): boolean {
  return child.every((childPattern) =>
    parent.some((parentPattern) => capabilityPatternCoversPattern(parentPattern, childPattern)),
  );
}

/**
 * Finds the first delegation link that widens the attenuated subset of its
 * parent. Fail-closed: an amplified chain is invalid as a whole, no matter
 * which link lied.
 */
export function findLineageAmplification(
  lineage: ApprovalPostureAgentLineage,
): DelegationLineageAmplification | null {
  for (let index = 1; index < lineage.length; index += 1) {
    const parent: ApprovalPostureAgentLineageLink = lineage[index - 1];
    const child: ApprovalPostureAgentLineageLink = lineage[index];
    if (!isAttenuatedCapabilitySubset(parent.attenuatedCapabilities, child.attenuatedCapabilities)) {
      return { index, childAgentId: child.agentId, parentAgentId: parent.agentId };
    }
  }
  return null;
}

function matchesRequestedCapability(
  capability: string,
  aliases: readonly string[],
  patterns: readonly string[],
): boolean {
  const candidates = [capability, ...aliases];
  return candidates.some((candidate) =>
    patterns.some((pattern) => capabilityPatternCoversPattern(pattern, candidate)),
  );
}

/**
 * Validates the real delegation chain for one requested capability.
 * The chain is ordered from the delegating root to the acting agent; the
 * leaf link carries the attenuated subset the acting agent actually holds.
 * Any amplification along the chain, or a capability outside the leaf
 * subset, produces a delegation card — the decision is never `allow`.
 */
export function evaluateDelegationLineage(input: {
  lineage: ApprovalPostureAgentLineage;
  capability: string;
  capabilityAliases?: readonly string[];
}): DelegationLineageEvaluation {
  const { lineage } = input;
  const leaf = lineage[lineage.length - 1];
  const parent = lineage.length > 1 ? lineage[lineage.length - 2] : null;

  const amplification = findLineageAmplification(lineage);
  if (amplification) {
    return {
      attenuated: false,
      withinScope: false,
      card: {
        childAgentId: amplification.childAgentId,
        parentAgentId: amplification.parentAgentId,
        requestedCapability: input.capability,
        reason: 'lineage_amplified',
      },
      reason: `Delegation lineage amplified at link ${amplification.index}: agent "${amplification.childAgentId}" holds capabilities beyond the attenuated subset of parent "${amplification.parentAgentId}".`,
    };
  }

  const withinScope = matchesRequestedCapability(
    input.capability,
    input.capabilityAliases || [],
    leaf.attenuatedCapabilities,
  );
  if (withinScope) {
    return { attenuated: true, withinScope: true, card: null, reason: 'Capability within attenuated subset.' };
  }

  return {
    attenuated: true,
    withinScope: false,
    card: {
      childAgentId: leaf.agentId,
      parentAgentId: parent ? parent.agentId : null,
      requestedCapability: input.capability,
      reason: 'attenuation_exceeded',
    },
    reason: `Capability "${input.capability}" exceeds the attenuated mandate delegated to agent "${leaf.agentId}".`,
  };
}
