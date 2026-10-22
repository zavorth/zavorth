import { config } from '../config/index.js';
import { CoreOrchestrator } from '../core/CoreOrchestrator.js';
import { ToolRuntimeDecisionPort } from '../domain/governance/infrastructure/approvals/ports/ToolRuntimeDecisionPort.js';
import { AgentRunDecisionPort } from '../domain/governance/infrastructure/approvals/ports/AgentRunDecisionPort.js';
import type { CentralChannelRuntimeContract } from '../runtime/channel-core/CentralChannelRuntimeContract.js';
import type { IChannelGatewayAdapter } from '../runtime/channel-core/ChannelGatewayAdapterContract.js';
import type { BroadcastCapableGateway } from '../domain/channels/application/services/ZavorthChannelActionService.js';
import { buildRuntimeChannelAdapters } from '../domain/channels/infrastructure/gateway/GatewayRuntimeChannelAdapters.js';
import {
  MemoryWriteWorker,
  registerSharedMemoryWriteWorker,
} from '../domain/memory/application/services/MemoryWriteWorker.js';
import { LocalMemoryBackend } from '../domain/memory/infrastructure/persistence/LocalMemoryBackend.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { registerSurfaceRuntimeFactories } from './surfaceRuntimeFactories.js';
import { resolveCanonicalActorUserId } from '../identity/CanonicalActorResolver.js';
import { getChannelPluginRegistry } from '../domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { buildChannelGatewayBootWiring } from '../domain/channels/infrastructure/gateway/channelGatewayBoot.js';
import {
  composeChannelSwapPorts,
  configureChannelPluginHotSwapService,
} from '../domain/channels/infrastructure/gateway/ChannelPluginHotSwapService.js';
import { getSystemLifecycleBus } from '../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import type { IBotGateway, ISurfaceGateway } from '../domain/channels/domain/contracts/IBotGateway.js';
import { logger } from '../logger.js';
import type {
  TaskManagerLike,
  TaskOrchestrationControllerLike,
  WorkflowControllerLike,
  WorkflowRunServiceLike,
  PermissionControllerLike,
  PermissionServiceLike,
} from '../orchestrator/SurfaceRuntime.js';
import type {
  BootstrapFoundation,
  BootstrapSurfaceRuntime,
  SurfaceGatewayKey,
  SurfaceGatewayMap,
} from './bootstrapTypes.js';

/**
 * Compose the surface runtime.
 *
 * Plugin-first: this file holds ZERO imports of concrete channel transports.
 * Surface gateways are composed polymorphically from the channel gateway
 * module registry; the primary bot surface gateway arrives typed exclusively
 * by the agnostic IBotGateway contract.
 */
export function composeSurfaceRuntime(
  foundation: BootstrapFoundation,
  botGateway: IBotGateway,
): BootstrapSurfaceRuntime {
  registerSurfaceRuntimeFactories({ foundation, botGateway: botGateway as never });

  const coreOrchestrator = ServiceRegistry.get(ServiceTokens.CoreOrchestrator);
  const sharedSelfModificationCommandService = ServiceRegistry.get(ServiceTokens.SelfModificationCommandService);
  const sharedSurfaceCommandService = ServiceRegistry.get(ServiceTokens.SharedSurfaceCommandService);
  const sharedSurfaceApi = ServiceRegistry.get(ServiceTokens.InternalSurfaceApiService);
  const sharedGatewayChannelRegistry = ServiceRegistry.get(ServiceTokens.GatewayChannelRegistryService);
  const sharedMemoryService = ServiceRegistry.get(ServiceTokens.MemoryService);
  const actorRegistry = ServiceRegistry.get(ServiceTokens.ActorRegistryService);
  const centralChannelRuntime = ServiceRegistry.get(ServiceTokens.CentralChannelRuntime) as CentralChannelRuntimeContract;
  const actorStore = ServiceRegistry.get(ServiceTokens.ActorSqliteStore);
  ServiceRegistry.attachDisposable(ServiceTokens.ActorSqliteStore, () => actorStore.close());

  foundation.agentGateway.attachSelfModificationService(sharedSelfModificationCommandService);
  const surfaceDecisionSpine = ServiceRegistry.has(ServiceTokens.OperatorSurfaceDecisionSpine)
    ? ServiceRegistry.get(ServiceTokens.OperatorSurfaceDecisionSpine)
    : botGateway.getSurfaceDecisionSpine();
  surfaceDecisionSpine.registerDecisionPort(
    'tool-runtime',
    new ToolRuntimeDecisionPort(botGateway.getEchoApprovalController() as never),
  );
  surfaceDecisionSpine.registerDecisionPort(
    'agent-run',
    new AgentRunDecisionPort(surfaceDecisionSpine.getGatewayPort() as never),
  );

  if (ServiceRegistry.has(ServiceTokens.OperatorWebControlService)) {
    ServiceRegistry.get(ServiceTokens.OperatorWebControlService).attachChatRuntime({
      permissionService: (ServiceRegistry.has(ServiceTokens.OperatorSurfacePermissionService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService)
        : botGateway.getPermissionService()) as unknown as PermissionServiceLike,
      taskManager: foundation.taskManager as unknown as TaskManagerLike,
      workflowRunService: ServiceRegistry.has(ServiceTokens.OperatorWorkflowRunService)
        ? ServiceRegistry.get(ServiceTokens.OperatorWorkflowRunService) as unknown as WorkflowRunServiceLike
        : undefined,
      parser: botGateway.getParser() as never,
      taskOrchestrationController: botGateway.getTaskOrchestrationController() as unknown as TaskOrchestrationControllerLike,
      permissionController: botGateway.getPermissionController() as unknown as PermissionControllerLike,
      workflowController: botGateway.getWorkflowController() as unknown as WorkflowControllerLike,
      surfaceTaskDispatcher: (ServiceRegistry.has(ServiceTokens.OperatorSurfaceTaskDispatchService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfaceTaskDispatchService)
        : botGateway.getSurfaceTaskDispatcher()) as never,
      legacyUnifiedGateway: foundation.legacyUnifiedGateway || null,
      echoOutputStage: (ServiceRegistry.has(ServiceTokens.OperatorSurfaceEchoOutputStageService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfaceEchoOutputStageService)
        : botGateway.getEchoOutputStage()) as never,
      hostIdentityService: (ServiceRegistry.has(ServiceTokens.OperatorSurfaceHostIdentityService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfaceHostIdentityService)
        : botGateway.getHostIdentityService()) as never,
      webUserId: resolveCanonicalActorUserId(),
    });
  }

  botGateway.attachSharedSurfaceCommandService(sharedSurfaceApi);
  coreOrchestrator.attachSurfaceTaskDispatcher(botGateway.getSurfaceTaskDispatcher() as never);
  coreOrchestrator.attachSharedSurfaceCommandService(sharedSurfaceApi);
  coreOrchestrator.attachAgentGateway(foundation.agentGateway);
  // Zero privileges: every channel (telegram included) registers through the
  // polymorphic gateway map below - no per-name registrations remain.

  if (foundation.contextEngine) {
    coreOrchestrator.attachContextEngine(foundation.contextEngine);
  }
  if (foundation.legacyUnifiedGateway) {
    coreOrchestrator.attachLegacyUnifiedGatewayAdapter(foundation.legacyUnifiedGateway);
  }
  coreOrchestrator.attachEchoOutputStage(botGateway.getEchoOutputStage() as never);
  botGateway.attachCoreOrchestrator(coreOrchestrator);

  if (foundation.episodicMemoryBridge) {
    foundation.episodicMemoryBridge.attach(sharedMemoryService);
    const memoryWriteWorker = new MemoryWriteWorker(new LocalMemoryBackend(sharedMemoryService));
    foundation.episodicMemoryBridge.attachBackgroundWriter(memoryWriteWorker);
    registerSharedMemoryWriteWorker(memoryWriteWorker);
  }

  if (Array.isArray(config.allowedUserIds)) {
    for (const ownerRef of config.allowedUserIds) {
      if (ownerRef) {
        actorRegistry.registerOwner({
          surface: 'telegram',
          platformActorRef: String(ownerRef),
        });
      }
    }
  }

  const gateways = buildSurfaceGateways(coreOrchestrator, foundation);

  if (typeof centralChannelRuntime.registerChannelAdapter === 'function') {
    for (const gatewayKey of Object.keys(gateways) as SurfaceGatewayKey[]) {
      const gw = gateways[gatewayKey];
      if (gw && 'attachCentralChannelRuntime' in gw && typeof (gw as { attachCentralChannelRuntime?: unknown }).attachCentralChannelRuntime === 'function') {
        centralChannelRuntime.registerChannelAdapter(gw as unknown as IChannelGatewayAdapter);
      }
    }
  }

  const adapterCount = typeof centralChannelRuntime.listChannelAdapters === 'function'
    ? centralChannelRuntime.listChannelAdapters().length
    : 0;

  foundation.logRepo.log(
    'info',
    'Bootstrap',
    `CentralChannelRuntime attached symmetrically to ${adapterCount} registered channel adapters.`,
  );

  const sharedChannelBroadcastGateways: Partial<Record<string, BroadcastCapableGateway>> =
    { ...gateways } as unknown as Partial<Record<string, BroadcastCapableGateway>>;

  if (ServiceRegistry.has(ServiceTokens.OperatorChannelActionService)) {
    // Zero privileges: the primary control-surface gateway is attached under
    // the PRIMARY plugin id resolved from the declarative catalog — no
    // channel name is written here.
    const primarySurfaceId = getChannelPluginRegistry().getPrimarySurfaceId();
    if (!primarySurfaceId) {
      throw new Error('Primary channel plugin unresolved: the declarative catalog must be loaded before composing the surface runtime.');
    }
    ServiceRegistry.get(ServiceTokens.OperatorChannelActionService)
      .attachBroadcastGateway(primarySurfaceId, botGateway as never);
  }

  sharedSurfaceCommandService.attachChannelBroadcastGateways(sharedChannelBroadcastGateways);
  botGateway.attachChannelBroadcastGateways(sharedChannelBroadcastGateways as Record<string, unknown>);
  // P8/S2 migration note: this ingress selection is per-channel policy that
  // moves INTO each plugin's own wiring when transports migrate to the
  // manifest form. It is the last channel-name map in this composition.
  botGateway.attachChannelIngressGateways({
    whatsapp: gateways.whatsapp,
    instagram: gateways.instagram,
    slack: gateways.slack,
    teams: gateways.teams,
  } as Record<string, unknown>);

  for (const gatewayKey of Object.keys(gateways) as SurfaceGatewayKey[]) {
    coreOrchestrator.registerGateway(gatewayKey as never, gateways[gatewayKey] as never);
  }

  sharedGatewayChannelRegistry.setRuntimeAdapters(buildRuntimeChannelAdapters({ ...gateways }, true));

  // P8/S4: the runtime hot-swap service — enable/disable/reload a channel
  // plugin WITHOUT restarting the agent. Composed from the SAME wiring the
  // boot uses (zero second lifecycle path); state publications ride the
  // shared lifecycle bus exactly like the boot's own channel starts.
  configureChannelPluginHotSwapService(composeChannelSwapPorts({
    wiring: gateways as unknown as Parameters<typeof buildChannelGatewayBootWiring>[0],
    publishState: (publication) => {
      void getSystemLifecycleBus().publish('capability:state', publication);
    },
  }));

  foundation.logRepo.log(
    'info',
    'Bootstrap',
    `CoreOrchestrator ready with registered gateways: ${coreOrchestrator.getRegisteredPlatforms().join(', ')}`,
  );

  return {
    botGateway,
    coreOrchestrator,
    sharedSurfaceCommandService,
    sharedGatewayChannelRegistry,
    gateways,
    centralChannelRuntime,
  };
}

/**
 * Compose surface gateways polymorphically with ZERO privileges: every
 * ENABLED plugin in the declarative catalog that declares a surface factory
 * contributes exactly the same way - no channel is named here. The catalog is
 * mandatory: composing without a loaded activation state fails closed.
 */
function buildSurfaceGateways(
  coreOrchestrator: CoreOrchestrator,
  foundation: BootstrapFoundation,
): SurfaceGatewayMap {
  const registry = getChannelPluginRegistry();
  if (!registry.getCatalog()) {
    throw new Error(
      'Channel plugin catalog not loaded: the declarative catalog is the single activation source and must be loaded before composing surface gateways.',
    );
  }
  const gateways: SurfaceGatewayMap = {};
  for (const registration of registry.listChannelPlugins()) {
    if (!registration.enabled || !registration.hasSurfaceGateway) {
      continue;
    }
    try {
      gateways[registration.id] = registration.module.createSurfaceGateway!({ coreOrchestrator, foundation }) as IBotGateway | ISurfaceGateway;
    } catch (error: unknown) {
      logger.warn(`[Bootstrap] surface gateway construction failed for "${registration.id}"; continuing without it.`, error);
    }
  }
  return gateways;
}
