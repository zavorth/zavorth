import fs from 'node:fs';
import path from 'node:path';
import type {
  CapabilityReadinessState,
  IIntrospectableResource,
  SystemIntrospectionDigest,
  SystemIntrospectionFilter,
  SystemIntrospectionView,
} from '../../../contracts/introspection/SystemIntrospectionContract.js';
import { SubsystemRegistry } from '../../governance/infrastructure/self-modification/SubsystemRegistry.js';
import { ChannelGatewayRegistry, type SurfaceReadinessResult } from '../../channels/infrastructure/gateway/ChannelGatewayRegistry.js';
import { providerCatalogRegistry } from '../../providers/catalog/ProviderCatalogRegistry.js';
import { ProviderRegistry } from '../../providers/infrastructure/adapters/ProviderRegistry.js';
import { TaskRouteStoreService } from '../../providers/infrastructure/llm/TaskRouteStoreService.js';
import { GrantVaultSqliteStore } from '../../governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { TrustLedgerService } from '../../governance/infrastructure/trust/TrustLedgerService.js';
import { SelfModificationPathPolicyService } from '../../governance/infrastructure/self-modification/SelfModificationPathPolicyService.js';
import { EcosystemExtensionsSubsystem } from '../../governance/infrastructure/self-modification/subsystems/EcosystemExtensionsSubsystem.js';
import {
  ConnectorPluginManager,
  type ConnectorsUserConfig,
} from '../../../core/ConnectorPluginManager.js';
import { loadYamlFile } from '../../../shared/config/index.js';
import { getGlobalUserCredentialVault } from '../../security/vault/UserCredentialVaultService.js';
import { ZavorthTransactionConnectorRegistryService } from '../../governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { ToolHookPipelineService } from '../../workspace/application/ToolHookPipelineService.js';
import { PluginDiscoveryService } from '../../ecosystem/application/PluginDiscoveryService.js';
import { UiExtensionRegistry } from '../../surface/ui-extensions/UiExtensionRegistry.js';
import { config as zavorthConfig } from '../../../shared/config/index.js';
import {
  intelligenceRoutingPolicyIsInert,
  loadIntelligenceRoutingPolicySettings,
  summarizeIntelligenceRoutingPolicy,
  type IntelligenceRoutingPolicySettings,
} from '../../../shared/config/intelligenceRoutingGate.js';
import {
  guardianIsInert,
  loadGuardianSettings,
  summarizeGuardianSettings,
} from '../../../shared/config/guardianGate.js';
import {
  causalityIsInert,
  loadCausalitySettings,
  summarizeCausalitySettings,
} from '../../../shared/config/causalityGate.js';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

export interface SystemIntrospectionServiceOptions {
  readonly subsystemRegistry?: SubsystemRegistry;
  readonly channelRegistry?: ChannelGatewayRegistry;
  readonly taskRouteStore?: TaskRouteStoreService;
  readonly pathPolicy?: SelfModificationPathPolicyService;
  readonly pluginDiscovery?: PluginDiscoveryService;
  readonly projectRoot?: string;
}

export class SystemIntrospectionService {
  private static instance: SystemIntrospectionService | null = null;

  private readonly subsystemRegistry: SubsystemRegistry;
  private readonly channelRegistry: ChannelGatewayRegistry;
  private readonly taskRouteStore: TaskRouteStoreService;
  private readonly pathPolicy: SelfModificationPathPolicyService;
  private readonly pluginDiscovery: PluginDiscoveryService;
  private readonly projectRoot: string;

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

  public async collectAllResources(): Promise<readonly IIntrospectableResource[]> {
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

    // 2. Inspect Channels dynamically
    try {
      for (const desc of this.channelRegistry.listPlatformDescriptors()) {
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

        resources.push({
          id: desc.id,
          category: 'channel',
          readiness,
          summary: desc.label,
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
      const scopeId = String(zavorthConfig.llmProvider || 'global').trim().toLowerCase() || 'global';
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

    // 9. Inspect the scoreboard routing policy so the operator (and the agent
    // itself) can see that it exists, which switches are live, and how to
    // enable them — the switches never enable themselves.
    try {
      const settings: IntelligenceRoutingPolicySettings = loadIntelligenceRoutingPolicySettings(this.projectRoot);
      const inert = intelligenceRoutingPolicyIsInert(settings);
      resources.push({
        id: 'intelligence.routing-policy',
        category: 'model',
        readiness: inert ? 'disabled_by_policy' : 'operational',
        summary: summarizeIntelligenceRoutingPolicy(settings),
        missingRequirements: inert
          ? ['Enabled with intelligence.routingPolicy in zavorth.yml (chat-first, on user request).']
          : [],
        configSchema: {
          type: 'object',
          properties: {
            tieBreakEnabled: { type: 'boolean', default: false },
            fallbackOrderEnabled: { type: 'boolean', default: false },
            autoSelectEnabled: { type: 'boolean', default: false },
            minSamples: { type: 'integer', minimum: 1, default: 20 },
            recencyDays: { type: 'integer', minimum: 1, default: 30 },
            securityIssueRateLimit: { type: 'number', minimum: 0, maximum: 1, default: 0.2 },
          },
        },
        sourceFiles: ['src/shared/config/intelligenceRoutingGate.ts'],
        metadata: {
          switches: {
            tieBreakEnabled: settings.tieBreakEnabled,
            fallbackOrderEnabled: settings.fallbackOrderEnabled,
            autoSelectEnabled: settings.autoSelectEnabled,
          },
          minSamples: settings.minSamples,
          recencyDays: settings.recencyDays,
          securityIssueRateLimit: settings.securityIssueRateLimit,
          ledgerSource: 'data/intelligence-fabric-task-evals.jsonl',
        },
      });
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect routing policy', {
        error: asErrorLike(err).message,
      });
    }

    // 10. Inspect the architectural guardian so its existence, switches and
    // queue are visible to the operator and to the agent itself.
    try {
      const guardianSettings = loadGuardianSettings(this.projectRoot);
      const guardianInert = guardianIsInert(guardianSettings);
      const queuePath = path.join(this.projectRoot, 'data', 'guardian-findings.json');
      let queuedFindings = 0;
      if (fs.existsSync(queuePath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(queuePath, 'utf8'));
          queuedFindings = Array.isArray(parsed?.findings) ? parsed.findings.length : 0;
        } catch {
          queuedFindings = 0;
        }
      }
      resources.push({
        id: 'guardian.architectural',
        category: 'subsystem',
        readiness: guardianInert ? 'disabled_by_policy' : 'operational',
        summary: summarizeGuardianSettings(guardianSettings),
        missingRequirements: guardianInert
          ? ['Enable with guardian.inspectEnabled / guardian.injectEnabled in zavorth.yml (chat-first, on user request).']
          : [],
        configSchema: {
          type: 'object',
          properties: {
            inspectEnabled: { type: 'boolean', default: false },
            injectEnabled: { type: 'boolean', default: false },
            scorecardCooldownHours: { type: 'integer', minimum: 1, default: 6 },
            findingTtlHours: { type: 'integer', minimum: 1, default: 24 },
            maxFindings: { type: 'integer', minimum: 1, default: 5 },
          },
        },
        sourceFiles: [
          'src/shared/config/guardianGate.ts',
          'src/domain/execution/application/ArchitecturalGuardianService.ts',
        ],
        metadata: {
          queuedFindings,
          queuePath: 'data/guardian-findings.json',
          mirrorsCriticalTo: 'ZavorthSentinelDaemon violations ledger',
        },
      });
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect guardian', {
        error: asErrorLike(err).message,
      });
    }

    // 10.5. Inspect Connectors (Native + Plugin)
    try {
      const projectRoot = this.projectRoot || (zavorthConfig as { projectRoot?: string }).projectRoot || process.cwd();
      const connectorConfig = await loadYamlFile<ConnectorsUserConfig>('config/connectors.yaml', { rootDir: projectRoot }) ?? { connectors: {} };
      const vault = getGlobalUserCredentialVault();
      const registry = new ZavorthTransactionConnectorRegistryService();
      const pluginManager = new ConnectorPluginManager(connectorConfig, vault, registry);
      await pluginManager.initialize();

      for (const connector of pluginManager.listConnectors()) {
        const config = connectorConfig.connectors[connector.id];
        resources.push({
          id: `connector:${connector.id}`,
          category: 'connector',
          readiness: connector.healthy ? 'operational' : 'degraded',
          summary: `${connector.isNative ? 'Native' : 'Plugin'} connector: ${connector.id} (${connector.capabilities.join(', ')})`,
          missingRequirements: connector.healthy ? undefined : ['Health check failed'],
          configSchema: {
            type: 'object',
            properties: {
              enabled: { type: 'boolean', description: `Enable or disable connector ${connector.id}` },
              priority: { type: 'number', description: 'Priority for routing (lower = higher preference)' },
              allowedActions: { type: 'array', items: { type: 'string' }, description: 'Allowed action kinds' },
              allowedContexts: { type: 'array', items: { type: 'string' }, description: 'Allowed contexts (e.g., BR, US)' },
            },
          },
          metadata: {
            isNative: connector.isNative,
            nativeConnectorId: connector.nativeConnectorId,
            capabilities: connector.capabilities,
            priority: typeof config?.priority === 'string' ? parseInt(String(config.priority), 10) : config?.priority,
            allowedContexts: config?.allowedContexts,
            railType: connector.isNative ? connector.nativeConnectorId : undefined,
          },
        });
      }
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect connectors', {
        error: asErrorLike(err).message,
      });
    }

    // 11. Inspect the decision causality timeline (recording is inert memory;
    // notices are opt-in, like every other guidance switch).
    try {
      const causalitySettings = loadCausalitySettings(this.projectRoot);
      const causalityInert = causalityIsInert(causalitySettings);
      const noticePath = path.join(this.projectRoot, 'data', 'causal-notices.json');
      let pendingNotices = 0;
      if (fs.existsSync(noticePath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(noticePath, 'utf8'));
          pendingNotices = Array.isArray(parsed?.notices) ? parsed.notices.length : 0;
        } catch {
          pendingNotices = 0;
        }
      }
      resources.push({
        id: 'causality.decision-timeline',
        category: 'subsystem',
        readiness: causalityInert ? 'disabled_by_policy' : causalitySettings.notifyEnabled ? 'operational' : 'partial_stub',
        summary: summarizeCausalitySettings(causalitySettings),
        missingRequirements: causalitySettings.notifyEnabled
          ? []
          : ['Enable notices with causality.notifyEnabled in zavorth.yml (chat-first, on user request).'],
        configSchema: {
          type: 'object',
          properties: {
            recordEnabled: { type: 'boolean', default: true },
            notifyEnabled: { type: 'boolean', default: false },
            minRiskLevel: { type: 'string', enum: ['low', 'medium', 'high'], default: 'medium' },
            noticeTtlHours: { type: 'integer', minimum: 1, default: 24 },
            maxNotices: { type: 'integer', minimum: 1, default: 5 },
          },
        },
        sourceFiles: [
          'src/shared/config/causalityGate.ts',
          'src/domain/memory/application/DecisionCausalityService.ts',
        ],
        metadata: {
          pendingNotices,
          noticePath: 'data/causal-notices.json',
          graphStorage: '.zavorth/memory',
        },
      });
    } catch (err: unknown) {
      logger.warn('[SystemIntrospectionService] Failed to introspect causality', {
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
            } catch {
              // Keep the zero-value metadata when the file cannot be inspected.
            }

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

  public getIntrospectionDigest(resources: readonly IIntrospectableResource[]): SystemIntrospectionDigest {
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
      const scopeId = String(zavorthConfig.llmProvider || 'global').trim().toLowerCase() || 'global';
      const routeTable = this.taskRouteStore.load(scopeId);
      for (const [taskKey, binding] of Object.entries(routeTable.routes || {})) {
        activeRoutes.push({
          taskKey,
          provider: binding.provider,
          model: binding.model,
        });
      }
    } catch {
      // Use the empty route list when the configured route store cannot be read.
    }

    let activeGrantsCount = 0;
    try {
      activeGrantsCount = GrantVaultSqliteStore.getDefaultStore().listActiveGrants().length;
    } catch {
      // Use the empty route list when the configured route store cannot be read.
    }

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

  public async introspect(filter?: SystemIntrospectionFilter): Promise<SystemIntrospectionView> {
    let resources = await this.collectAllResources();

    if (filter?.category) {
      if (filter.category === 'mod' || filter.category === 'mod_plugin') {
        resources = resources.filter((r) => r.category === 'mod' || r.category === 'mod_plugin');
      } else {
        resources = resources.filter((r) => r.category === filter.category);
      }
    }
    if (filter?.targetId) {
      resources = resources.filter((r) => r.id === filter.targetId);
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

    const posture = 'balanced';
    let grantsCount = 0;
    let leasesCount = 0;
    try {
      const grantStore = GrantVaultSqliteStore.getDefaultStore();
      grantsCount = grantStore.listActiveGrants().length;
      leasesCount = grantStore.listActiveLeases().length;
    } catch {
      // Use the empty route list when the configured route store cannot be read.
    }

    const policy = this.pathPolicy.load();

    return {
      digest: this.getIntrospectionDigest(resources),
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
