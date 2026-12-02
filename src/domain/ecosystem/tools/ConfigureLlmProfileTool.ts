import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { EnvFileService } from '../../workspace/application/EnvFileService.js';
import { config, findModelForProvider } from '../../../shared/config/index.js';
import { ProviderFactory } from '../../../domain/providers/infrastructure/adapters/ProviderFactory.js';
import { ProviderOnboardingService } from '../../../domain/providers/catalog/ProviderOnboardingService.js';
import type { ProviderCompatibilityKind } from '../../../domain/providers/catalog/ProviderCompatibilityClassifier.js';
import { TaskRouteService } from '../../../../src/domain/providers/infrastructure/llm/TaskRouteService.js';
import {
  FABRIC_ROUTING_ENV_KEY,
  describeFabricRouting,
  fabricRoutingEnvValue,
} from '../../providers/infrastructure/fabric/FabricRoutingActivation.js';
import type { TaskRouteEffort, TaskRouteRole } from '../../../contracts/runtime/TaskRouteContract.js';
import path from 'path';
import { logger } from '../../../logger.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';
import { PROVIDER_IDS } from '../../providers/catalog/ProviderIdentifiers.js';

function envPrefix(providerId: string): string {
  return providerId.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

type ConfigureLlmProfileToolRuntime = {
  envFilePath?: string;
  envFileService?: EnvFileService;
  clearProviderCache?: () => void;
  onboardingService?: ProviderOnboardingService;
  taskRouteService?: TaskRouteService;
  routeScopeId?: string;
};

/** Mutable access to config properties that the set handler mutates at runtime. */
interface MutableConfigProxy {
  llmProvider: string;
  geminiDefaultModel: string;
  openCodeModel: string;
  openaiModel: string;
  deepseekModel: string;
  openRouterModel: string;
  qwenModel: string;
  minimaxModel: string;
  AIGatewayModel: string;
  [key: string]: string | undefined;
}

export class ConfigureLlmProfileTool extends BaseTool {
  public readonly name = 'configure_llm_profile';
  public readonly description =
    'Lists, changes, or onboards Zavorth default conversational provider/model persistently in .env.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: [
          'list', 'set', 'onboard', 'import', 'remove',
          'set_route', 'list_routes', 'remove_route',
          'routing_status', 'routing_enable', 'routing_disable',
        ],
        description:
          'Action to perform. list shows options; set configures a known provider/model; onboard registers a custom compatible provider; import registers providers from a JSON/YAML/ENV file; remove unregisters an onboarded provider and cleans its env entries; set_route/list_routes/remove_route manage per-task model routes; routing_status/routing_enable/routing_disable manage the opt-in intelligent routing (disabled by default).',
      },
      providerName: {
        type: 'string',
        description: 'Provider name. Examples: opencode, gemini, openai, qwen, minimax, openrouter, aigateway.',
      },
      modelName: {
        type: 'string',
        description: 'Specific model name. Required for action=set and useful for action=onboard or set_route.',
      },
      taskKey: {
        type: 'string',
        description: 'Task route key for set_route/remove_route. Examples: code, code/debugging, research/web_research, *.',
      },
      effort: {
        type: 'string',
        enum: ['none', 'low', 'medium', 'high', 'xhigh'],
        description: 'Reasoning effort for action=set_route.',
      },
      routeRole: {
        type: 'string',
        enum: ['default', 'strong', 'background'],
        description: 'Optional LLM role binding for action=set_route.',
      },
      routeScopeId: {
        type: 'string',
        description: 'Optional scope id for task routes. Defaults to the configured or global scope.',
      },
      allowUnavailable: {
        type: 'boolean',
        description: 'When true, allows saving a provider before credentials are ready. Use only when the user confirms.',
      },
      baseUrl: {
        type: 'string',
        description: 'Base URL for action=onboard (http(s) endpoint of the custom compatible provider).',
      },
      apiKeyEnv: {
        type: 'string',
        description: 'Existing environment variable name that holds the API key for action=onboard (e.g. ACME_API_KEY).',
      },
      compatibility: {
        type: 'string',
        enum: ['openai_compatible', 'anthropic_compatible', 'local_self_hosted', 'gateway'],
        description: 'Compatibility kind for action=onboard. Defaults to openai_compatible.',
      },
      label: {
        type: 'string',
        description: 'Human-readable provider label for action=onboard.',
      },
      discoverModels: {
        type: 'boolean',
        description: 'When true, action=onboard probes the base URL to discover the model list before registering.',
      },
      source: {
        type: 'string',
        description: 'For action=import: a file path or inline JSON/YAML/ENV config describing providers to register.',
      },
      filePath: {
        type: 'string',
        description: 'For action=import: the project root directory when source is a relative path.',
      },
    },
    required: ['action'],
  };

  constructor(private readonly runtime: ConfigureLlmProfileToolRuntime = {}) {
    super();
  }

  public override getDefinition(): ToolDefinition {
    return {
      name: this.name,
      description: `${this.description}
Use "list" to discover available providers and models when the user does not specify one.
Use "set" to save the change.`,
      parameters: this.parameters,
    };
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').toLowerCase();

    if (action === 'list') {
      return JSON.stringify(this.handleList(), null, 2);
    }

    if (action === 'set') {
      const providerName = String(args.providerName || '').toLowerCase().trim();
      const modelName = String(args.modelName || '').trim();
      const allowUnavailable = args.allowUnavailable === true;

      if (!providerName || !modelName) {
        throw new Error('For action "set", "providerName" and "modelName" are required.');
      }

      return JSON.stringify(this.handleSet(providerName, modelName, allowUnavailable), null, 2);
    }

    if (action === 'onboard') {
      return JSON.stringify(await this.handleOnboard(args), null, 2);
    }

    if (action === 'import') {
      return JSON.stringify(await this.handleImport(args), null, 2);
    }

    if (action === 'remove') {
      return JSON.stringify(this.handleRemove(args), null, 2);
    }

    if (action === 'set_route') {
      return JSON.stringify(this.handleSetRoute(args), null, 2);
    }

    if (action === 'list_routes') {
      return JSON.stringify(this.handleListRoutes(args), null, 2);
    }

    if (action === 'remove_route') {
      return JSON.stringify(this.handleRemoveRoute(args), null, 2);
    }

    if (action === 'routing_status') {
      return JSON.stringify(this.handleRoutingStatus(), null, 2);
    }

    if (action === 'routing_enable') {
      return JSON.stringify(this.handleRoutingToggle(true), null, 2);
    }

    if (action === 'routing_disable') {
      return JSON.stringify(this.handleRoutingToggle(false), null, 2);
    }

    throw new Error(
      'Action is invalid. Use "list", "set", "onboard", "import", "remove", "set_route", "list_routes", "remove_route", "routing_status", "routing_enable" or "routing_disable".',
    );
  }

  private routeService(): TaskRouteService {
    return this.runtime.taskRouteService || new TaskRouteService();
  }

  private resolveRouteScope(args: Record<string, unknown>): string {
    const explicit = String(args.routeScopeId || '').trim();
    if (explicit) return explicit;
    if (this.runtime.routeScopeId) return this.runtime.routeScopeId;
    return String(config.llmProvider || 'global').trim().toLowerCase() || 'global';
  }

  private handleSetRoute(args: Record<string, unknown>): Record<string, unknown> {
    const taskKey = String(args.taskKey || '').trim();
    const providerName = String(args.providerName || '').toLowerCase().trim();
    const modelName = String(args.modelName || '').trim();
    if (!taskKey || !providerName) {
      throw new Error('For action "set_route", "taskKey" and "providerName" are required.');
    }
    if (args.effort !== undefined && args.effort !== null && args.effort !== '') {
      const effort = String(args.effort).toLowerCase();
      const allowed = ['none', 'low', 'medium', 'high', 'xhigh'];
      if (!allowed.includes(effort)) {
        throw new Error(`Invalid effort "${String(args.effort)}". Allowed: ${allowed.join(', ')}.`);
      }
    }
    if (args.routeRole !== undefined && args.routeRole !== null && args.routeRole !== '') {
      const routeRole = String(args.routeRole).toLowerCase();
      const allowed = ['default', 'strong', 'background'];
      if (!allowed.includes(routeRole)) {
        throw new Error(`Invalid routeRole "${String(args.routeRole)}". Allowed: ${allowed.join(', ')}.`);
      }
    }
    const scopeId = this.resolveRouteScope(args);
    const binding = this.routeService().setRoute(
      scopeId,
      taskKey,
      {
        provider: providerName,
        model: modelName,
        effort: (args.effort as TaskRouteEffort | undefined) ?? null,
        role: (args.routeRole as TaskRouteRole | undefined) ?? null,
      },
      'ui',
    );
    return {
      status: 'success',
      scopeId,
      key: taskKey,
      routes: binding.routes,
      message: `Task route "${taskKey}" saved for scope "${scopeId}".`,
    };
  }

  private handleListRoutes(args: Record<string, unknown>): Record<string, unknown> {
    const scopeId = this.resolveRouteScope(args);
    const routes = this.routeService().listRoutes(scopeId);
    return {
      status: 'success',
      scopeId,
      routes,
      count: routes.length,
      message: routes.length
        ? `Found ${routes.length} task route(s) for scope "${scopeId}".`
        : `No task routes configured for scope "${scopeId}".`,
    };
  }

  private handleRemoveRoute(args: Record<string, unknown>): Record<string, unknown> {
    const taskKey = String(args.taskKey || '').trim();
    if (!taskKey) {
      throw new Error('For action "remove_route", "taskKey" is required.');
    }
    const scopeId = this.resolveRouteScope(args);
    const table = this.routeService().removeRoute(scopeId, taskKey, 'ui');
    const removed = !(taskKey.toLowerCase() in table.routes) && Object.keys(table.routes).length >= 0;
    return {
      status: 'success',
      scopeId,
      key: taskKey,
      removed,
      routes: table.routes,
      message: removed
        ? `Task route "${taskKey}" removed from scope "${scopeId}".`
        : `Task route "${taskKey}" was not present in scope "${scopeId}".`,
    };
  }

  private resolveEnvFilePath(): string {
    const projectRoot = path.resolve(__dirname, '../..');
    return this.runtime.envFilePath || path.join(projectRoot, '.env');
  }

  private handleRoutingStatus(): Record<string, unknown> {
    const descriptor = describeFabricRouting(process.env);
    return {
      status: 'success',
      envKey: descriptor.key,
      enabled: descriptor.enabled,
      defaultState: descriptor.defaultState,
      activation: descriptor.activation,
      notes: descriptor.notes,
      envFilePath: this.resolveEnvFilePath(),
      message: descriptor.enabled
        ? 'Intelligent Fabric routing is enabled.'
        : 'Intelligent Fabric routing is disabled (default). Enable it with action "routing_enable".',
    };
  }

  private handleRoutingToggle(enabled: boolean): Record<string, unknown> {
    const envService = this.runtime.envFileService || new EnvFileService();
    const envFilePath = this.resolveEnvFilePath();
    const envValue = fabricRoutingEnvValue(enabled);
    envService.upsertEntries(envFilePath, [
      { key: FABRIC_ROUTING_ENV_KEY, value: envValue, overwrite: true },
    ]);
    process.env[FABRIC_ROUTING_ENV_KEY] = envValue;
    return {
      status: 'success',
      routing_enabled: enabled,
      envKey: FABRIC_ROUTING_ENV_KEY,
      envValue,
      envFilePath,
      message: enabled
        ? 'Intelligent Fabric routing enabled. Failover proposals stay advisory; the official routing engine decides execution.'
        : 'Intelligent Fabric routing disabled. Providers stay pinned to the explicit user configuration.',
    };
  }

  private handleList(): Record<string, unknown> {
    const isAvailable = (key: string) => Boolean(key && key.trim().length > 0);
    // The catalog is optional enrichment: listing providers must not fail when
    // the local models.json cache is absent (fresh install / CI).
    const suggested = (providerId: string): string[] => {
      const model = findModelForProvider(providerId);
      return model ? [model] : [];
    };

    return {
      status: 'success',
      active_config: {
        currentProvider: config.llmProvider,
        openCodeModel: config.openCodeModel,
        geminiModel: resolveGeminiModel(),
        openaiModel: config.openaiModel,
        deepseekModel: config.deepseekModel,
        openRouterModel: config.openRouterModel,
        qwenModel: config.qwenModel,
      },
      available_providers: {
        opencode: {
          enabled: isAvailable(config.openCodeApiKey),
          suggested_models: suggested('opencode'),
          note: 'Accepts any API-compatible model ID.'
        },
        gemini: {
          enabled: isAvailable(resolveGeminiCredential()),
          suggested_models: suggested(PROVIDER_IDS.gemini)
        },
        openai: {
          enabled: isAvailable(config.openaiApiKey),
          suggested_models: suggested(PROVIDER_IDS.openai)
        },
        deepseek: {
          enabled: isAvailable(config.deepseekApiKey),
          suggested_models: suggested('deepseek')
        },
        openrouter: {
          enabled: isAvailable(config.openRouterApiKey),
          suggested_models: suggested('openrouter'),
          note: 'Accepts any model ID supported by OpenRouter.'
        },
        qwen: {
          enabled: isAvailable(config.puterAuthToken),
          suggested_models: suggested('qwen')
        },
        minimax: {
          enabled: isAvailable(config.minimaxApiKey),
          suggested_models: suggested('minimax')
        },
        aigateway: {
          enabled: isAvailable(config.AIGatewayBaseUrl),
          suggested_models: config.AIGatewayModel
            ? [config.AIGatewayModel]
            : suggested('aigateway'),
          note: 'local/hybrid OpenAI-compatible route.'
        }
      },
      onboarded_providers: ProviderFactory.listCustomProviders().map((provider) => ({
        id: provider.id,
        name: provider.name,
        baseUrl: provider.baseUrl,
        defaultModel: provider.defaultModel || null,
        models: provider.models?.length ? provider.models : [],
        readiness: ProviderFactory.getCustomProviderReadiness(provider.id)?.kind ?? 'unknown',
      })),
      instructions_for_agent: 'Present providers and models in a friendly way if the user asked to see options. Remember that OpenCode, OpenRouter, and OpenAI accept other strings when the user asks.'
    };
  }

  private handleSet(providerName: string, modelName: string, allowUnavailable: boolean): Record<string, unknown> {
    const envService = this.runtime.envFileService || new EnvFileService();
    const projectRoot = path.resolve(__dirname, '../..');
    const envFilePath = this.runtime.envFilePath || path.join(projectRoot, '.env');
    const normalizedProvider = this.normalizeProvider(providerName);
    const providerDefinition = this.resolveProviderDefinition(normalizedProvider);
    if (!providerDefinition) {
      throw new Error(
        `Provider "${providerName}" is not recognized. Use configure_llm_profile list to see the options.`,
      );
    }

    if (!allowUnavailable && !providerDefinition.enabled) {
      throw new Error(
        this.buildShortNotice(providerDefinition.provider, 'blocked', providerDefinition.requirement),
      );
    }

    const envUpdates = [
      { key: 'LLM_PROVIDER', value: providerDefinition.provider, overwrite: true },
    ];

    envUpdates.push({ key: providerDefinition.modelEnvKey, value: modelName, overwrite: true });

    envService.upsertEntries(envFilePath, envUpdates);

    (this.runtime.clearProviderCache || (() => ProviderFactory.clearCache()))();
    const mutableConfig = config as unknown as MutableConfigProxy;
    mutableConfig.llmProvider = providerDefinition.provider;
    mutableConfig[providerDefinition.configModelKey] = modelName;
    if (providerDefinition.configModelKey === 'geminiModel') {
      mutableConfig.geminiDefaultModel = modelName;
    }

    return {
      status: 'success',
      provider: providerDefinition.provider,
      model: modelName,
      envFilePath,
      provider_ready: providerDefinition.enabled,
      provider_notice: this.buildShortNotice(
        providerDefinition.provider,
        providerDefinition.enabled ? 'ready' : 'prepared',
        providerDefinition.requirement,
      ),
      message: `Configuration permanently updated. Default provider: ${providerDefinition.provider}, model: ${modelName}.`
    };
  }

  private async handleOnboard(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const providerName = String(args.providerName || '').toLowerCase().trim();
    const baseUrl = String(args.baseUrl || '').trim();
    const apiKeyEnv = args.apiKeyEnv ? String(args.apiKeyEnv).trim() : undefined;
    let modelName = args.modelName ? String(args.modelName).trim() : undefined;
    const label = args.label ? String(args.label).trim() : providerName;
    const compatibility = (args.compatibility as ProviderCompatibilityKind) || 'openai_compatible';
    const discoverModels = args.discoverModels === true;

    if (!providerName || !baseUrl) {
      throw new Error('For action "onboard", "providerName" and "baseUrl" are required.');
    }

    const onboarding = this.runtime.onboardingService || new ProviderOnboardingService();
    const result = await onboarding.onboardCustom({
      id: providerName,
      label,
      compatibility,
      authKind: apiKeyEnv ? 'api_key' : 'none',
      baseUrl,
      apiKeyEnv: apiKeyEnv || undefined,
      modelId: modelName,
    });

    let models = result.models;
    if (discoverModels) {
      const discovered = await onboarding.discover({
        providerId: result.providerId,
        label: result.label,
        baseUrl,
        apiKey: apiKeyEnv ? process.env[apiKeyEnv] : undefined,
        kind: compatibility === 'anthropic_compatible' ? 'anthropic_compatible' : 'openai_compatible',
      });
      models = discovered.models;
      if (discovered.models.length > 0 && !modelName) {
        modelName = discovered.models[0];
      }
    }

    const envService = this.runtime.envFileService || new EnvFileService();
    const projectRoot = path.resolve(__dirname, '../..');
    const envFilePath = this.runtime.envFilePath || path.join(projectRoot, '.env');
    const envUpdates: Array<{ key: string; value: string; overwrite: boolean }> = [
      { key: 'LLM_PROVIDER', value: result.providerId, overwrite: true },
    ];
    if (result.env.baseUrlRef) {
      envUpdates.push({ key: result.env.baseUrlRef, value: baseUrl, overwrite: true });
    }
    if (result.env.apiKeyRef) {
      envUpdates.push({ key: result.env.apiKeyRef, value: '', overwrite: false });
    }
    if (modelName) {
      const modelKey = `${envPrefix(result.providerId)}_MODEL`;
      envUpdates.push({ key: modelKey, value: modelName, overwrite: true });
    }
    envService.upsertEntries(envFilePath, envUpdates);

    const apiKeyRef = result.env.apiKeyRef;
    ProviderFactory.registerCustomProvider({
      id: result.providerId,
      name: result.label,
      baseUrl,
      apiKeyEnv: apiKeyRef || `${envPrefix(result.providerId)}_API_KEY`,
      defaultModel: modelName || null,
      models,
    });

    (this.runtime.clearProviderCache || (() => ProviderFactory.clearCache()))();
    const mutableConfig = config as unknown as MutableConfigProxy;
    mutableConfig.llmProvider = result.providerId;

    const readiness = ProviderFactory.getCustomProviderReadiness(result.providerId);
    const providerReady = readiness?.kind === 'ready';

    return {
      status: 'success',
      provider: result.providerId,
      label: result.label,
      baseUrl,
      model: modelName || null,
      models,
      readiness: readiness?.kind ?? 'unknown',
      envFilePath,
      provider_ready: providerReady,
      provider_notice: providerReady
        ? `${result.label}: connected.`
        : `${result.label}: saved, awaiting credentials.`,
      warnings: result.warnings,
      explanation: result.explanation,
      message: `Provider "${result.providerId}" onboarded as a custom compatible provider. Default provider updated.`,
    };
  }

  private async handleImport(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const source = String(args.source || '').trim();
    const projectRoot = args.filePath ? String(args.filePath).trim() : undefined;
    if (!source) {
      throw new Error('For action "import", "source" (file path or inline config) is required.');
    }

    const onboarding = this.runtime.onboardingService || new ProviderOnboardingService();
    const { results, warnings, errors } = await onboarding.importExternalMany({ source, projectRoot });

    if (results.length === 0) {
      throw new Error(errors.join('; ') || 'No providers found in the import source.');
    }

    const envService = this.runtime.envFileService || new EnvFileService();
    const root = path.resolve(__dirname, '../..');
    const envFilePath = this.runtime.envFilePath || path.join(root, '.env');
    const envUpdates: Array<{ key: string; value: string; overwrite: boolean }> = [];
    const imported: Array<{ id: string; name: string; baseUrl: string | null; defaultModel: string | null; models: string[] }> = [];

    for (const result of results) {
      const apiKeyEnv = result.env.apiKeyRef || `${result.providerId.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')}_API_KEY`;
      envUpdates.push({ key: apiKeyEnv, value: '', overwrite: false });
      ProviderFactory.registerCustomProvider({
        id: result.providerId,
        name: result.label,
        baseUrl: result.baseUrl || '',
        apiKeyEnv,
        defaultModel: result.runtime.defaultModelName,
        models: result.models,
      });
      imported.push({
        id: result.providerId,
        name: result.label,
        baseUrl: result.baseUrl || null,
        defaultModel: result.runtime.defaultModelName,
        models: result.models,
      });
    }
    envService.upsertEntries(envFilePath, envUpdates);

    return {
      status: 'success',
      imported,
      warnings,
      errors,
      envFilePath,
      message: `Imported ${imported.length} provider(s) from the external source.`,
    };
  }

  private handleRemove(args: Record<string, unknown>): Record<string, unknown> {
    const providerName = String(args.providerName || '').toLowerCase().trim();
    if (!providerName) {
      throw new Error('For action "remove", "providerName" is required.');
    }

    const existing = ProviderFactory.listCustomProviders().some((provider) => provider.id === providerName);
    if (!existing) {
      throw new Error(`Provider "${providerName}" is not a registered custom provider. Use configure_llm_profile list to see onboarded providers.`);
    }

    const envService = this.runtime.envFileService || new EnvFileService();
    const projectRoot = path.resolve(__dirname, '../..');
    const envFilePath = this.runtime.envFilePath || path.join(projectRoot, '.env');
    const prefix = providerName.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const currentEnv = envService.readMap(envFilePath);
    const keysToRemove = [`${prefix}_BASE_URL`, `${prefix}_API_KEY`, `${prefix}_MODEL`];
    if (currentEnv.LLM_PROVIDER === providerName) {
      keysToRemove.push('LLM_PROVIDER');
    }
    envService.removeEntries(envFilePath, keysToRemove);

    ProviderFactory.unregisterCustomProvider(providerName);
    (this.runtime.clearProviderCache || (() => ProviderFactory.clearCache()))();

    const mutableConfig = config as unknown as MutableConfigProxy;
    const wasActiveDefault = mutableConfig.llmProvider === providerName;
    if (wasActiveDefault) {
      mutableConfig.llmProvider = '';
    }

    return {
      status: 'success',
      provider: providerName,
      removed_env_keys: keysToRemove,
      cleared_active_default: wasActiveDefault,
      message: wasActiveDefault
        ? `Provider "${providerName}" removed and active default cleared.`
        : `Provider "${providerName}" removed.`,
    };
  }

  private normalizeProvider(providerName: string): string {
    return ProviderFactory.normalizeProviderName(providerName);
  }

  private resolveProviderDefinition(provider: string): {
    provider: string;
    modelEnvKey: string;
    configModelKey: string;
    enabled: boolean;
    requirement: string;
  } | null {
    switch (provider) {
      case 'opencode':
        return {
          provider,
          modelEnvKey: 'OPENCODE_MODEL',
          configModelKey: 'openCodeModel',
          enabled: Boolean(config.openCodeApiKey),
          requirement: 'OPENCODE_API_KEY',
        };
      case PROVIDER_IDS.gemini:
        return {
          provider,
          modelEnvKey: 'GEMINI_MODEL',
          configModelKey: 'geminiModel',
          enabled: Boolean(resolveGeminiCredential()),
          requirement: 'GEMINI_API_KEY',
        };
      case PROVIDER_IDS.openai:
        return {
          provider,
          modelEnvKey: 'OPENAI_MODEL',
          configModelKey: 'openaiModel',
          enabled: Boolean(config.openaiApiKey),
          requirement: 'OPENAI_API_KEY',
        };
      case 'deepseek':
        return {
          provider,
          modelEnvKey: 'DEEPSEEK_MODEL',
          configModelKey: 'deepseekModel',
          enabled: Boolean(config.deepseekApiKey),
          requirement: 'DEEPSEEK_API_KEY',
        };
      case 'openrouter':
        return {
          provider,
          modelEnvKey: 'OPENROUTER_MODEL',
          configModelKey: 'openRouterModel',
          enabled: Boolean(config.openRouterApiKey),
          requirement: 'OPENROUTER_API_KEY',
        };
      case 'qwen':
        return {
          provider,
          modelEnvKey: 'QWEN_MODEL',
          configModelKey: 'qwenModel',
          enabled: Boolean(config.puterAuthToken),
          requirement: 'PUTER_AUTH_TOKEN',
        };
      case 'minimax':
        return {
          provider,
          modelEnvKey: 'MINIMAX_MODEL',
          configModelKey: 'minimaxModel',
          enabled: Boolean(config.minimaxApiKey),
          requirement: 'MINIMAX_API_KEY',
        };
      case 'aigateway':
        return {
          provider,
          modelEnvKey: 'AIGateway_MODEL',
          configModelKey: 'AIGatewayModel',
          enabled: Boolean(config.AIGatewayBaseUrl),
          requirement: 'AIGateway_BASE_URL',
        };
      default:
        return this.resolveProviderFactoryDefinition(provider);
    }
  }

  private resolveProviderFactoryDefinition(provider: string): {
    provider: string;
    modelEnvKey: string;
    configModelKey: string;
    enabled: boolean;
    requirement: string;
  } | null {
    try {
      const target = ProviderFactory.resolveRuntimeTarget(provider);
      if (!target.runtimeSupported || target.providerName === PROVIDER_IDS.gemini) {
        return null;
      }
      const normalizedProvider = target.providerName;
      const prefix = normalizedProvider.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      const needsBaseUrl = (
        target.adapterKind === 'openai_compatible'
        || target.adapterKind === 'anthropic_compatible'
        || target.adapterKind === 'gateway'
        || target.adapterKind === 'local_openai_compatible'
      );
      const needsApiKey = (
        target.adapterKind === 'openai_compatible'
        || target.adapterKind === 'anthropic_compatible'
        || target.adapterKind === 'gateway'
      );
      const missing: string[] = [];
      if (needsApiKey && !target.apiKey) missing.push(`${prefix}_API_KEY`);
      if (needsBaseUrl && !target.baseUrl) missing.push(`${prefix}_BASE_URL`);
      return {
        provider: normalizedProvider,
        modelEnvKey: `${prefix}_MODEL`,
        configModelKey: `${prefix.toLowerCase().replace(/_([a-z0-9])/g, (_, char) => String(char).toUpperCase())}Model`,
        enabled: missing.length === 0,
        requirement: missing.join(' + ') || 'ok',
      };
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.warn('[ConfigureLlmProfile] Provider resolution failed', { provider, error: err.message });
      return null;
    }
  }

  private buildShortNotice(provider: string, status: 'ready' | 'prepared' | 'blocked', requirement: string): string {
    if (status === 'ready') {
      return `${provider}: connected.`;
    }
    if (status === 'prepared') {
      return `${provider}: saved, but still missing ${requirement}.`;
    }
    return `${provider}: not connected; missing ${requirement}.`;
  }
}


function resolveGeminiCredential(): string {
  return String(providerKeys.resolve(PROVIDER_IDS.gemini) || '').trim();
}

function resolveGeminiModel(): string {
  return String(envString('GEMINI_MODEL') || '').trim();
}
