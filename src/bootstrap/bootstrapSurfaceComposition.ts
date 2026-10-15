import { config } from '../config/index.js';
import { CoreOrchestrator } from '../core/CoreOrchestrator.js';
import type { BotGateway } from '../domain/channels/infrastructure/transports/telegram/BotGateway.js';
import { DiscordBridgeGateway } from '../domain/channels/infrastructure/transports/discord/index.js';
import { WhatsAppChannelGateway } from './whatsappChannelWiring.js';
import { InstagramGateway } from '../gateways/channels/instagram/index.js';
import { SlackChannelGateway } from './slackChannelWiring.js';
import { DiscordChannelGateway } from './discordChannelWiring.js';
import { SignalGateway } from '../gateways/channels/signal/index.js';
import { IMessageGateway } from '../gateways/channels/imessage/index.js';
import { TeamsGateway } from '../gateways/channels/teams/index.js';
import { EmailGateway } from '../gateways/channels/email/index.js';
import { ToolRuntimeDecisionPort } from '../domain/channels/infrastructure/telegram/ports/ToolRuntimeDecisionPort.js';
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
import type {
  TaskManagerLike,
  TaskOrchestrationControllerLike,
  WorkflowControllerLike,
  WorkflowRunServiceLike,
  PermissionControllerLike,
} from '../orchestrator/SurfaceRuntime.js';
import type {
  BootstrapFoundation,
  BootstrapSurfaceRuntime,
  SurfaceGatewayKey,
  SurfaceGatewayMap,
} from './bootstrapTypes.js';

export function composeSurfaceRuntime(
  foundation: BootstrapFoundation,
  botGateway: BotGateway,
): BootstrapSurfaceRuntime {
  registerSurfaceRuntimeFactories({ foundation, botGateway });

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
    new ToolRuntimeDecisionPort(botGateway.getEchoApprovalController()),
  );
  surfaceDecisionSpine.registerDecisionPort(
    'agent-run',
    new AgentRunDecisionPort(surfaceDecisionSpine.getGatewayPort()),
  );

  if (ServiceRegistry.has(ServiceTokens.OperatorWebControlService)) {
    ServiceRegistry.get(ServiceTokens.OperatorWebControlService).attachChatRuntime({
      permissionService: ServiceRegistry.has(ServiceTokens.OperatorSurfacePermissionService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService)
        : botGateway.getPermissionService(),
      taskManager: foundation.taskManager as unknown as TaskManagerLike,
      workflowRunService: ServiceRegistry.has(ServiceTokens.OperatorWorkflowRunService)
        ? ServiceRegistry.get(ServiceTokens.OperatorWorkflowRunService) as unknown as WorkflowRunServiceLike
        : undefined,
      parser: botGateway.getParser(),
      taskOrchestrationController: botGateway.getTaskOrchestrationController() as unknown as TaskOrchestrationControllerLike,
      permissionController: botGateway.getPermissionController() as unknown as PermissionControllerLike,
      workflowController: botGateway.getWorkflowController() as unknown as WorkflowControllerLike,
      surfaceTaskDispatcher: ServiceRegistry.has(ServiceTokens.OperatorSurfaceTaskDispatchService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfaceTaskDispatchService)
        : botGateway.getSurfaceTaskDispatcher(),
      legacyUnifiedGateway: foundation.legacyUnifiedGateway || null,
      echoOutputStage: ServiceRegistry.has(ServiceTokens.OperatorSurfaceEchoOutputStageService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfaceEchoOutputStageService)
        : botGateway.getEchoOutputStage(),
      hostIdentityService: ServiceRegistry.has(ServiceTokens.OperatorSurfaceHostIdentityService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfaceHostIdentityService)
        : botGateway.getHostIdentityService(),
      webUserId: resolveCanonicalActorUserId(),
    });
  }

  botGateway.attachSharedSurfaceCommandService(sharedSurfaceApi);
  coreOrchestrator.attachSurfaceTaskDispatcher(botGateway.getSurfaceTaskDispatcher());
  coreOrchestrator.attachSharedSurfaceCommandService(sharedSurfaceApi);
  coreOrchestrator.attachAgentGateway(foundation.agentGateway);
  coreOrchestrator.registerGateway('telegram', botGateway);

  if (foundation.contextEngine) {
    coreOrchestrator.attachContextEngine(foundation.contextEngine);
  }
  if (foundation.legacyUnifiedGateway) {
    coreOrchestrator.attachLegacyUnifiedGatewayAdapter(foundation.legacyUnifiedGateway);
  }
  coreOrchestrator.attachEchoOutputStage(botGateway.getEchoOutputStage());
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

  const gateways = buildSurfaceGateways(coreOrchestrator, foundation, botGateway);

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

  const sharedChannelBroadcastGateways: Partial<Record<string, BroadcastCapableGateway>> = { ...gateways } as Partial<Record<string, BroadcastCapableGateway>>;

  if (ServiceRegistry.has(ServiceTokens.OperatorChannelActionService)) {
    ServiceRegistry.get(ServiceTokens.OperatorChannelActionService)
      .attachBroadcastGateway('telegram', botGateway);
  }

  sharedSurfaceCommandService.attachChannelBroadcastGateways(sharedChannelBroadcastGateways);
  botGateway.attachChannelBroadcastGateways(sharedChannelBroadcastGateways);
  botGateway.attachChannelIngressGateways({
    whatsapp: gateways.whatsapp,
    instagram: gateways.instagram,
    slack: gateways.slack,
    teams: gateways.teams,
  });

  for (const gatewayKey of Object.keys(gateways) as SurfaceGatewayKey[]) {
    coreOrchestrator.registerGateway(gatewayKey, gateways[gatewayKey]);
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

function buildSurfaceGateways(
  coreOrchestrator: CoreOrchestrator,
  foundation: BootstrapFoundation,
  botGateway: BotGateway,
): SurfaceGatewayMap {
  return {
    telegram: botGateway,
    discord: config.discordBotToken
      ? new DiscordChannelGateway(coreOrchestrator)
      : new DiscordBridgeGateway({
          broker: coreOrchestrator,
          agentGateway: foundation.agentGateway,
          logRepo: foundation.logRepo,
        }),
    whatsapp: new WhatsAppChannelGateway(coreOrchestrator),
    instagram: new InstagramGateway(coreOrchestrator),
    slack: new SlackChannelGateway(coreOrchestrator),
    signal: new SignalGateway(coreOrchestrator),
    imessage: new IMessageGateway(coreOrchestrator),
    teams: new TeamsGateway(coreOrchestrator),
    email: new EmailGateway(coreOrchestrator),
  };
}
