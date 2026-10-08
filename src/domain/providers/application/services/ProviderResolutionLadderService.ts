/**
 * ProviderResolutionLadderService
 *
 * Deterministic provider and model resolution ladder strictly enforcing:
 * CLI flag > Process Environment > Config Store (zavorth.yml) > Agent Profile
 *
 * Eliminates silent fallbacks to arbitrary default vendors.
 */
import {
  readZavorthProviderRuntimeSettings,
  readZavorthYamlRuntimeConfig,
} from '../../../../contracts/runtime/ProviderRuntimeConfigPort.js';
import { logger } from '../../../../logger.js';

export type ResolutionSource = 'cli' | 'env' | 'config' | 'profile';

export interface ProviderResolutionOptions {
  cliProvider?: string | null;
  cliModel?: string | null;
  agentProfileProvider?: string | null;
  agentProfileModel?: string | null;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  skipCredentialCheck?: boolean;
}

export interface ResolvedProviderTarget {
  providerId: string;
  modelId?: string;
  source: ResolutionSource;
  apiKey?: string;
  keyPool?: string[];
  baseUrl?: string;
}

export class ProviderResolutionError extends Error {
  public readonly code = 'PROVIDER_RESOLUTION_FAILED';

  constructor(
    message: string,
    public readonly details?: {
      candidateProvider?: string;
      source?: ResolutionSource;
    },
  ) {
    super(message);
    this.name = 'ProviderResolutionError';
  }
}

export class ProviderResolutionLadderService {
  /**
   * Resolves the active provider deterministically according to precedence:
   * 1. CLI flag
   * 2. Process Environment
   * 3. Config Store (zavorth.yml)
   * 4. Agent Profile
   *
   * Throws actionable ProviderResolutionError if resolution fails or credentials are missing.
   */
  public resolveProvider(options: ProviderResolutionOptions = {}): ResolvedProviderTarget {
    const env = options.env || process.env;
    const cwd = options.cwd || process.cwd();

    // 1. CLI flag
    if (options.cliProvider && options.cliProvider.trim().length > 0) {
      const providerId = options.cliProvider.trim().toLowerCase();
      return this.validateAndBuildTarget(providerId, 'cli', options.cliModel, env, options.skipCredentialCheck);
    }

    // 2. Process Environment
    const envProvider = (env.LLM_PROVIDER || env.ZAVORTH_DEFAULT_PROVIDER || '').trim();
    if (envProvider.length > 0) {
      const providerId = envProvider.toLowerCase();
      const envModel = (env.LLM_MODEL || env.ZAVORTH_DEFAULT_MODEL || '').trim() || undefined;
      return this.validateAndBuildTarget(providerId, 'env', options.cliModel || envModel, env, options.skipCredentialCheck);
    }

    // 3. Config Store (zavorth.yml)
    const yamlConfig = readZavorthYamlRuntimeConfig(cwd);
    const yamlProvider = (
      yamlConfig.agent?.provider ||
      yamlConfig.providers?.default ||
      ''
    ).trim();

    if (yamlProvider.length > 0) {
      const providerId = yamlProvider.toLowerCase();
      const yamlModel = yamlConfig.agent?.model?.trim() || undefined;
      return this.validateAndBuildTarget(
        providerId,
        'config',
        options.cliModel || yamlModel,
        env,
        options.skipCredentialCheck,
      );
    }

    // 4. Agent Profile
    if (options.agentProfileProvider && options.agentProfileProvider.trim().length > 0) {
      const providerId = options.agentProfileProvider.trim().toLowerCase();
      return this.validateAndBuildTarget(
        providerId,
        'profile',
        options.cliModel || options.agentProfileModel,
        env,
        options.skipCredentialCheck,
      );
    }

    throw new ProviderResolutionError(
      'No provider could be resolved from CLI flag, environment, config store, or agent profile. ' +
      'Please configure an active provider in zavorth.yml (agent.provider) or provide environment credentials.',
    );
  }

  /**
   * Validates credentials and constructs the resolved target.
   */
  private validateAndBuildTarget(
    providerId: string,
    source: ResolutionSource,
    modelId?: string | null,
    env: NodeJS.ProcessEnv = process.env,
    skipCredentialCheck = false,
  ): ResolvedProviderTarget {
    const settings = readZavorthProviderRuntimeSettings(providerId, env);

    if (!skipCredentialCheck) {
      const isLocalOrDirect =
        providerId === 'ollama' ||
        providerId === 'stdio' ||
        providerId === 'local' ||
        providerId === 'mock' ||
        Boolean(settings.baseUrl && (settings.baseUrl.includes('localhost') || settings.baseUrl.includes('127.0.0.1')));

      const hasApiKey = Boolean(settings.apiKey && settings.apiKey.trim().length > 0);
      const hasKeyPool = Boolean(settings.keyPool && settings.keyPool.length > 0);

      if (!isLocalOrDirect && !hasApiKey && !hasKeyPool) {
        throw new ProviderResolutionError(
          `Provider '${providerId}' was selected via ${source}, but no credentials (API key or key pool) were found.`,
          { candidateProvider: providerId, source },
        );
      }
    }

    logger.debug(
      `[ProviderResolutionLadderService] Resolved provider '${providerId}' from source '${source}'` +
      (modelId ? ` with model '${modelId}'` : ''),
    );

    return {
      providerId,
      modelId: modelId ? modelId.trim() : undefined,
      source,
      apiKey: settings.apiKey,
      keyPool: settings.keyPool,
      baseUrl: settings.baseUrl,
    };
  }
}
