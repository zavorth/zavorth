import {
  type DeclarativeCapabilityMetadata,
  meetsSelectionTrustLevel,
  type SelectionTrustLevel,
} from './DeclarativeCapabilityMetadata.js';

/**
 * SelectionPlane primitive 2/5 (Phase P0).
 *
 * Fail-closed hard-constraint filter: a candidate survives only when its
 * declarative metadata explicitly satisfies every active requirement.
 * Missing declarations eliminate the candidate — absence is never assumed
 * to be permission. Every elimination carries a one-sentence audit reason.
 */
export interface ConstrainedCandidate {
  readonly capabilityId: string;
  readonly metadata: DeclarativeCapabilityMetadata | null;
}

export interface SelectionRequirements {
  readonly trustLevel?: SelectionTrustLevel;
  readonly requiredTags?: readonly string[];
  readonly excludedTags?: readonly string[];
  readonly environment?: string;
}

export interface ConstraintElimination {
  readonly capabilityId: string;
  readonly reason: string;
}

export interface ConstraintFilterResult<T extends ConstrainedCandidate> {
  readonly survivors: readonly T[];
  readonly eliminated: readonly ConstraintElimination[];
}

export function filterByConstraints<T extends ConstrainedCandidate>(
  candidates: readonly T[],
  requirements: SelectionRequirements,
): ConstraintFilterResult<T> {
  const survivors: T[] = [];
  const eliminated: ConstraintElimination[] = [];
  for (const candidate of candidates) {
    const elimination = evaluateConstraints(candidate, requirements);
    if (elimination) {
      eliminated.push(elimination);
    } else {
      survivors.push(candidate);
    }
  }
  return { survivors, eliminated };
}

function evaluateConstraints(
  candidate: ConstrainedCandidate,
  requirements: SelectionRequirements,
): ConstraintElimination | null {
  const { capabilityId } = candidate;
  const metadata = candidate.metadata;
  if (!metadata) {
    return {
      capabilityId,
      reason: `Candidate '${capabilityId}' provided no valid declarative metadata; fail-closed elimination.`,
    };
  }
  if (requirements.trustLevel && !meetsSelectionTrustLevel(requirements.trustLevel, metadata.requiredTrustLevel)) {
    return {
      capabilityId,
      reason: `Candidate '${capabilityId}' requires trust '${metadata.requiredTrustLevel}' which exceeds session trust '${requirements.trustLevel}'.`,
    };
  }
  for (const tag of requirements.requiredTags ?? []) {
    if (!metadata.tags.includes(tag)) {
      return {
        capabilityId,
        reason: `Candidate '${capabilityId}' does not declare required tag '${tag}'.`,
      };
    }
  }
  for (const tag of requirements.excludedTags ?? []) {
    if (metadata.tags.includes(tag)) {
      return {
        capabilityId,
        reason: `Candidate '${capabilityId}' declares excluded tag '${tag}'.`,
      };
    }
  }
  if (requirements.environment && !metadata.supportedEnvironments.includes(requirements.environment)) {
    return {
      capabilityId,
      reason: `Candidate '${capabilityId}' does not declare support for environment '${requirements.environment}' (fail-closed).`,
    };
  }
  return null;
}
