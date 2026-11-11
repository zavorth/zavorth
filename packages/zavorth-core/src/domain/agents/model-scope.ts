import type { ProviderReasoningScale } from '../effort/reasoning-scale';

/**
 * The model fallback chain of a scope.
 *
 * The preferred list is tried first, the fallback list second. The reasoning
 * vocabulary records which reasoning values the scope is allowed to ask for,
 * which is a subset of the provider reasoning scale.
 */
export interface ModelScope {
  readonly preferredModelIds: readonly string[];
  readonly fallbackModelIds: readonly string[];
  readonly reasoningVocabulary: readonly ProviderReasoningScale[];
}

/**
 * Picks the first usable model of a scope.
 *
 * The preferred list wins over the fallback list, and within each list the
 * order of the chain is respected. When no model of either list is usable
 * the scope has no answer and `null` is returned.
 *
 * @param scope - The model scope holding the fallback chain.
 * @param isUsable - The predicate that tells whether a model may be used.
 * @returns The selected model id, or `null` when none is usable.
 */
export function selectUsableModel(
  scope: ModelScope,
  isUsable: (modelId: string) => boolean,
): string | null {
  for (const modelId of scope.preferredModelIds) {
    if (isUsable(modelId)) {
      return modelId;
    }
  }

  for (const modelId of scope.fallbackModelIds) {
    if (isUsable(modelId)) {
      return modelId;
    }
  }

  return null;
}
