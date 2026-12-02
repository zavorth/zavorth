import type { ModelModality } from './ProviderCatalogContracts.js';
import { getDefaultProviderIntegrationRegistry } from './ProviderIntegrationRegistry.js';
import { DynamicModelCatalogService } from './DynamicModelCatalogService.js';

/**
 * Model kinds read by the legacy config ladder. They are a projection of the
 * operation vocabulary: `vision` and `default` both consume a text model.
 */
export type DeclaredModelKind = 'text' | 'image' | 'video' | 'speech' | 'transcription' | 'music' | 'embedding';

const KIND_MODALITIES: Readonly<Record<DeclaredModelKind, readonly ModelModality[]>> = {
  text: ['text'],
  image: ['image'],
  video: ['video'],
  speech: ['audio'],
  transcription: ['audio'],
  music: ['audio'],
  embedding: ['embedding'],
};

function normalizeId(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

/**
 * Returns the model explicitly declared as the provider default for a kind.
 *
 * Sources, in order:
 * 1. the provider route's `primary` model;
 * 2. the family `defaultModelName`.
 *
 * Dynamic catalog providers have no declared primary, so the only unambiguous
 * default is a single-entry model map. Anything else returns `null`; callers
 * must fail closed instead of inventing a model.
 */
export function resolveDeclaredDefaultModel(
  providerId: string,
  kind: DeclaredModelKind = 'text',
): string | null {
  const normalizedProviderId = normalizeId(providerId);
  if (!normalizedProviderId) {
    return null;
  }

  const registry = getDefaultProviderIntegrationRegistry();
  const resolution = registry.resolveProvider(normalizedProviderId);

  if (resolution) {
    const modalities = KIND_MODALITIES[kind];
    const matching = resolution.manifest.routes
      .filter((route) => modalities.some((modality) => route.modalities.includes(modality)))
      .sort((left, right) => {
        const leftExact = normalizeId(left.providerId) === normalizeId(resolution.manifest.providerId) ? 0 : 1;
        const rightExact = normalizeId(right.providerId) === normalizeId(resolution.manifest.providerId) ? 0 : 1;
        return leftExact - rightExact || left.routeId.localeCompare(right.routeId);
      });

    const route = matching[0];
    if (!route) {
      return null;
    }

    const primary = route.models
      ?.find((model) =>
        model.primary === true &&
        (!model.modalities?.length || modalities.some((modality) => model.modalities?.includes(modality))),
      )
      ?.modelId;
    if (primary) {
      return primary;
    }

    const family = resolution.manifest.families.find((entry) =>
      route.familyIds.includes(entry.familyId) &&
      (entry.modalities.length === 0 || modalities.some((modality) => entry.modalities.includes(modality))),
    );
    return family?.defaultModelName ?? null;
  }

  const dynamicProvider = dynamicCatalogProvider(normalizedProviderId);
  if (!dynamicProvider) {
    return null;
  }
  const modelIds = Object.keys(dynamicProvider.models);
  return modelIds.length === 1 ? modelIds[0] : null;
}

function dynamicCatalogProvider(providerId: string) {
  try {
    return DynamicModelCatalogService.getProvider(providerId);
  } catch {
    return null;
  }
}
