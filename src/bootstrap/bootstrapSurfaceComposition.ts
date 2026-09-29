import path from 'node:path';
import { config } from '../config/index.js';
import { CoreOrchestrator } from '../core/CoreOrchestrator.js';
import { InternalSurfaceApiService } from '../api/internal/InternalSurfaceApiService.js';
import { WorkspaceOperationalMemoryService } from '../runtime/context/WorkspaceOperationalMemoryService.js';
import { ZavorthSessionToolsService } from '../runtime/sessions/ZavorthSessionToolsService.js';
import { GatewaySessionReadModelService } from '../runtime/sessions/GatewaySessionReadModelService.js';
import { GatewaySessionService } from '../runtime/sessions/GatewaySessionService.js';
import { GatewaySessionStoreService } from '../runtime/sessions/GatewaySessionStoreService.js';
import { GatewaySessionToolsService } from '../runtime/sessions/GatewaySessionToolsService.js';
import type { BotGateway } from '../gateways/channels/telegram/BotGateway.js';
import { DiscordGateway, DiscordBridgeGateway } from '../gateways/channels/discord/index.js';
import { WhatsAppGateway } from '../gateways/channels/whatsapp/index.js';
import { InstagramGateway } from '../gateways/channels/instagram/index.js';
import { SlackGateway } from '../gateways/channels/slack/index.js';
import { SignalGateway } from '../gateways/channels/signal/index.js';
import { IMessageGateway } from '../gateways/channels/imessage/index.js';
import { TeamsGateway } from '../gateways/channels/teams/index.js';
import { EmailGateway } from '../gateways/channels/email/index.js';
import { ZavorthGatewayService } from '../services/ZavorthGatewayService.js';
import { ToolRuntimeDecisionPort } from '../services/approvals/ports/ToolRuntimeDecisionPort.js';
import { AgentRunDecisionPort } from '../services/approvals/ports/AgentRunDecisionPort.js';
import { CentralChannelRuntimeService } from '../runtime/channel-core/CentralChannelRuntimeService.js';
import type { CentralChannelRuntimeContract } from '../runtime/channel-core/CentralChannelRuntimeContract.js';
import type { IChannelGatewayAdapter } from '../runtime/channel-core/ChannelGatewayAdapterContract.js';
import type { MessageChannel } from '../contracts/PlatformContract.js';
import { ActorSqliteStore } from '../infrastructure/actors/ActorSqliteStore.js';
import {
  ActorRegistryService,
  ActorAccessService,
  TriggerPolicyService,
  CouponService,
  ActorAuditService,
  ActorCommandDispatcher,
} from '../application/actors/index.js';

import { GoalLoopStatusProjectionService } from '../services/GoalLoopStatusProjectionService.js';
import type { BroadcastCapableGateway } from '../services/ZavorthChannelActionService.js';
import { ZavorthMemoryPlaneService } from '../services/ZavorthMemoryPlaneService.js';
import { ZavorthSessionPlaneService } from '../services/ZavorthSessionPlaneService.js';
import { ZavorthToolSurfaceService } from '../services/ZavorthToolSurfaceService.js';
import { DiscordSurfacePolicyService } from '../services/DiscordSurfacePolicyService.js';
import { GatewayChannelRegistryService } from '../services/GatewayChannelRegistryService.js';
import { GatewayChannelRouterService } from '../services/GatewayChannelRouterService.js';
import { buildRuntimeChannelAdapters } from '../services/GatewayRuntimeChannelAdapters.js';
import { MemoryService } from '../services/MemoryService.js';
import { LocalMemoryBackend } from '../services/memory/LocalMemoryBackend.js';
import {
  MemoryWriteWorker,
  registerSharedMemoryWriteWorker,
} from '../services/memory/MemoryWriteWorker.js';
import { RuntimeDiagnosticsService } from '../services/RuntimeDiagnosticsService.js';
import { SelfModificationCommandService } from '../services/SelfModificationCommandService.js';
import { SharedSurfaceCommandService } from '../services/SharedSurfaceCommandService.js';
import type {
  BootstrapFoundation,
  BootstrapSurfaceRuntime,
  SurfaceGatewayKey,
  SurfaceGatewayMap,
} from './bootstrapTypes.js';
import { registerSurfaceRuntimeServices } from './registerSurfaceRuntimeServices.js';
import type { SharedSurfaceCommandServiceDeps } from '../domain/surface/presentation/shared-surface/factory/SharedSurfaceCommandServiceFactory.js';

export function composeSurfaceRuntime(
  foundation: BootstrapFoundation,
  botGateway: BotGateway,
): BootstrapSurfaceRuntime {
  const discordSurfacePolicyService = new DiscordSurfacePolicyService();
  const coreOrchestrator = new CoreOrchestrator(foundation.logRepo, discordSurfacePolicyService);
  const sharedRuntimeDiagnostics = new RuntimeDiagnosticsService(foundation.taskManager, foundation.logRepo);
  const sharedGatewaySessionStore = new GatewaySessionStoreService();
  const sharedGatewaySessionService = new GatewaySessionService({
    taskManager: foundation.taskManager,
    permissionService: botGateway.getPermissionService(),
  });
  const sharedGatewaySessionReadModel = new GatewaySessionReadModelService(sharedGatewaySessionService, {
    sessionStoreService: sharedGatewaySessionStore,
  });
  const sharedGatewayChannelRegistry = new GatewayChannelRegistryService({
    hasDispatcher: true,
    canSpawnWeb: false,
  });
  const sharedGatewayChannelRouter = new GatewayChannelRouterService({
    sessionStoreService: sharedGatewaySessionStore,
    sessionReadModelService: sharedGatewaySessionReadModel,
    channelRegistryService: sharedGatewayChannelRegistry,
    surfaceTaskDispatcher: botGateway.getSurfaceTaskDispatcher(),
  });
  const sharedMemoryService = new MemoryService();
  const sharedGatewaySessionTools = new GatewaySessionToolsService(sharedGatewaySessionService, {
    sessionStoreService: sharedGatewaySessionStore,
    sessionReadModelService: sharedGatewaySessionReadModel,
    channelRouterService: sharedGatewayChannelRouter,
  });
  const sharedSessionToolsService = new ZavorthSessionToolsService({
    taskManager: foundation.taskManager,
    gatewaySessionReadModelService: sharedGatewaySessionReadModel,
  });
  const sharedSessionPlaneService = new ZavorthSessionPlaneService({
    sessionToolsService: sharedSessionToolsService,
    gatewaySessionToolsService: sharedGatewaySessionTools,
    sessionStoreService: sharedGatewaySessionStore,
    channelRegistryService: sharedGatewayChannelRegistry,
  });
  const sharedMemoryPlaneService = new ZavorthMemoryPlaneService({
    gatewaySessionReadModelService: sharedGatewaySessionReadModel,
    memoryService: sharedMemoryService,
    trustLedgerPersistencePath: path.join(config.dataDir, 'memory', 'trust-ledger.json'),
    workspaceOperationalMemoryService: new WorkspaceOperationalMemoryService(
      foundation.taskManager,
      botGateway.getPermissionService(),
    ),
  });
  const sharedToolSurfaceService = new ZavorthToolSurfaceService({
    sessionToolsService: sharedSessionToolsService,
    runtimeToolCatalogService: foundation.runtimeToolCatalogService,
  });
  const sharedGatewayService = new ZavorthGatewayService({
    memoryPlaneService: sharedMemoryPlaneService,
    sessionToolsService: sharedSessionToolsService,
    toolSurfaceService: sharedToolSurfaceService,
    goalLoopStatusService: new GoalLoopStatusProjectionService({
      taskStorePath: `${config.runtimeDir}/task-plane.json`,
      goalStorePath: `${config.runtimeDir}/goal-plane.json`,
      stateDbPath: config.dbPath,
      daemonId: 'bootstrap-goal-loop-daemon',
      daemonEnabled: config.goalLoopDaemonEnabled,
      intervalMs: config.goalLoopDaemonIntervalMs,
      leaseMs: config.goalLoopDaemonLeaseMs,
      staleAfterMs: config.goalLoopDaemonStaleAfterMs,
    }),
  });
  const sharedSelfModificationCommandService = new SelfModificationCommandService();
  foundation.agentGateway.attachSelfModificationService(sharedSelfModificationCommandService);
  const surfaceDecisionSpine = botGateway.getSurfaceDecisionSpine();
  surfaceDecisionSpine.registerDecisionPort(
    'tool-runtime',
    new ToolRuntimeDecisionPort(botGateway.getEchoApprovalController()),
  );
  surfaceDecisionSpine.registerDecisionPort(
    'agent-run',
    new AgentRunDecisionPort(surfaceDecisionSpine.getGatewayPort()),
  );
  const sharedSurfaceCommandService = new SharedSurfaceCommandService({
    runtimeDiagnostics: sharedRuntimeDiagnostics,
    taskManager: foundation.taskManager as unknown as SharedSurfaceCommandServiceDeps['taskManager'],
    memoryPlaneService: sharedMemoryPlaneService,
    sessionPlaneService: sharedSessionPlaneService,
    toolSurfaceService: sharedToolSurfaceService,
    gatewayService: sharedGatewayService,
    discordSurfacePolicyService,
    permissionService: botGateway.getPermissionService(),
    taskApprovalController: botGateway.getPermissionController() as unknown as SharedSurfaceCommandServiceDeps['taskApprovalController'],
    taskExecutionController: botGateway.getExecutionController() as unknown as SharedSurfaceCommandServiceDeps['taskExecutionController'],
    surfaceTaskDispatcher: botGateway.getSurfaceTaskDispatcher(),
    selfModificationCommandService: sharedSelfModificationCommandService,
    formatPermissionCreatedMessage: botGateway.formatPermissionCreatedMessage.bind(botGateway) as unknown as SharedSurfaceCommandServiceDeps['formatPermissionCreatedMessage'],
    buildPermissionKeyboard: botGateway.buildPermissionKeyboard.bind(botGateway) as unknown as SharedSurfaceCommandServiceDeps['buildPermissionKeyboard'],
    workflowController: botGateway.getWorkflowController() as unknown as SharedSurfaceCommandServiceDeps['workflowController'],
    opsController: botGateway.getOpsController(),
    surfaceDecisionSpine,
  });
  const sharedSurfaceApi = new InternalSurfaceApiService({
    commandService: sharedSurfaceCommandService,
  });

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

  const actorStore = new ActorSqliteStore();
  const actorRegistry = new ActorRegistryService(actorStore);
  const actorAccessService = new ActorAccessService(actorRegistry, actorStore);
  const triggerPolicyService = new TriggerPolicyService();
  const couponService = new CouponService(actorStore, actorRegistry);
  const actorAuditService = new ActorAuditService(actorStore);
  const actorCommandDispatcher = new ActorCommandDispatcher(
    actorRegistry,
    couponService,
    actorStore,
    actorAuditService,
  );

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

  const centralChannelRuntime: CentralChannelRuntimeContract = new CentralChannelRuntimeService({
    actorRegistry,
    actorAccessService,
    triggerPolicyService,
    actorCommandDispatcher,
    orchestrator: {
      processMessage: async (context) => {
        let replyText = '';
        await coreOrchestrator.processMessage({
          platform: (context.channelId || 'cli') as MessageChannel,
          userId: context.userId,
          chatId: context.sessionId,
          isGroup: false,
          rawText: context.text,
          reply: async (text: string) => {
            replyText = text;
          },
          editMessage: async () => {},
        });
        return { text: replyText || 'Message processed.' };
      },
    },
    decisionSpine: {
      resolveApproval: async (intent) => {
        if (!intent.requiresApproval) {
          return {
            approved: true,
            reason: 'Approved by policy (no approval required).',
          };
        }
        const claimingType = surfaceDecisionSpine.findClaimingType(intent.intentId);
        if (claimingType) {
          return {
            approved: true,
            reason: `Dispatched to surface decision spine for ${claimingType}.`,
          };
        }
        return {
          approved: false,
          reason: 'Approval required by channel policy.',
        };
      },
    },
  });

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

  registerSurfaceRuntimeServices({
    botGateway,
    coreOrchestrator,
    discordSurfacePolicyService,
    runtimeDiagnosticsService: sharedRuntimeDiagnostics,
    gatewaySessionStoreService: sharedGatewaySessionStore,
    gatewaySessionService: sharedGatewaySessionService,
    gatewaySessionReadModelService: sharedGatewaySessionReadModel,
    gatewaySessionToolsService: sharedGatewaySessionTools,
    sessionToolsService: sharedSessionToolsService,
    gatewayChannelRegistryService: sharedGatewayChannelRegistry,
    gatewayChannelRouterService: sharedGatewayChannelRouter,
    memoryService: sharedMemoryService,
    sessionPlaneService: sharedSessionPlaneService,
    memoryPlaneService: sharedMemoryPlaneService,
    toolSurfaceService: sharedToolSurfaceService,
    gatewayService: sharedGatewayService,
    selfModificationCommandService: sharedSelfModificationCommandService,
    sharedSurfaceCommandService,
    internalSurfaceApiService: sharedSurfaceApi,
    actorSqliteStore: actorStore,
    actorRegistryService: actorRegistry,
    actorAccessService,
    triggerPolicyService,
    couponService,
    actorAuditService,
    actorCommandDispatcher,
    centralChannelRuntime,
  });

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
      ? new DiscordGateway(coreOrchestrator)
      : new DiscordBridgeGateway({
          broker: coreOrchestrator,
          agentGateway: foundation.agentGateway,
          logRepo: foundation.logRepo,
        }),
    whatsapp: new WhatsAppGateway(coreOrchestrator),
    instagram: new InstagramGateway(coreOrchestrator),
    slack: new SlackGateway(coreOrchestrator),
    signal: new SignalGateway(coreOrchestrator),
    imessage: new IMessageGateway(coreOrchestrator),
    teams: new TeamsGateway(coreOrchestrator),
    email: new EmailGateway(coreOrchestrator),
  };
}
