/**
 * ProviderResolutionLadderService
 *
 * Deterministic provider and model resolution ladder strictly enforcing:
 * per-operation CLI flag > process environment (text only) > zavorth.yml
 * selection > agent profile (text only).
 *
 * Every rung is explicit. The ladder never invents a provider, never invents a
 * model and never falls through to a different vendor. Missing selections,
 * unsupported operations and undeclared models fail with a typed error.
 */
import {
  readZavorthProviderRuntimeSettings,
  readZavorthYamlRuntimeConfig,
} from '../../../../contracts/runtime/ProviderRuntimeConfigPort.js';
import { logger } from '../../../../logger.js';
import {
  ProviderSelectionError,
  isProviderOperation,
  resolveOperationSelection,
  type ProviderOperation,
} from './ProviderOperationSelection.js';

export type ResolutionSource = 'cli' | 'env' | 'config' | 'profile';

export interface ProviderResolutionOptions {
  /** Operation being resolved. Defaults to `text` (chat). */
  operation?: ProviderOperation;
  cliProvider?: string | null;
  cliModel?: string | null;
  /** Per-operation overrides parsed from `--provider-<op>`. */
  cliProviderByOperation?: Partial<Record<ProviderOperation, string>>;
  /** Per-operation overrides parsed from `--model-<op>`. */
  cliModelByOperation?: Partial<Record<ProviderOperation, string>>;
  agentProfileProvider?: string | null;
  agentProfileModel?: string | null;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  skipCredentialCheck?: boolean;
}

export interface ResolvedProviderTarget {
  providerId: string;
  modelId: string;
  source: ResolutionSource;
  operation: ProviderOperation;
  /** True when a session-scoped CLI override produced this target. */
  override: boolean;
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
      operation?: ProviderOperation;
    },
  ) {
    super(message);
    this.name = 'ProviderResolutionError';
  }
}

type SelectionCandidate = {
  providerId: string;
  modelId: string | null;
  source: ResolutionSource;
  operation: ProviderOperation;
  override: boolean;
};

export class ProviderResolutionLadderService {
  /**
   * Resolves the active provider deterministically according to precedence:
   * 1. CLI flag for the operation
   * 2. Process environment (text only)
   * 3. zavorth.yml `agent.providers.<operation>`
   * 4. Legacy `agent.provider` / `providers.default` (text only)
   * 5. Agent profile (text only)
   *
   * Throws `ProviderSelectionError` for selection/model failures and
   * `ProviderResolutionError` for credential or missing-rung failures.
   */
  public resolveProvider(options: ProviderResolutionOptions = {}): ResolvedProviderTarget {
    const env = options.env || process.env;
    const cwd = options.cwd || process.cwd();
    const operation = options.operation ?? 'text';

    if (!isProviderOperation(operation)) {
      throw new ProviderSelectionError(
        'INVALID_SELECTION',
        `Unknown provider operation "${String(operation)}".`,
      );
    }

    const cliModelOverride = this.readCliModelOverride(operation, options);
    const cliCandidate = this.readCliCandidate(operation, options);
    if (cliCandidate) {
      return this.validateAndBuildTarget(cliCandidate, env, options.skipCredentialCheck === true);
    }

    if (operation === 'text') {
      const envProvider = (env.LLM_PROVIDER || env.ZAVORTH_DEFAULT_PROVIDER || '').trim();
      if (envProvider.length > 0) {
        const envModel = (env.LLM_MODEL || env.ZAVORTH_DEFAULT_MODEL || '').trim();
        return this.validateAndBuildTarget(
          {
            providerId: envProvider.toLowerCase(),
            modelId: cliModelOverride ?? (envModel || null),
            source: 'env',
            operation,
            override: Boolean(cliModelOverride),
          },
          env,
          options.skipCredentialCheck === true,
        );
      }
    }

    const yamlConfig = readZavorthYamlRuntimeConfig(cwd);
    const yamlSelection = yamlConfig.agent?.providers?.[operation];
    if (yamlSelection !== undefined && yamlSelection !== null) {
      return this.validateAndBuildTarget(
        {
          providerId: this.readSelectedProviderId(yamlSelection),
          modelId: cliModelOverride ?? this.readSelectedModelId(yamlSelection),
          source: 'config',
          operation,
          override: Boolean(cliModelOverride),
        },
        env,
        options.skipCredentialCheck === true,
      );
    }

    if (operation === 'text') {
      const legacyProvider = (
        yamlConfig.agent?.provider ||
        yamlConfig.providers?.default ||
        ''
      ).trim();

      if (legacyProvider.length > 0 && legacyProvider.toLowerCase() !== 'auto') {
        return this.validateAndBuildTarget(
          {
            providerId: legacyProvider.toLowerCase(),
            modelId: cliModelOverride ?? (yamlConfig.agent?.model?.trim() || null),
            source: 'config',
            operation,
            override: Boolean(cliModelOverride),
          },
          env,
          options.skipCredentialCheck === true,
        );
      }

      if (options.agentProfileProvider && options.agentProfileProvider.trim().length > 0) {
        return this.validateAndBuildTarget(
          {
            providerId: options.agentProfileProvider.trim().toLowerCase(),
            modelId: cliModelOverride ?? (options.agentProfileModel?.trim() || null),
            source: 'profile',
            operation,
            override: Boolean(cliModelOverride),
          },
          env,
          options.skipCredentialCheck === true,
        );
      }
    }

    throw new ProviderResolutionError(
      `No provider selected for operation '${operation}'. ` +
      `Configure agent.providers.${operation} in zavorth.yml or pass --provider-${operation} <id>.`,
      { operation },
    );
  }

  private readCliCandidate(
    operation: ProviderOperation,
    options: ProviderResolutionOptions,
  ): SelectionCandidate | null {
    const byOperation = options.cliProviderByOperation?.[operation];
    const legacyForText = operation === 'text' ? options.cliProvider : null;

    if (byOperation && legacyForText && byOperation.trim().toLowerCase() !== legacyForText.trim().toLowerCase()) {
      throw new ProviderSelectionError(
        'INVALID_SELECTION',
        `Conflicting provider overrides for '${operation}': "${legacyForText}" and "${byOperation}".`,
        { operation, providerId: byOperation },
      );
    }

    const providerId = (byOperation || legacyForText || '').trim().toLowerCase();
    if (!providerId) {
      return null;
    }

    return {
      providerId,
      modelId: this.readCliModelOverride(operation, options),
      source: 'cli',
      operation,
      override: true,
    };
  }

  /**
   * Session-scoped model override. It applies even when only the model flag is
   * provided, in which case the provider still comes from env/config/profile.
   */
  private readCliModelOverride(
    operation: ProviderOperation,
    options: ProviderResolutionOptions,
  ): string | null {
    const modelByOperation = options.cliModelByOperation?.[operation];
    const legacyModel = operation === 'text' ? options.cliModel : null;
    if (modelByOperation && legacyModel && modelByOperation.trim() !== legacyModel.trim()) {
      throw new ProviderSelectionError(
        'INVALID_SELECTION',
        `Conflicting model overrides for '${operation}': "${legacyModel}" and "${modelByOperation}".`,
        { operation },
      );
    }
    return (modelByOperation || legacyModel || '').trim() || null;
  }

  private readSelectedProviderId(selection: unknown): string {
    if (typeof selection === 'string') {
      const separator = selection.indexOf('/');
      return (separator === -1 ? selection : selection.slice(0, separator)).trim().toLowerCase();
    }
    if (selection && typeof selection === 'object' && 'provider' in selection) {
      return String((selection as { provider?: unknown }).provider ?? '').trim().toLowerCase();
    }
    throw new ProviderSelectionError(
      'INVALID_SELECTION',
      'Provider selection must be a string or an object with a "provider" field.',
    );
  }

  private readSelectedModelId(selection: unknown): string | null {
    if (typeof selection === 'string') {
      const separator = selection.indexOf('/');
      if (separator === -1) {
        return null;
      }
      return selection.slice(separator + 1).trim() || null;
    }
    if (selection && typeof selection === 'object' && 'model' in selection) {
      return String((selection as { model?: unknown }).model ?? '').trim() || null;
    }
    return null;
  }

  /**
   * Validates the selection against the catalog, resolves the model and
   * checks credentials. The selection is validated before credentials so the
   * operator sees the most actionable error first.
   */
  private validateAndBuildTarget(
    candidate: SelectionCandidate,
    env: NodeJS.ProcessEnv,
    skipCredentialCheck: boolean,
  ): ResolvedProviderTarget {
    const resolvedSelection = resolveOperationSelection(
      candidate.operation,
      candidate.modelId
        ? { provider: candidate.providerId, model: candidate.modelId }
        : { provider: candidate.providerId },
    );

    const providerId = resolvedSelection.providerId;

    if (candidate.override) {
      logger.info('[ProviderResolutionLadderService] Session provider override applied.', {
        operation: resolvedSelection.operation,
        providerId,
        modelId: resolvedSelection.modelId,
        source: candidate.source,
      });
    }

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
          `Provider '${providerId}' was selected via ${candidate.source}, but no credentials (API key or key pool) were found.`,
          {
            candidateProvider: providerId,
            source: candidate.source,
            operation: resolvedSelection.operation,
          },
        );
      }
    }

    logger.debug(
      `[ProviderResolutionLadderService] Resolved provider '${providerId}' from source '${candidate.source}'` +
      ` for operation '${resolvedSelection.operation}' with model '${resolvedSelection.modelId}'`,
    );

    return {
      providerId: resolvedSelection.providerId,
      modelId: resolvedSelection.modelId,
      source: candidate.source,
      operation: resolvedSelection.operation,
      override: candidate.override,
      apiKey: settings.apiKey,
      keyPool: settings.keyPool,
      baseUrl: settings.baseUrl,
    };
  }
}
