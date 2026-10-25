import type { GovernedReviewAgentRole, GovernedReviewAgentRoleKind } from './GovernedReviewTypes.js';
import { resolveCouncilModels } from './ReviewCouncilModelPolicy.js';
import type {
  ReviewCouncilConfig,
  ReviewCouncilLens,
  ReviewCouncilModelAssignment,
  ReviewCouncilModelCatalog,
  ReviewCouncilPlan,
  ReviewCouncilReviewer,
} from './ReviewCouncilTypes.js';

type LensSpec = {
  lens: ReviewCouncilLens;
  roleId: string;
  label: string;
  kind: GovernedReviewAgentRoleKind;
  objective: string;
  receivesIntentBriefing: boolean;
};

const LENS_SPECS: LensSpec[] = [
  {
    lens: 'correctness',
    roleId: 'council-correctness',
    label: 'Correctness Reviewer',
    kind: 'bug-review',
    objective: 'Hunt logic errors, broken conditions, nullability gaps, and unhandled paths in the change.',
    receivesIntentBriefing: true,
  },
  {
    lens: 'security',
    roleId: 'council-security',
    label: 'Security Reviewer',
    kind: 'security-review',
    objective: 'Hunt authorization bypass, injection, data exposure, and unsafe operations in the change.',
    receivesIntentBriefing: true,
  },
  {
    lens: 'regression',
    roleId: 'council-regression',
    label: 'Regression Reviewer',
    kind: 'regression-review',
    objective: 'Trace callers of changed functions, contract breaks, and missing migration or test paths.',
    receivesIntentBriefing: true,
  },
  {
    lens: 'policy',
    roleId: 'council-policy',
    label: 'Policy Reviewer',
    kind: 'policy-review',
    objective: 'Compare the change against repository rules, approval boundaries, and declared contracts.',
    receivesIntentBriefing: true,
  },
  {
    lens: 'robustness',
    roleId: 'council-robustness',
    label: 'Blind Robustness Reviewer',
    kind: 'bug-review',
    objective: 'Hunt edge cases, silent drops, unbounded growth, and failure modes from the diff alone. Intent briefings suppress scrutiny of paths the author declared intentional; this reviewer receives none.',
    receivesIntentBriefing: false,
  },
];

function roleFor(
  spec: LensSpec,
  model: ReviewCouncilModelAssignment,
): GovernedReviewAgentRole {
  return {
    id: spec.roleId,
    kind: spec.kind,
    label: spec.label,
    objective: spec.objective,
    readOnly: true,
    requiresApprovalBeforeMutation: true,
    model: model.providerId && model.modelId
      ? { providerId: model.providerId, modelId: model.modelId, modelName: model.modelName }
      : undefined,
    policyTags: spec.receivesIntentBriefing
      ? ['review-council', spec.lens]
      : ['review-council', spec.lens, 'blind-review'],
  };
}

/**
 * Builds the council roster: one read-only reviewer per lens, the blind
 * robustness reviewer flagged as intent-free, and one resolved model per
 * reviewer. Roles flow through the governed review agent orchestrator
 * unchanged; the council adds lenses, isolation flags, and model resolution.
 */
export function planReviewCouncil(input: {
  catalog: ReviewCouncilModelCatalog;
  config?: ReviewCouncilConfig | null;
}): ReviewCouncilPlan {
  const config = input.config ?? {};
  const { assignments, unavailablePins, resolutionNotes } = resolveCouncilModels({ catalog: input.catalog, config });

  const reviewers: ReviewCouncilReviewer[] = LENS_SPECS.map((spec) => ({
    role: roleFor(spec, assignments[spec.lens]),
    lens: spec.lens,
    receivesIntentBriefing: spec.receivesIntentBriefing,
    model: assignments[spec.lens],
  }));

  const independenceNotes = reviewers
    .filter((reviewer) => reviewer.model.reducedIndependence)
    .map((reviewer) =>
      `${reviewer.role.id} resolves to the author model (${reviewer.model.providerId}/${reviewer.model.modelId}); independence is reduced`);

  return {
    reviewers,
    agentPlan: reviewers.map((reviewer) => reviewer.role),
    blindReviewerIds: reviewers
      .filter((reviewer) => !reviewer.receivesIntentBriefing)
      .map((reviewer) => reviewer.role.id),
    unavailablePins,
    resolutionNotes,
    independenceNotes,
    degraded: reviewers.some((reviewer) => reviewer.model.modelId === ''),
  };
}
