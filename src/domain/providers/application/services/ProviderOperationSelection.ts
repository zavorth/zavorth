import { config } from '../../../../shared/config/index.js';
import type { ModelModality } from '../../catalog/ProviderCatalogContracts.js';
import {
  getDefaultProviderIntegrationRegistry,
} from '../../catalog/ProviderIntegrationRegistry.js';
import type {
  ProviderIntegrationManifest,
  ProviderIntegrationModelManifest,
  ProviderIntegrationRouteManifest,
} from '../../catalog/ProviderIntegrationManifest.js';
import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';

/**
 * Operations are the unit of provider selection. They are deliberately more
 * specific than modalities: speech synthesis and transcription both consume
 * the `audio` modality but are different contracts.
 */
export const PROVIDER_OPERATIONS = [
  'text',
  'image',
  'video',
  'speech',
  'transcription',
  'music',
  'embedding',
  'search',
] as const;

export type ProviderOperation = (typeof PROVIDER_OPERATIONS)[number];

const OPERATION_MODALITIES: Readonly<Record<ProviderOperation, readonly ModelModality[]>> = {
  text: ['text'],
  image: ['image'],
  video: ['video'],
  speech: ['audio'],
  transcription: ['audio'],
  music: ['audio'],
  embedding: ['embedding'],
  search: ['text'],
};

export type ProviderSelectionDeclaration =
  | string
  | {
      provider: string;
      model?: string;
    };

export type ParsedProviderSelection = {
  providerId: string;
  modelId: string | null;
};

export type ResolvedOperationSelection = {
  operation: ProviderOperation;
  providerId: string;
  modelId: string;
  declaredBy: 'manifest' | 'dynamic-catalog' | 'passthrough';
};

export type ProviderSelectionErrorCode =
  | 'INVALID_SELECTION'
  | 'SELECTION_REQUIRED'
  | 'PROVIDER_NOT_FOUND'
  | 'OPERATION_UNSUPPORTED'
  | 'MODEL_REQUIRED'
  | 'MODEL_NOT_DECLARED';

export type ProviderSelectionErrorDetails = {
  operation?: ProviderOperation;
  providerId?: string;
  modelId?: string;
  suggestions?: string[];
  supportedOperations?: ProviderOperation[];
};

export class ProviderSelectionError extends Error {
  public readonly code: ProviderSelectionErrorCode;
  public readonly details: ProviderSelectionErrorDetails;

  public constructor(
    code: ProviderSelectionErrorCode,
    message: string,
    details: ProviderSelectionErrorDetails = {},
  ) {
    super(message);
    this.name = 'ProviderSelectionError';
    this.code = code;
    this.details = details;
  }
}

function normalizeId(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function unique(values: readonly string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

export function isProviderOperation(value: unknown): value is ProviderOperation {
  return PROVIDER_OPERATIONS.includes(value as ProviderOperation);
}

/**
 * Parses the short (`provider/model`) and expanded (`{ provider, model }`)
 * declaration forms. Splitting happens on the first slash so model ids that
 * contain slashes (for example `moonshotai/kimi-k3`) stay intact.
 */
export function parseProviderSelection(declaration: unknown): ParsedProviderSelection {
  if (typeof declaration === 'string') {
    const raw = declaration.trim();
    if (!raw) {
      throw new ProviderSelectionError('INVALID_SELECTION', 'Provider selection cannot be empty.');
    }
    const separator = raw.indexOf('/');
    if (separator === -1) {
      return { providerId: normalizeId(raw), modelId: null };
    }
    const providerId = normalizeId(raw.slice(0, separator));
    const modelId = raw.slice(separator + 1).trim();
    if (!providerId || !modelId) {
      throw new ProviderSelectionError(
        'INVALID_SELECTION',
        `Provider selection "${raw}" must use the form "provider/model".`,
        { providerId: providerId || undefined },
      );
    }
    return { providerId, modelId };
  }

  if (declaration && typeof declaration === 'object') {
    const candidate = declaration as { provider?: unknown; model?: unknown };
    const providerId = normalizeId(candidate.provider);
    const modelId = String(candidate.model ?? '').trim();
    if (!providerId) {
      throw new ProviderSelectionError(
        'INVALID_SELECTION',
        'Provider selection object requires a non-empty "provider" field.',
      );
    }
    return { providerId, modelId: modelId || null };
  }

  throw new ProviderSelectionError(
    'INVALID_SELECTION',
    'Provider selection must be a string or an object with "provider" and optional "model".',
  );
}

function suggestionsFor(candidates: readonly string[], target: string): string[] {
  const normalizedTarget = normalizeId(target);
  if (!normalizedTarget) {
    return candidates.slice(0, 5);
  }
  const scored = candidates
    .map((candidate) => {
      const normalizedCandidate = normalizeId(candidate);
      const index = normalizedCandidate.indexOf(normalizedTarget);
      const score = index === 0
        ? 0
        : index > 0
          ? 1
          : normalizedTarget.includes(normalizedCandidate)
            ? 2
            : Number.POSITIVE_INFINITY;
      return { candidate, score };
    })
    .filter((entry) => Number.isFinite(entry.score))
    .sort((left, right) => left.score - right.score || left.candidate.localeCompare(right.candidate));
  return unique(scored.map((entry) => entry.candidate)).slice(0, 5);
}

function modelSupportsOperation(
  model: ProviderIntegrationModelManifest,
  operation: ProviderOperation,
): boolean {
  // A model without declared modalities inherits the route's declaration.
  if (!model.modalities || model.modalities.length === 0) {
    return true;
  }
  const modalities = OPERATION_MODALITIES[operation];
  return modalities.some((modality) => model.modalities?.includes(modality));
}

function declaredModelsForRoute(
  route: ProviderIntegrationRouteManifest,
  operation: ProviderOperation,
): string[] {
  return unique(
    (route.models ?? [])
      .filter((model) => modelSupportsOperation(model, operation))
      .flatMap((model) => [model.modelId, ...(model.aliases ?? [])]),
  );
}

function declaredDefaultForRoute(
  manifest: ProviderIntegrationManifest,
  route: ProviderIntegrationRouteManifest,
  operation: ProviderOperation,
): string | null {
  const primary = route.models
    ?.find((model) => model.primary === true && modelSupportsOperation(model, operation))
    ?.modelId;
  if (primary) {
    return primary;
  }

  const modalities = OPERATION_MODALITIES[operation];
  const family = manifest.families.find((entry) =>
    route.familyIds.includes(entry.familyId) &&
    (entry.modalities.length === 0 || modalities.some((modality) => entry.modalities.includes(modality))),
  );
  return family?.defaultModelName ?? null;
}

function routeSupportsOperation(
  route: ProviderIntegrationRouteManifest,
  operation: ProviderOperation,
): boolean {
  const modalities = OPERATION_MODALITIES[operation];
  return modalities.some((modality) => route.modalities.includes(modality));
}

type ManifestSelection = {
  providerId: string;
  route: ProviderIntegrationRouteManifest;
  models: string[];
  defaultModel: string | null;
};

/**
 * Resolves a provider declaration (id, alias or route id) to the best route
 * for the operation. Returns `null` when the provider is not in the manifest
 * registry at all, so the caller can consult the dynamic catalog.
 */
function resolveManifestRoute(
  providerId: string,
  operation: ProviderOperation,
): ManifestSelection | null {
  const registry = getDefaultProviderIntegrationRegistry();
  const resolution = registry.resolveProvider(providerId);
  if (!resolution) {
    return null;
  }

  const canonicalProviderId = normalizeId(resolution.manifest.providerId);
  const routes = resolution.manifest.routes;
  const supportedOperations = PROVIDER_OPERATIONS.filter((candidate) =>
    routes.some((route) => routeSupportsOperation(route, candidate)),
  );

  const matching = routes
    .filter((route) => routeSupportsOperation(route, operation))
    .sort((left, right) => {
      const leftExact = normalizeId(left.providerId) === canonicalProviderId ? 0 : 1;
      const rightExact = normalizeId(right.providerId) === canonicalProviderId ? 0 : 1;
      return leftExact - rightExact || left.routeId.localeCompare(right.routeId);
    });

  const selected = matching[0];
  if (!selected) {
    throw new ProviderSelectionError(
      'OPERATION_UNSUPPORTED',
      `Provider "${canonicalProviderId}" does not declare the "${operation}" operation.`,
      { providerId: canonicalProviderId, operation, supportedOperations },
    );
  }

  return {
    providerId: canonicalProviderId,
    route: selected,
    models: declaredModelsForRoute(selected, operation),
    defaultModel: declaredDefaultForRoute(resolution.manifest, selected, operation),
  };
}

function providerSuggestions(target: string): string[] {
  const registry = getDefaultProviderIntegrationRegistry();
  const candidates = [
    ...registry.listManifests().map((manifest) => manifest.providerId),
    ...DynamicModelCatalogService.listProviders().map((provider) => provider.id),
  ];
  return suggestionsFor(unique(candidates), target);
}

function resolveDynamicCatalogProvider(
  providerId: string,
  operation: ProviderOperation,
): {
  models: string[];
  defaultModel: string | null;
} {
  const provider = DynamicModelCatalogService.getProvider(providerId);
  if (!provider) {
    throw new ProviderSelectionError(
      'PROVIDER_NOT_FOUND',
      `Unknown provider "${providerId}".`,
      {
        providerId,
        suggestions: providerSuggestions(providerId),
      },
    );
  }

  if (operation !== 'text') {
    throw new ProviderSelectionError(
      'OPERATION_UNSUPPORTED',
      `Provider "${providerId}" is declared as a text provider only; it does not declare the "${operation}" operation.`,
      { providerId, operation, supportedOperations: ['text'] },
    );
  }

  return {
    models: Object.keys(provider.models),
    // A dynamic catalog entry has no declared primary model. The operator must
    // name the model explicitly; guessing the first key would be a silent default.
    defaultModel: null,
  };
}

/**
 * Resolves a declaration into a concrete provider/model pair. Fails closed:
 * every failure is a typed `ProviderSelectionError` with actionable suggestions.
 */
export function resolveOperationSelection(
  operation: ProviderOperation,
  declaration?: unknown,
): ResolvedOperationSelection {
  const effectiveDeclaration = declaration ?? config.llmProvider ?? 'openai';
  const parsed = parseProviderSelection(effectiveDeclaration);
  const manifestSelection = resolveManifestRoute(parsed.providerId, operation);

  if (manifestSelection) {
    if (parsed.modelId) {
      const passthrough = manifestSelection.route.passthroughModels === true;
      if (!passthrough && !manifestSelection.models.includes(parsed.modelId)) {
        throw new ProviderSelectionError(
          'MODEL_NOT_DECLARED',
          `Model "${parsed.modelId}" is not declared for provider "${manifestSelection.providerId}" (${operation}).`,
          {
            operation,
            providerId: manifestSelection.providerId,
            modelId: parsed.modelId,
            suggestions: manifestSelection.models.slice(0, 8),
          },
        );
      }
      return {
        operation,
        providerId: manifestSelection.providerId,
        modelId: parsed.modelId,
        declaredBy: passthrough ? 'passthrough' : 'manifest',
      };
    }

    if (!manifestSelection.defaultModel) {
      throw new ProviderSelectionError(
        'MODEL_REQUIRED',
        `Provider "${manifestSelection.providerId}" has no declared default model for "${operation}". ` +
        'Name a model explicitly, for example "' + manifestSelection.providerId + '/<model>".',
        {
          operation,
          providerId: manifestSelection.providerId,
          suggestions: manifestSelection.models.slice(0, 8),
        },
      );
    }

    return {
      operation,
      providerId: manifestSelection.providerId,
      modelId: manifestSelection.defaultModel,
      declaredBy: 'manifest',
    };
  }

  const dynamic = resolveDynamicCatalogProvider(parsed.providerId, operation);
  if (!parsed.modelId) {
    throw new ProviderSelectionError(
      'MODEL_REQUIRED',
      `Provider "${parsed.providerId}" has no declared default model for "${operation}". ` +
      'Name a model explicitly, for example "' + parsed.providerId + '/<model>".',
      {
        operation,
        providerId: parsed.providerId,
        suggestions: dynamic.models.slice(0, 8),
      },
    );
  }

  return {
    operation,
    providerId: parsed.providerId,
    modelId: parsed.modelId,
    declaredBy: 'dynamic-catalog',
  };
}
