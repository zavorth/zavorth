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
} from '../../domain/ports/ProviderRuntimeConfigPort.js';
import {
  ProviderSelectionError,
  resolveOperationSelection,
  type ProviderOperation,
  type ProviderSelectionDeclaration,
} from './ProviderOperationSelection.js';
import { providerCatalogRegistry } from '../../catalog/ProviderCatalogRegistry.js';
import { logger } from '../../../../logger.js';

export type ResolutionSource = 'cli' | 'env' | 'config' | 'profile';

export interface ProviderResolutionOptions {
  cliProvider?: string | null;
  cliModel?: string | null;
  cliProviderByOperation?: Partial<Record<ProviderOperation, string | null>>;
  cliModelByOperation?: Partial<Record<ProviderOperation, string | null>>;
  operation?: ProviderOperation;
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
  operation?: ProviderOperation;
  override?: boolean;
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
    const operation: ProviderOperation = options.operation || 'text';

    const globalCliProvider = (options.cliProvider || '').trim();
    const globalCliModel = (options.cliModel || '').trim();
    const operationCliProvider = (options.cliProviderByOperation?.[operation] || '').trim();
    const operationCliModel = (options.cliModelByOperation?.[operation] || '').trim();

    // A global provider flag and a per-operation flag for the same operation
    // are two authoritative answers; conflicting values must fail closed
    // instead of silently picking one.
    if (
      globalCliProvider
      && operationCliProvider
      && globalCliProvider.toLowerCase() !== operationCliProvider.toLowerCase()
    ) {
      throw new ProviderSelectionError(
        'INVALID_SELECTION',
        `Conflicting provider overrides for operation "${operation}": ` +
        `"${globalCliProvider}" and "${operationCliProvider}".`,
        { operation, providerId: operationCliProvider.toLowerCase() },
      );
    }

    // 1. Per-operation CLI override (most specific rung).
    if (operationCliProvider) {
      const selected = resolveOperationSelection(
        operation,
        operationCliModel
          ? `${operationCliProvider}/${operationCliModel}`
          : operationCliProvider,
      );
      return this.validateAndBuildTarget(
        selected.providerId,
        'cli',
        selected.modelId,
        env,
        options.skipCredentialCheck,
        operation,
        true,
      );
    }

    // 2. Global CLI flag
    if (globalCliProvider.length > 0) {
      return this.validateAndBuildTarget(
        globalCliProvider.toLowerCase(),
        'cli',
        globalCliModel || null,
        env,
        options.skipCredentialCheck,
        operation,
        false,
      );
    }

    // 3. Process Environment
    const envProvider = (env.LLM_PROVIDER || env.ZAVORTH_DEFAULT_PROVIDER || '').trim();
    if (envProvider.length > 0) {
      const providerId = envProvider.toLowerCase();
      const envModel = (env.LLM_MODEL || env.ZAVORTH_DEFAULT_MODEL || '').trim() || undefined;
      return this.validateAndBuildTarget(
        providerId,
        'env',
        globalCliModel || envModel,
        env,
        options.skipCredentialCheck,
        operation,
        false,
      );
    }

    // 4. Config Store (zavorth.yml), operation-scoped selection first.
    const yamlConfig = readZavorthYamlRuntimeConfig(cwd);
    const operationDeclaration = yamlConfig.agent?.providers?.[operation];
    if (
      operationDeclaration !== undefined
      && operationDeclaration !== null
      && operationDeclaration !== ''
    ) {
      const declaration: ProviderSelectionDeclaration = globalCliModel
        ? this.applyModelOverride(operationDeclaration, globalCliModel)
        : operationDeclaration;
      const selected = resolveOperationSelection(operation, declaration);
      return this.validateAndBuildTarget(
        selected.providerId,
        'config',
        selected.modelId,
        env,
        options.skipCredentialCheck,
        operation,
        Boolean(globalCliModel),
      );
    }

    // 5. Legacy config store selection (agent.provider / providers.default).
    // `providers.default: auto` is a sentinel, not a provider id.
    const yamlProvider = (
      yamlConfig.agent?.provider ||
      yamlConfig.providers?.default ||
      ''
    ).trim();
    if (yamlProvider.length > 0 && yamlProvider.toLowerCase() !== 'auto') {
      const providerId = yamlProvider.toLowerCase();
      const yamlModel = yamlConfig.agent?.model?.trim() || undefined;
      return this.validateAndBuildTarget(
        providerId,
        'config',
        globalCliModel || yamlModel,
        env,
        options.skipCredentialCheck,
        operation,
        false,
      );
    }

    // 6. Agent Profile
    if (options.agentProfileProvider && options.agentProfileProvider.trim().length > 0) {
      const providerId = options.agentProfileProvider.trim().toLowerCase();
      return this.validateAndBuildTarget(
        providerId,
        'profile',
        globalCliModel || options.agentProfileModel,
        env,
        options.skipCredentialCheck,
        operation,
        false,
      );
    }

    throw new ProviderResolutionError(
      'No provider could be resolved from CLI flag, environment, config store, or agent profile. ' +
      'Please configure an active provider in zavorth.yml (agent.provider) or provide environment credentials.',
    );
  }

  /**
   * Applies a model-only CLI override to a yaml declaration while keeping the
   * declared provider. Both yaml declaration forms are supported.
   */
  private applyModelOverride(
    declaration: ProviderSelectionDeclaration,
    model: string,
  ): ProviderSelectionDeclaration {
    if (typeof declaration === 'string') {
      const separator = declaration.indexOf('/');
      const provider = (separator === -1 ? declaration : declaration.slice(0, separator)).trim();
      return `${provider}/${model}`;
    }
    return { provider: String(declaration.provider || '').trim(), model };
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
    operation?: ProviderOperation,
    override = false,
  ): ResolvedProviderTarget {
    // Skipping credential validation must not turn an unknown provider into a
    // valid target: callers that pin a complete pair still need the catalog to
    // recognize the provider identity before dispatch.
    if (skipCredentialCheck && !providerCatalogRegistry.has(providerId)) {
      throw new ProviderResolutionError(
        `Provider '${providerId}' is not registered in the provider catalog.`,
        { candidateProvider: providerId, source },
      );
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
      ...(operation ? { operation } : {}),
      override,
      apiKey: settings.apiKey,
      keyPool: settings.keyPool,
      baseUrl: settings.baseUrl,
    };
  }
}
