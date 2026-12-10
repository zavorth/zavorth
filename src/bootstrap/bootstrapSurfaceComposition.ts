import { config } from '../shared/config/index.js';
import { CoreOrchestrator } from '../shared/runtime/core/CoreOrchestrator.js';
import { ToolRuntimeDecisionPort } from '../domain/channels/infrastructure/telegram/ports/ToolRuntimeDecisionPort.js';
import { AgentRunDecisionPort } from '../domain/governance/infrastructure/approvals/ports/AgentRunDecisionPort.js';
import type { CentralChannelRuntimeContract } from '../domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import type { IChannelGatewayAdapter } from '../domain/channels/infrastructure/channel-core/ChannelGatewayAdapterContract.js';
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
import { runtimeMemoryScope } from './memoryScopeComposition.js';
import { resolveCanonicalActorUserId } from '../domain/actors/CanonicalActorResolver.js';
import { getChannelPluginRegistry } from '../domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import type { IBotGateway, ISurfaceGateway } from '../domain/channels/domain/contracts/IBotGateway.js';
import { logger } from '../logger.js';
import type {
  TaskManagerLike,
  TaskOrchestrationControllerLike,
  WorkflowControllerLike,
  WorkflowRunServiceLike,
  PermissionControllerLike,
  PermissionServiceLike,
} from '../domain/execution/orchestrator/SurfaceRuntime.js';
import type {
  BootstrapFoundation,
  BootstrapSurfaceRuntime,
  SurfaceGatewayKey,
  SurfaceGatewayMap,
} from './bootstrapTypes.js';
import { CHANNEL_IDS } from '../domain/channels/catalog/ChannelIdentifiers.js';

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
  if (
    ServiceRegistry.has(ServiceTokens.DecisionService)
    && 'attachDecisionService' in surfaceDecisionSpine
    && typeof (surfaceDecisionSpine as { attachDecisionService?: unknown }).attachDecisionService === 'function'
  ) {
    (surfaceDecisionSpine as { attachDecisionService: (s: unknown) => void }).attachDecisionService(
      ServiceRegistry.get(ServiceTokens.DecisionService),
    );
  }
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
      unifiedGateway: foundation.unifiedGateway || null,
      outputStage: (ServiceRegistry.has(ServiceTokens.OperatorSurfaceOutputStageService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfaceOutputStageService)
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
  if (foundation.unifiedGateway) {
    coreOrchestrator.attachUnifiedGatewayAdapter(foundation.unifiedGateway);
  }
  coreOrchestrator.attachEchoOutputStage(botGateway.getEchoOutputStage() as never);
  botGateway.attachCoreOrchestrator(coreOrchestrator);

  if (foundation.episodicMemoryBridge) {
    foundation.episodicMemoryBridge.attach(sharedMemoryService, runtimeMemoryScope().relevanceGate);
    const memoryWriteWorker = new MemoryWriteWorker(new LocalMemoryBackend(sharedMemoryService));
    foundation.episodicMemoryBridge.attachBackgroundWriter(memoryWriteWorker);
    registerSharedMemoryWriteWorker(memoryWriteWorker);
  }

  if (Array.isArray(config.allowedUserIds)) {
    for (const ownerRef of config.allowedUserIds) {
      if (ownerRef) {
        actorRegistry.registerOwner({
          surface: CHANNEL_IDS.telegram,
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
    ServiceRegistry.get(ServiceTokens.OperatorChannelActionService)
      .attachBroadcastGateway(CHANNEL_IDS.telegram, botGateway as never);
  }

  sharedSurfaceCommandService.attachChannelBroadcastGateways(sharedChannelBroadcastGateways);
  botGateway.attachChannelBroadcastGateways(sharedChannelBroadcastGateways as Record<string, unknown>);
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
 * channel module that declares a surface factory contributes exactly the
 * same way - telegram included. Deleting any transport folder removes its
 * module from the registry and the map is built from what remains.
 */
function buildSurfaceGateways(
  coreOrchestrator: CoreOrchestrator,
  foundation: BootstrapFoundation,
): SurfaceGatewayMap {
  const gateways: SurfaceGatewayMap = {};
  for (const registration of getChannelPluginRegistry().listChannelPlugins()) {
    const module = registration.module;
    if (!module.createSurfaceGateway) {
      continue;
    }
    try {
      gateways[registration.id] = module.createSurfaceGateway({ coreOrchestrator, foundation }) as IBotGateway | ISurfaceGateway;
    } catch (error: unknown) {
      logger.warn(`[Bootstrap] surface gateway construction failed for "${registration.id}"; continuing without it.`, error);
    }
  }
  return gateways;
}
