import type {
  GovernedReviewAgentRole,
  GovernedReviewAgentRoleKind,
} from './GovernedReviewTypes.js';
import { resolveCouncilAssignments } from './ReviewCouncilModelPolicy.js';
import type { ReviewCouncilReviewerDefinition } from './ReviewCouncilRegistry.js';
import type {
  ReviewCouncilModelAssignment,
  ReviewCouncilModelCatalog,
  ReviewCouncilPlan,
  ReviewCouncilReviewer,
} from './ReviewCouncilTypes.js';

export type ReviewCouncilPlanInput = {
  definitions: ReviewCouncilReviewerDefinition[];
  resolvedModels?: Record<string, { providerId: string; modelId: string } | null> | null;
  pinnedModelIds?: string[] | null;
  catalog?: ReviewCouncilModelCatalog | null;
  authorModel?: string | null;
  /** Model the runtime is configured to use; preferred over the catalog default. */
  preferredDefault?: { providerId: string; modelId: string } | null;
};

export function roleFor(
  definition: ReviewCouncilReviewerDefinition,
  model: ReviewCouncilModelAssignment,
): GovernedReviewAgentRole {
  const blind = definition.blind === true;
  return {
    id: `council-${definition.id}`,
    kind: (definition.kind ?? 'bug-review') as GovernedReviewAgentRoleKind,
    label: definition.name,
    objective: definition.objective,
    readOnly: true,
    requiresApprovalBeforeMutation: true,
    model: model.providerId && model.modelId
      ? { providerId: model.providerId, modelId: model.modelId, modelName: model.modelName }
      : undefined,
    policyTags: blind
      ? ['review-council', definition.id, 'blind-review']
      : ['review-council', definition.id],
  };
}

/**
 * Plans the council from the reviewer registry: one read-only reviewer per
 * enabled definition, each with its resolved model and its blind flag. The
 * roster is data — new, edited, or retired reviewers flow through here without
 * engine changes.
 */
export function planReviewCouncil(input: ReviewCouncilPlanInput): ReviewCouncilPlan {
  const definitions = input.definitions.filter((definition) => definition.enabled !== false);
  const catalog = input.catalog?.listProviders() ?? [];
  const assignments = resolveCouncilAssignments({
    definitions,
    resolvedModels: input.resolvedModels ?? null,
    pinnedModelIds: input.pinnedModelIds ?? null,
    catalog,
    authorModel: input.authorModel ?? null,
    ...(input.preferredDefault ? { preferredDefault: input.preferredDefault } : {}),
  });

  const reviewers: ReviewCouncilReviewer[] = definitions.map((definition) => ({
    role: roleFor(definition, assignments[definition.id]),
    reviewerId: definition.id,
    receivesIntentBriefing: definition.blind !== true,
    model: assignments[definition.id],
  }));

  return {
    reviewers,
    agentPlan: reviewers.map((reviewer) => reviewer.role),
    blindReviewerIds: reviewers
      .filter((reviewer) => !reviewer.receivesIntentBriefing)
      .map((reviewer) => reviewer.role.id),
    assignments,
    reducedIndependenceNotes: reviewers
      .filter((reviewer) => reviewer.model.reducedIndependence)
      .map((reviewer) =>
        `${reviewer.role.id} resolves to the author model (${reviewer.model.providerId}/${reviewer.model.modelId}); independence is reduced`),
    degraded: reviewers.some((reviewer) => reviewer.model.modelId === ''),
  };
}
