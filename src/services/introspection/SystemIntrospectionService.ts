import fs from 'node:fs';
import path from 'node:path';
import type {
  CapabilityReadinessState,
  IIntrospectableResource,
  SystemIntrospectionDigest,
  SystemIntrospectionFilter,
  SystemIntrospectionView,
} from '../../contracts/introspection/SystemIntrospectionContract.js';
import { SubsystemRegistry } from '../../domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { ChannelGatewayRegistry, type SurfaceReadinessResult } from '../../gateways/ChannelGatewayRegistry.js';
import { providerCatalogRegistry } from '../../domain/providers/catalog/ProviderCatalogRegistry.js';
import { ProviderRegistry } from '../../domain/providers/infrastructure/adapters/ProviderRegistry.js';
import { TaskRouteStoreService } from '../../domain/providers/infrastructure/llm/TaskRouteStoreService.js';
import { GrantVaultSqliteStore } from '../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { TrustLedgerService } from '../../domain/governance/infrastructure/trust/TrustLedgerService.js';
import { SelfModificationPathPolicyService } from '../../domain/governance/infrastructure/self-modification/SelfModificationPathPolicyService.js';
import { EcosystemExtensionsSubsystem } from '../../domain/governance/infrastructure/self-modification/subsystems/EcosystemExtensionsSubsystem.js';
import { ToolHookPipelineService } from '../ToolHookPipelineService.js';
import { PluginDiscoveryService } from '../PluginDiscoveryService.js';
import { UiExtensionRegistry } from '../ui-extensions/UiExtensionRegistry.js';
import { getChannelPluginRegistry } from '../../domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { getChannelPluginHotSwapService } from '../../domain/channels/infrastructure/gateway/ChannelPluginHotSwapService.js';
import { config } from '../../config/index.js';
import { logger } from '../../logger.js';
import { asErrorLike } from '../../utils/errorLike.js';
import { DynamicModelCatalogService, type ModelDefinition } from '../../domain/providers/catalog/DynamicModelCatalogService.js';

export interface SystemIntrospectionServiceOptions {
  readonly subsystemRegistry?: SubsystemRegistry;
  readonly channelRegistry?: ChannelGatewayRegistry;
  readonly taskRouteStore?: TaskRouteStoreService;
  readonly pathPolicy?: SelfModificationPathPolicyService;
  readonly pluginDiscovery?: PluginDiscoveryService;
  readonly projectRoot?: string;
  /**
   * P8/S5: live channel-plugin activation state (unified registry + hot-swap
   * runtime). Injectable seam; the default reader resolves the process-wide
   * registry and, when composed, the hot-swap service's live-transport view.
   */
  readonly channelPluginStateReader?: () => ReadonlyArray<ChannelPluginStateSnapshot>;
}

/** P8/S5: the unified-registry activation truth for one channel plugin. */
export interface ChannelPluginStateSnapshot {
  readonly id: string;
  readonly label: string;
  readonly enabled: boolean;
  readonly primary: boolean;
  readonly configured: boolean;
  readonly running: boolean;
}

/**
 * P8/S5 default activation reader: the unified plugin registry is the
 * identity truth; the composed hot-swap service holds the live-transport
 * view (absent before composition — a configured+enabled plugin is then
 * nominally serving, which is the honest pre-boot answer).
 */
function defaultChannelPluginStateReader(): ReadonlyArray<ChannelPluginStateSnapshot> {
  const registry = getChannelPluginRegistry();
  const hotSwap = getChannelPluginHotSwapService();
  const runningById = new Map(
    (hotSwap?.listSwappablePlugins() ?? []).map((view) => [view.id, view.running]),
  );
  return registry.listChannelPlugins().map((registration) => ({
    id: registration.id,
    label: registration.manifest?.label ?? registration.id,
    enabled: registration.enabled,
    primary: registration.primary,
    configured: registration.configured,
    running: runningById.get(registration.id) ?? registration.enabled,
  }));
}

export class SystemIntrospectionService {
  private static instance: SystemIntrospectionService | null = null;
  private readonly subsystemRegistry: SubsystemRegistry;
  private readonly channelRegistry: ChannelGatewayRegistry;
  private readonly taskRouteStore: TaskRouteStoreService;
  private readonly pathPolicy: SelfModificationPathPolicyService;
  private readonly pluginDiscovery: PluginDiscoveryService;
  private readonly projectRoot: string;
  private readonly channelPluginStateReader: () => ReadonlyArray<ChannelPluginStateSnapshot>;

  constructor(options: SystemIntrospectionServiceOptions = {}) {
    this.projectRoot = options.projectRoot || process.cwd();
    this.subsystemRegistry = options.subsystemRegistry || new SubsystemRegistry();
    this.channelRegistry = options.channelRegistry || new ChannelGatewayRegistry();
    this.taskRouteStore = options.taskRouteStore || new TaskRouteStoreService();
    this.pathPolicy = options.pathPolicy || new SelfModificationPathPolicyService();
    this.pluginDiscovery =
      options.pluginDiscovery ||
      new PluginDiscoveryService({
        projectRoot: this.projectRoot,
      });
    this.channelPluginStateReader = options.channelPluginStateReader || defaultChannelPluginStateReader;
  }

  public static getInstance(): SystemIntrospectionService {
    if (!SystemIntrospectionService.instance) {
      SystemIntrospectionService.instance = new SystemIntrospectionService();
    }
    return SystemIntrospectionService.instance;
  }

  public static setInstanceForTesting(inst: SystemIntrospectionService | null): void {
    SystemIntrospectionService.instance = inst;
  }
  private readChannelPluginStates(): ReadonlyArray<ChannelPluginStateSnapshot> {
    try {
      return this.channelPluginStateReader();
    } catch {
      // Fail-soft: introspection never breaks because one seam is absent.
      return [];
    }
  }

  public collectAllResources(): readonly IIntrospectableResource[] {
    const resources: IIntrospectableResource[] = [];

    // 1. Inspect Subsystems
    try {
      for (const sub of this.subsystemRegistry.list()) {
        const desc = sub.describe();
        resources.push({
          id: sub.id,
          category: 'subsystem',
          readiness: 'operational',
          summary: desc.summary,
          configSchema: desc.changeSchema,
          metadata: {
            sensitivity: sub.sensitivity,
            stateKeys: Object.keys(desc.state || {}),
          },
        });
      }
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect subsystems', {
        error: asErrorLike(err).message,
      });
    }

    // 2. Inspect Channels dynamically (P8/S5: merged with the unified
    //    plugin-registry activation truth — the agent reads live ground
    //    truth: which channels are declared, enabled, running, failing).
    try {
      const pluginStates = this.readChannelPluginStates();
      const pluginStateById = new Map(pluginStates.map((state) => [state.id, state]));
      const describedIds = new Set<string>();

      for (const desc of this.channelRegistry.listPlatformDescriptors()) {
        describedIds.add(desc.id);
        let readiness: CapabilityReadinessState = 'operational';
        const missingRequirements: string[] = [];

        let probeResult: SurfaceReadinessResult | null = null;
        try {
          const probe = desc.probeReadiness(process.env);
          if (probe && typeof (probe as Promise<SurfaceReadinessResult>).then !== 'function') {
            probeResult = probe as SurfaceReadinessResult;
          }
        } catch {
          probeResult = null;
        }

        const isOutboxOnly =
          desc.transportType === 'local-outbox' ||
          probeResult?.mode === 'outbox-ready';

        if (isOutboxOnly) {
          readiness = 'partial_stub';
          if (probeResult?.reason) {
            missingRequirements.push(probeResult.reason);
          } else {
            missingRequirements.push('Live bi-directional network transport not implemented (outbox-file stub only)');
          }
        } else if (probeResult) {
          if (!probeResult.ready || probeResult.status === 'fail' || probeResult.mode === 'unavailable') {
            readiness = 'unconfigured';
            if (probeResult.evidence && probeResult.evidence.length > 0) {
              missingRequirements.push(...probeResult.evidence);
            } else if (probeResult.reason) {
              missingRequirements.push(probeResult.reason);
            }
          } else if (probeResult.status === 'warn' || probeResult.mode === 'degraded') {
            readiness = 'degraded';
            if (probeResult.reason) {
              missingRequirements.push(probeResult.reason);
            }
          }
        }

        const pluginState = pluginStateById.get(desc.id) ?? null;
        // The declarative catalog is the activation authority (P8/S0/S4):
        // a plugin disabled there serves nothing — report it as such, and
        // let the more severe of the two states win.
        if (pluginState && !pluginState.enabled) {
          readiness = 'disabled_by_policy';
          missingRequirements.length = 0;
          missingRequirements.push('Disabled in the declarative channel catalog (enable via channel lifecycle / system_config).');
        } else if (pluginState && !pluginState.configured && readiness === 'operational') {
          readiness = 'unconfigured';
          missingRequirements.push('Plugin reports itself as not configured (missing credentials or bridge).');
        }

        resources.push({
          id: desc.id,
          category: 'channel',
          readiness,
          summary: pluginState?.label || desc.label,
          missingRequirements: missingRequirements.length > 0 ? missingRequirements : undefined,
          configSchema: {
            type: 'object',
            properties: {
              enabled: { type: 'boolean', description: `Enable or disable channel ${desc.label}` },
              endpoint: { type: 'string', description: `Webhook or bridge endpoint for ${desc.label}` },
            },
          },
          metadata: {
            isPublicSurface: desc.isPublicSurface,
            maxMessageLength: desc.maxMessageLength,
            transportType: desc.transportType,
            supportsMedia: desc.supportsMedia,
            supportsInteractiveApprovals: desc.supportsInteractiveApprovals,
            modalities: desc.sensory?.modalities ?? [],
            ...(pluginState
              ? {
                  pluginEnabled: pluginState.enabled,
                  pluginPrimary: pluginState.primary,
                  pluginConfigured: pluginState.configured,
                  pluginRunning: pluginState.running,
                }
              : {}),
          },
        });
      }

      // P8/S5: plugins registered in the unified registry but absent from
      // this registry's descriptors (the kit-declared simple family on a
      // default-constructed channel registry) are still REAL channels — the
      // agent must see them.
      for (const state of pluginStates) {
        if (describedIds.has(state.id)) continue;
        const readiness: CapabilityReadinessState = state.enabled
          ? (state.configured ? 'operational' : 'unconfigured')
          : 'disabled_by_policy';
        resources.push({
          id: state.id,
          category: 'channel',
          readiness,
          summary: state.label,
          missingRequirements: readiness === 'unconfigured'
            ? ['Plugin reports itself as not configured (missing credentials or bridge).']
            : readiness === 'disabled_by_policy'
              ? ['Disabled in the declarative channel catalog (enable via channel lifecycle / system_config).']
              : undefined,
          metadata: {
            pluginEnabled: state.enabled,
            pluginPrimary: state.primary,
            pluginConfigured: state.configured,
            pluginRunning: state.running,
            transportType: 'webhook-plugin',
          },
        });
      }
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect channels', {
        error: asErrorLike(err).message,
      });
    }

    // 3. Inspect Task Routes
    try {
      const scopeId = String(config.llmProvider || 'global').trim().toLowerCase() || 'global';
      const routeTable = this.taskRouteStore.load(scopeId);
      for (const [taskKey, binding] of Object.entries(routeTable.routes || {})) {
        resources.push({
          id: `task_route:${taskKey}`,
          category: 'task_route',
          readiness: 'operational',
          summary: `Task route for "${taskKey}" -> ${binding.provider}:${binding.model} (${binding.effort || 'default'})`,
          metadata: {
            taskKey,
            provider: binding.provider,
            model: binding.model,
            effort: binding.effort,
            role: binding.role,
          },
        });
      }
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect task routes', {
        error: asErrorLike(err).message,
      });
    }

    // 4. Inspect Builtin and Custom Providers dynamically
    try {
      const allCatalog = providerCatalogRegistry.getAll();
      const seenIds = new Set<string>();

      for (const entry of allCatalog) {
        seenIds.add(entry.id.toLowerCase());
        const readinessData = providerCatalogRegistry.readiness(entry.id);
        let readiness: CapabilityReadinessState = 'operational';
        const missingRequirements: string[] = [];

        if (readinessData?.kind === 'awaiting_credentials') {
          readiness = 'unconfigured';
          missingRequirements.push(entry.apiKeyEnv || `${entry.id.toUpperCase()}_API_KEY`);
        } else if (readinessData?.kind === 'missing_configuration') {
          readiness = 'unconfigured';
          missingRequirements.push(...(readinessData.reasons || ['Base URL or credentials missing']));
        } else if (readinessData?.kind === 'unsupported') {
          readiness = 'disabled_by_policy';
          missingRequirements.push(...(readinessData.reasons || ['Runtime unsupported']));
        } else {
          const envKey = entry.apiKeyEnv || `${entry.id.toUpperCase()}_API_KEY`;
          const hasKey = Boolean(process.env[envKey] || entry.baseUrl);
          if (!hasKey && entry.category !== 'local') {
            readiness = 'unconfigured';
            missingRequirements.push(envKey);
          }
        }

        resources.push({
          id: entry.id,
          category: 'provider',
          readiness,
          summary: `LLM provider adapter: ${entry.name}`,
          missingRequirements: missingRequirements.length > 0 ? missingRequirements : undefined,
          configSchema: {
            type: 'object',
            properties: {
              apiKey: { type: 'string', description: `API Key for ${entry.name}` },
              baseUrl: { type: 'string', description: `Custom Base URL for ${entry.name}` },
              defaultModel: { type: 'string', description: `Default model name for ${entry.name}` },
            },
          },
          metadata: {
            category: entry.category,
            protocol: entry.protocol,
            custom: entry.custom,
            defaultModel: entry.defaultModel,
            models: entry.models,
          },
        });
      }

      for (const regName of ProviderRegistry.names()) {
        if (!seenIds.has(regName.toLowerCase())) {
          seenIds.add(regName.toLowerCase());
          resources.push({
            id: regName,
            category: 'provider',
            readiness: 'operational',
            summary: `Dynamically registered LLM provider: ${regName}`,
            configSchema: {
              type: 'object',
              properties: {
                apiKey: { type: 'string', description: `API Key for ${regName}` },
                baseUrl: { type: 'string', description: `Custom Base URL for ${regName}` },
              },
            },
            metadata: {
              dynamic: true,
            },
          });
        }
      }
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect providers', {
        error: asErrorLike(err).message,
      });
    }

    // 4b. Inspect Models dynamically with pricing rates, limits, and custom overrides
    try {
      const pricingSubsystem = this.subsystemRegistry.get('pricing') as
        | { listOverrides?: () => Array<{ providerId: string; modelId: string; rates: unknown; contextWindowTokens?: number; notes?: string }> }
        | undefined;
      const customOverrides = new Map<string, { providerId: string; modelId: string; rates: unknown; contextWindowTokens?: number; notes?: string }>();
      if (pricingSubsystem && typeof pricingSubsystem.listOverrides === 'function') {
        for (const override of pricingSubsystem.listOverrides()) {
          const key = `${override.providerId.toLowerCase()}::${override.modelId.toLowerCase()}`;
          customOverrides.set(key, override);
        }
      }

      let allModels: ModelDefinition[] = [];
      try {
        allModels = DynamicModelCatalogService.getAllModels();
      } catch {
        allModels = [];
      }

      const seenModels = new Set<string>();

      for (const m of allModels) {
        const key = `${m.providerId.toLowerCase()}::${m.id.toLowerCase()}`;
        seenModels.add(key);

        const override = customOverrides.get(key);
        const cost = override && typeof override.rates === 'object' && override.rates !== null
          ? {
              input: (override.rates as { inputPerMillionUsd?: number }).inputPerMillionUsd ?? m.cost?.input ?? 0,
              output: (override.rates as { outputPerMillionUsd?: number }).outputPerMillionUsd ?? m.cost?.output ?? 0,
              cache_read: (override.rates as { cacheReadPerMillionUsd?: number }).cacheReadPerMillionUsd ?? m.cost?.cache_read,
              cache_write: (override.rates as { cacheWritePerMillionUsd?: number }).cacheWritePerMillionUsd ?? m.cost?.cache_write,
            }
          : m.cost || { input: 0, output: 0 };

        const contextTokens = override?.contextWindowTokens ?? m.limit?.context;
        const isFree = (cost.input === 0 && cost.output === 0) || m.open_weights === true;
        const isUnmetered = cost.input === 0 && cost.output === 0 && !m.open_weights;

        let readiness: CapabilityReadinessState = 'operational';
        const missingRequirements: string[] = [];

        if (isUnmetered) {
          readiness = 'unconfigured';
          missingRequirements.push('Pricing rates unmetered; configure rates via system_config (pricing).');
        }

        const cacheDesc = cost.cache_read !== undefined ? `, Cache: $${cost.cache_read}/1M` : '';
        const openDesc = m.open_weights ? ' [Open Weights]' : '';
        const overrideDesc = override ? ' [User Override]' : '';

        resources.push({
          id: `model:${m.providerId}/${m.id}`,
          category: 'model',
          readiness,
          summary: `LLM Model: ${m.name || m.id} (${m.providerName || m.providerId}) - In: $${cost.input}/1M, Out: $${cost.output}/1M${cacheDesc}${openDesc}${overrideDesc}`,
          missingRequirements: missingRequirements.length > 0 ? missingRequirements : undefined,
          configSchema: {
            type: 'object',
            properties: {
              inputPerMillionUsd: { type: 'number', description: 'Input token rate per million USD' },
              outputPerMillionUsd: { type: 'number', description: 'Output token rate per million USD' },
              cacheReadPerMillionUsd: { type: 'number', description: 'Optional cache read token rate per million USD' },
              contextWindowTokens: { type: 'number', description: 'Optional maximum context window in tokens' },
            },
          },
          metadata: {
            modelId: m.id,
            modelName: m.name || m.id,
            providerId: m.providerId,
            providerName: m.providerName || m.providerId,
            family: m.family,
            cost,
            limit: m.limit ? { ...m.limit, context: contextTokens ?? m.limit.context } : (contextTokens ? { context: contextTokens, output: 16384 } : undefined),
            openWeights: m.open_weights ?? false,
            isFree,
            isUnmetered,
            reasoning: m.reasoning ?? false,
            reasoningOptions: m.reasoning_options,
            toolCall: m.tool_call,
            hasOverride: Boolean(override),
            notes: override?.notes,
          },
        });
      }

      for (const [key, override] of customOverrides.entries()) {
        if (!seenModels.has(key)) {
          seenModels.add(key);
          const rates = override.rates as {
            inputPerMillionUsd?: number;
            outputPerMillionUsd?: number;
            cacheReadPerMillionUsd?: number;
            cacheWritePerMillionUsd?: number;
          };
          const cost = {
            input: rates?.inputPerMillionUsd ?? 0,
            output: rates?.outputPerMillionUsd ?? 0,
            cache_read: rates?.cacheReadPerMillionUsd,
            cache_write: rates?.cacheWritePerMillionUsd,
          };
          const isFree = cost.input === 0 && cost.output === 0;
          const cacheDesc = cost.cache_read !== undefined ? `, Cache: $${cost.cache_read}/1M` : '';

          resources.push({
            id: `model:${override.providerId}/${override.modelId}`,
            category: 'model',
            readiness: 'operational',
            summary: `LLM Model: ${override.modelId} (${override.providerId}) - In: $${cost.input}/1M, Out: $${cost.output}/1M${cacheDesc} [Custom Override]`,
            configSchema: {
              type: 'object',
              properties: {
                inputPerMillionUsd: { type: 'number', description: 'Input token rate per million USD' },
                outputPerMillionUsd: { type: 'number', description: 'Output token rate per million USD' },
                cacheReadPerMillionUsd: { type: 'number', description: 'Optional cache read token rate per million USD' },
                contextWindowTokens: { type: 'number', description: 'Optional maximum context window in tokens' },
              },
            },
            metadata: {
              modelId: override.modelId,
              modelName: override.modelId,
              providerId: override.providerId,
              providerName: override.providerId,
              cost,
              limit: override.contextWindowTokens ? { context: override.contextWindowTokens, output: 16384 } : undefined,
              isFree,
              isUnmetered: false,
              hasOverride: true,
              notes: override.notes,
            },
          });
        }
      }
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect models', {
        error: asErrorLike(err).message,
      });
    }

    // 5. Inspect Governance (Grants and Leases)
    try {
      const grantStore = GrantVaultSqliteStore.getDefaultStore();
      const activeGrants = grantStore.listActiveGrants();
      for (const g of activeGrants) {
        resources.push({
          id: `grant:${g.grantId}`,
          category: 'path_grant',
          readiness: 'operational',
          summary: `Active standing grant: ${g.actionName} (${g.scope})`,
          metadata: {
            grantId: g.grantId,
            actionName: g.actionName,
            scope: g.scope,
            namespace: g.namespace,
          },
        });
      }
    } catch {
      // Non-fatal if sqlite store is not initialized
    }

    // 6. Inspect Mods and Plugins (Dynamic and Bundled)
    try {
      const extSubsystem = this.subsystemRegistry.get('extensions') as EcosystemExtensionsSubsystem | undefined;

      // Dynamic mods from EcosystemExtensionsSubsystem
      if (extSubsystem && typeof extSubsystem.getDynamicMods === 'function') {
        for (const mod of extSubsystem.getDynamicMods()) {
          resources.push({
            id: `mod:${mod.id}`,
            category: 'mod_plugin',
            readiness: mod.enabled ? 'operational' : 'disabled_by_policy',
            summary: `Dynamic Mod: ${mod.name} (${mod.description || 'No description'})`,
            configSchema: {
              type: 'object',
              properties: {
                enabled: { type: 'boolean', description: `Toggle dynamic mod ${mod.name}` },
                priority: { type: 'number', description: 'Execution priority order' },
              },
            },
            metadata: {
              modId: mod.id,
              isDynamic: true,
              enabled: mod.enabled,
              priority: mod.priority ?? 100,
              hooks: mod.hooks,
              rulesCount: mod.rules?.length ?? 0,
              hasProgrammaticHandler: Boolean(mod.handlerCode),
            },
          });
        }
      }

      // Dynamically discovered plugins from disk/workspace via PluginDiscoveryService (Zero hardcoded list)
      const snapshot = this.pluginDiscovery.discover();
      for (const p of snapshot.plugins) {
        if (!p.manifest) continue;
        const isDisabled = extSubsystem?.isPluginDisabled(p.pluginId) === true;
        const manifestObj = p.manifest as Record<string, unknown>;
        const hooks = Array.isArray(manifestObj.hooks) ? (manifestObj.hooks as string[]) : [];
        const label = String(p.manifest.label || p.pluginId);
        const desc = String(p.manifest.summary || p.manifest.description || 'Discovered plugin');

        resources.push({
          id: `plugin:${p.pluginId}`,
          category: 'mod_plugin',
          readiness: isDisabled ? 'disabled_by_policy' : (p.validation.ok ? 'operational' : 'degraded'),
          summary: `Plugin: ${label} - ${desc}`,
          configSchema: {
            type: 'object',
            properties: {
              enabled: { type: 'boolean', description: `Toggle plugin ${label}` },
            },
          },
          metadata: {
            pluginId: p.pluginId,
            isBundled: p.sourceKind === 'bundled' || (p.manifest.source?.locator?.startsWith('bundled://') ?? false),
            enabled: !isDisabled,
            version: p.manifest.version,
            sourceKind: p.sourceKind,
            sourceRoot: p.sourceRoot,
            hooks,
            capabilities: p.manifest.capabilities?.map((c) => c.id) ?? [],
          },
        });
      }
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect mods and plugins', {
        error: asErrorLike(err).message,
      });
    }

    // 7. Inspect UI Extensions (category: 'ui_extension')
    try {
      const uiRegistry = UiExtensionRegistry.getInstance();
      for (const ext of uiRegistry.listAll()) {
        resources.push({
          id: `ui_ext:${ext.id}`,
          category: 'ui_extension',
          readiness: ext.enabled !== false ? 'operational' : 'disabled_by_policy',
          summary: `UI Extension: ${ext.title} (${ext.slot})`,
          metadata: {
            extensionId: ext.id,
            slot: ext.slot,
            title: ext.title,
            description: (ext.metadata?.description as string | undefined) ?? '',
            hasComponentCode: Boolean(ext.metadata?.componentCode),
            createdAt: ext.metadata?.createdAt as string | undefined,
            updatedAt: ext.metadata?.updatedAt as string | undefined,
          },
        });
      }
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect UI extensions', {
        error: asErrorLike(err).message,
      });
    }

    // 8. Inspect Visual Components (Desktop & Dashboard screens)
    try {
      resources.push(...this.scanVisualComponents());
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect visual components', {
        error: asErrorLike(err).message,
      });
    }

    return resources;
  }

  public scanVisualComponents(): readonly IIntrospectableResource[] {
    const resources: IIntrospectableResource[] = [];
    const scanTargets: Array<{ readonly rootDir: string; readonly surface: 'desktop' | 'web_dashboard' }> = [
      {
        rootDir: path.join(this.projectRoot, 'apps', 'zavorth-desktop', 'src'),
        surface: 'desktop',
      },
      {
        rootDir: path.join(this.projectRoot, 'src', 'ai-gateway'),
        surface: 'web_dashboard',
      },
    ];

    const walk = (currentDir: string, surface: 'desktop' | 'web_dashboard'): void => {
      if (!fs.existsSync(currentDir)) {
        return;
      }
      try {
        const entries = fs.readdirSync(currentDir, { withFileTypes: true });
        for (const entry of entries) {
          const fullPath = path.join(currentDir, entry.name);
          if (entry.isDirectory()) {
            if (
              entry.name === 'node_modules' ||
              entry.name === '.next' ||
              entry.name === 'dist' ||
              entry.name === 'build' ||
              entry.name === '.git'
            ) {
              continue;
            }
            walk(fullPath, surface);
          } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
            const relPath = path.relative(this.projectRoot, fullPath).replace(/\\/g, '/');
            const compName = entry.name.replace(/\.tsx$/, '');
            let size = 0;
            let mtime = new Date().toISOString();
            try {
              const stat = fs.statSync(fullPath);
              size = stat.size;
              mtime = stat.mtime.toISOString();
            } catch {}

            resources.push({
              id: `visual_component:${relPath}`,
              category: 'visual_component',
              readiness: 'operational',
              summary: `Visual Component (${surface}): ${compName} (${relPath})`,
              sourceFiles: [relPath],
              metadata: {
                path: relPath,
                surface,
                componentName: compName,
                fileSizeBytes: size,
                lastModified: mtime,
              },
            });
          }
        }
      } catch (err: unknown) {
        logger.warn(
          `[SystemIntrospectionService] Failed to scan visual components in "${currentDir}": ${asErrorLike(err).message}`,
        );
      }
    };

    for (const target of scanTargets) {
      walk(target.rootDir, target.surface);
    }

    return resources;
  }

  public getIntrospectionDigest(): SystemIntrospectionDigest {
    const resources = this.collectAllResources();
    const counts: Record<CapabilityReadinessState, number> = {
      operational: 0,
      unconfigured: 0,
      partial_stub: 0,
      disabled_by_policy: 0,
      degraded: 0,
    };

    for (const r of resources) {
      counts[r.readiness] = (counts[r.readiness] || 0) + 1;
    }

    const activeRoutes: { taskKey: string; provider: string; model: string }[] = [];
    try {
      const scopeId = String(config.llmProvider || 'global').trim().toLowerCase() || 'global';
      const routeTable = this.taskRouteStore.load(scopeId);
      for (const [taskKey, binding] of Object.entries(routeTable.routes || {})) {
        activeRoutes.push({
          taskKey,
          provider: binding.provider,
          model: binding.model,
        });
      }
    } catch {}

    let activeGrantsCount = 0;
    try {
      activeGrantsCount = GrantVaultSqliteStore.getDefaultStore().listActiveGrants().length;
    } catch {}

    const channelResources = resources.filter((r) => r.category === 'channel');
    const activeChannels = channelResources.map((c) => ({
      id: c.id,
      readiness: c.readiness,
    }));

    const activeMods: string[] = [];
    for (const r of resources) {
      if ((r.category === 'mod' || r.category === 'mod_plugin') && r.readiness === 'operational') {
        activeMods.push(r.id);
      }
    }

    const executiveSummary =
      `Zavorth Ecosystem Health: ${counts.operational} operational, ` +
      `${counts.unconfigured} unconfigured (credentials needed), ` +
      `${counts.partial_stub} partial stubs (outbox-only), ` +
      `${counts.degraded} degraded. Active routes: ${activeRoutes.length}. Grants: ${activeGrantsCount}. Active mods: ${activeMods.length}.`;

    return {
      timestamp: new Date().toISOString(),
      counts,
      operationalCount: counts.operational,
      unconfiguredCount: counts.unconfigured,
      partialStubCount: counts.partial_stub,
      degradedCount: counts.degraded,
      activeTaskRoutes: activeRoutes,
      activeGrantsCount,
      activeChannels,
      activeMods,
      availableToolsCount: resources.filter((r) => r.category === 'tool').length,
      executiveSummary,
    };
  }

  public introspect(filter?: SystemIntrospectionFilter): SystemIntrospectionView {
    let resources = this.collectAllResources();

    if (filter?.category) {
      if (filter.category === 'mod' || filter.category === 'mod_plugin') {
        resources = resources.filter((r) => r.category === 'mod' || r.category === 'mod_plugin');
      } else {
        resources = resources.filter((r) => r.category === filter.category);
      }
    }
    if (filter?.targetId) {
      const target = filter.targetId.trim().toLowerCase();
      resources = resources.filter((r) => {
        const idLower = r.id.toLowerCase();
        if (idLower === target) return true;
        if (idLower === `model:${target}` || idLower === `grant:${target}` || idLower === `task_route:${target}`) return true;
        if (r.category === 'model') {
          const modelId = typeof r.metadata?.modelId === 'string' ? r.metadata.modelId.toLowerCase() : '';
          const providerId = typeof r.metadata?.providerId === 'string' ? r.metadata.providerId.toLowerCase() : '';
          return (
            modelId === target ||
            `${providerId}/${modelId}` === target ||
            `model:${providerId}/${modelId}` === target ||
            idLower.endsWith(`/${target}`) ||
            idLower.endsWith(`:${target}`)
          );
        }
        return false;
      });
    }
    if (filter?.state) {
      resources = resources.filter((r) => r.readiness === filter.state);
    }

    if (filter?.includeSchemas !== true) {
      resources = resources.map((r) => {
        const { configSchema, ...rest } = r;
        return rest;
      });
    }

    let posture = 'balanced';
    let grantsCount = 0;
    let leasesCount = 0;
    try {
      const grantStore = GrantVaultSqliteStore.getDefaultStore();
      grantsCount = grantStore.listActiveGrants().length;
      leasesCount = grantStore.listActiveLeases().length;
    } catch {}

    const policy = this.pathPolicy.load();

    return {
      digest: this.getIntrospectionDigest(),
      resources,
      governance: {
        approvalPosture: posture,
        activeGrantsCount: grantsCount,
        activeLeasesCount: leasesCount,
      },
      codebase: {
        candidateRoots: this.pathPolicy.listCandidateRoots(),
        blockedPatterns: policy.blocked || [],
      },
    };
  }
}
