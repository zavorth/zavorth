import { logger } from '../../logger.js';
import { VISION_MODELS } from '../../config/sections/modelsConfig.js';
import { DynamicModelCatalogService } from '../../services/providers/catalog/DynamicModelCatalogService.js';

/**
 * Auxiliary side-tasks that need a small/cheap model target. `vision` is
 * consumed today (ImageDescriberService); title/compression/embedding are
 * typed for future consumers — no AuxiliaryClient exists by design.
 */
export type AuxTask = 'vision' | 'title' | 'compression' | 'embedding';

export type AuxModelSource = 'env' | 'typed-fallback' | 'cheapest-catalog' | 'unavailable';

export type AuxModelTarget = {
  readonly providerId: string;
  readonly modelId: string;
};

export type AuxModelFailureReason =
  | 'env-provider-without-model'
  | 'no-provider'
  | 'provider-without-model';

export type AuxModelResolution =
  | { readonly ok: true; readonly target: AuxModelTarget; readonly source: AuxModelSource }
  | { readonly ok: false; readonly reason: AuxModelFailureReason; readonly providerId?: string };

export type FailedAuxModelResolution = Extract<AuxModelResolution, { ok: false }>;

export interface AuxModelResolverDeps {
  readonly env?: Record<string, string | undefined>;
  readonly findProvider?: () => { id: string } | null;
  readonly cheapestModelFor?: (providerId: string, task: AuxTask) => string | null;
  readonly typedFallbackFor?: (providerId: string, task: AuxTask) => string | null;
}

function envKeys(task: AuxTask): { provider: string; model: string } {
  const upper = task.toUpperCase();
  return {
    provider: `ZAVORTH_${upper}_PROVIDER`,
    model: `ZAVORTH_${upper}_MODEL`,
  };
}

function defaultCheapestModelFor(providerId: string, task: AuxTask): string | null {
  try {
    return DynamicModelCatalogService.resolveAuxModelId(providerId, {
      requireVision: task === 'vision',
    });
  } catch (error) {
    logger.debug('[Aux] Model catalog unavailable for cheapest-model fallback.', {
      providerId,
      task,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

function defaultTypedFallbackFor(providerId: string, task: AuxTask): string | null {
  if (task !== 'vision') {
    return null;
  }
  return VISION_MODELS[providerId] ?? null;
}

function trimEnv(
  env: Record<string, string | undefined>,
  key: string,
  lower: boolean,
): string | undefined {
  const raw = env[key]?.trim();
  if (!raw) {
    return undefined;
  }
  return lower ? raw.toLowerCase() : raw;
}

function resolveForProvider(
  providerId: string,
  envModel: string | undefined,
  task: AuxTask,
  deps: AuxModelResolverDeps,
): AuxModelResolution {
  if (envModel) {
    return { ok: true, target: { providerId, modelId: envModel }, source: 'env' };
  }
  const typed = deps.typedFallbackFor ?? defaultTypedFallbackFor;
  const typedId = typed(providerId, task);
  if (typedId) {
    return { ok: true, target: { providerId, modelId: typedId }, source: 'typed-fallback' };
  }
  const cheapest = deps.cheapestModelFor ?? defaultCheapestModelFor;
  const cheapId = cheapest(providerId, task);
  if (cheapId) {
    return { ok: true, target: { providerId, modelId: cheapId }, source: 'cheapest-catalog' };
  }
  return { ok: false, reason: 'provider-without-model', providerId };
}

/**
 * Resolves an auxiliary model target: explicit env (ZAVORTH_<TASK>_PROVIDER /
 * _MODEL) wins, then a typed fallback (VISION_MODELS for vision), then the
 * cheapest catalog model for the provider (vision requires catalog `attachment`
 * evidence). Provider discovery without env is vision-only (findProvider).
 */
export function resolveAuxModel(
  task: AuxTask,
  deps: AuxModelResolverDeps = {},
): AuxModelResolution {
  const env = deps.env ?? process.env;
  const keys = envKeys(task);
  const envProvider = trimEnv(env, keys.provider, true);
  const envModel = trimEnv(env, keys.model, false);

  if (envProvider) {
    const resolution = resolveForProvider(envProvider, envModel, task, deps);
    if (resolution.ok || resolution.reason !== 'provider-without-model') {
      return resolution;
    }
    return { ok: false, reason: 'env-provider-without-model', providerId: envProvider };
  }

  const found = deps.findProvider ? deps.findProvider() : null;
  if (!found) {
    return { ok: false, reason: 'no-provider' };
  }
  return resolveForProvider(found.id.trim().toLowerCase(), envModel, task, deps);
}
