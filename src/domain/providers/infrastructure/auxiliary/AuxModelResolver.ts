import { logger } from '../../../../logger.js';
import { selectModel, type SelectionRequest, type SelectionResult } from '../selection/index.js';

export type AuxTask = 'vision' | 'title' | 'compression' | 'embedding';

export type AuxModelSource = 'env' | 'engine';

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
  readonly selectModel?: (req: SelectionRequest) => SelectionResult;
}

function envKeys(task: AuxTask): { provider: string; model: string } {
  const upper = task.toUpperCase();
  return {
    provider: `ZAVORTH_${upper}_PROVIDER`,
    model: `ZAVORTH_${upper}_MODEL`,
  };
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
  source: AuxModelSource,
): AuxModelResolution {
  if (envModel) {
    return { ok: true, target: { providerId, modelId: envModel }, source };
  }
  const env = deps.env ?? process.env;
  const select = deps.selectModel ?? selectModel;
  const result = select({
    task,
    providerId,
    strategy: 'cheapest',
    require: task === 'vision' ? { attachment: true } : undefined,
    env,
  });
  const winner = result.winner;
  if (winner) {
    return {
      ok: true,
      target: { providerId: winner.providerId, modelId: winner.modelId },
      source: 'engine',
    };
  }
  if (result.error?.code === 'CATALOG_UNAVAILABLE') {
    logger.debug('[Aux] Model catalog unavailable for engine selection.', {
      providerId,
      task,
      error: result.error.message,
    });
  }
  return { ok: false, reason: 'provider-without-model', providerId };
}

export function resolveAuxModel(
  task: AuxTask,
  deps: AuxModelResolverDeps = {},
): AuxModelResolution {
  const env = deps.env ?? process.env;
  const keys = envKeys(task);
  const envProvider = trimEnv(env, keys.provider, true);
  const envModel = trimEnv(env, keys.model, false);

  if (envProvider) {
    const resolution = resolveForProvider(envProvider, envModel, task, deps, 'env');
    if (resolution.ok === true || resolution.reason !== 'provider-without-model') {
      return resolution;
    }
    return { ok: false, reason: 'env-provider-without-model', providerId: envProvider };
  }

  const found = deps.findProvider ? deps.findProvider() : null;
  if (!found) {
    return { ok: false, reason: 'no-provider' };
  }
  return resolveForProvider(
    found.id.trim().toLowerCase(),
    envModel,
    task,
    deps,
    envModel ? 'env' : 'engine',
  );
}
