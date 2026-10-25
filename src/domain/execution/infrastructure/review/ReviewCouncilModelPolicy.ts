/**
 * Council model assignment without engine-side matching.
 *
 * The running assistant (or the operator, through config) resolves each
 * reviewer's free-text model preference into a concrete { providerId, modelId }
 * reference — the assistant has the provider catalog and the conversation, so
 * it is the right component to interpret "usa o modelo X do provider Y". The
 * engine never matches ids, names, or patterns itself: it accepts resolved
 * references, applies a deterministic default for headless runs, and reports
 * exactly what it used.
 */

import type {
  ReviewCouncilCatalogProvider,
  ReviewCouncilModelAssignment,
} from './ReviewCouncilTypes.js';
import type { ReviewCouncilReviewerDefinition } from './ReviewCouncilRegistry.js';

export type ReviewCouncilModelResolutionSource =
  | 'llm-resolved'
  | 'operator-pinned'
  | 'default'
  | 'unresolved';

export type ReviewCouncilResolvedModel = {
  providerId: string;
  modelId: string;
};

export type ReviewCouncilModelResolutionInput = {
  definitions: ReviewCouncilReviewerDefinition[];
  /** References resolved by the assistant or pinned by the operator, keyed by reviewer id. */
  resolvedModels?: Record<string, ReviewCouncilResolvedModel | null> | null;
  /** Pins that came from explicit operator configuration rather than the assistant. */
  pinnedModelIds?: string[] | null;
  catalog?: ReviewCouncilCatalogProvider[] | null;
  authorModel?: string | null;
};

function firstReasoningModel(catalog: ReviewCouncilCatalogProvider[]): ReviewCouncilResolvedModel | null {
  for (const provider of catalog) {
    for (const model of provider.models) {
      if (model.reasoning) {
        return { providerId: provider.id, modelId: model.id };
      }
    }
  }
  return null;
}

function assignmentFrom(
  model: ReviewCouncilResolvedModel | null,
  resolution: ReviewCouncilModelResolutionSource,
  authorModel: string | null,
): ReviewCouncilModelAssignment {
  const modelName = model?.modelId ?? '';
  return {
    providerId: model?.providerId ?? '',
    modelId: model?.modelId ?? '',
    modelName,
    resolution,
    reducedIndependence: Boolean(
      authorModel && model && `${model.providerId}/${model.modelId}` === authorModel,
    ),
  };
}

/**
 * Builds one model assignment per reviewer. Resolved references win, the
 * deterministic catalog default covers headless runs, and a reviewer without
 * any model stays explicitly unresolved instead of throwing.
 */
export function resolveCouncilAssignments(
  input: ReviewCouncilModelResolutionInput,
): Record<string, ReviewCouncilModelAssignment> {
  const catalog = input.catalog ?? [];
  const authorModel = input.authorModel?.trim() || null;
  const pinned = new Set(input.pinnedModelIds ?? []);
  const fallback = firstReasoningModel(catalog);
  const assignments: Record<string, ReviewCouncilModelAssignment> = {};

  for (const definition of input.definitions) {
    const resolved = input.resolvedModels?.[definition.id] ?? null;
    if (resolved?.providerId && resolved?.modelId) {
      const reference = `${resolved.providerId}/${resolved.modelId}`;
      assignments[definition.id] = assignmentFrom(
        resolved,
        pinned.has(reference) ? 'operator-pinned' : 'llm-resolved',
        authorModel,
      );
      continue;
    }
    assignments[definition.id] = assignmentFrom(
      fallback,
      fallback ? 'default' : 'unresolved',
      authorModel,
    );
  }

  return assignments;
}
