import path from 'node:path';
import { config } from '../config/index.js';
import { CoreOrchestrator } from '../core/CoreOrchestrator.js';
import { WorkspaceOperationalMemoryService } from '../runtime/context/WorkspaceOperationalMemoryService.js';
import { ZavorthSessionToolsService } from '../runtime/sessions/ZavorthSessionToolsService.js';
import { GatewaySessionReadModelService } from '../runtime/sessions/GatewaySessionReadModelService.js';
import { GatewaySessionService } from '../runtime/sessions/GatewaySessionService.js';
import { GatewaySessionStoreService } from '../runtime/sessions/GatewaySessionStoreService.js';
import { GatewaySessionToolsService } from '../runtime/sessions/GatewaySessionToolsService.js';
import { ZavorthGatewayService } from '../services/ZavorthGatewayService.js';
import { CentralChannelRuntimeService } from '../runtime/channel-core/CentralChannelRuntimeService.js';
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
import { ZavorthMemoryPlaneService } from '../services/ZavorthMemoryPlaneService.js';
import { ZavorthSessionPlaneService } from '../services/ZavorthSessionPlaneService.js';
import { ZavorthToolSurfaceService } from '../services/ZavorthToolSurfaceService.js';
import { GatewayChannelRegistryService } from '../domain/channels/infrastructure/gateway/GatewayChannelRegistryService.js';
import { GatewayChannelRouterService } from '../domain/channels/infrastructure/gateway/GatewayChannelRouterService.js';
import { MemoryService } from '../domain/memory/infrastructure/persistence/MemoryService.js';
import { RuntimeDiagnosticsService } from '../domain/governance/infrastructure/health/RuntimeDiagnosticsService.js';
import { SelfModificationCommandService } from '../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { resolveSchedulerEngineOnce } from '../domain/execution/infrastructure/composition/SchedulerEngineComposition.js';
import { AutomationHubService } from '../application/automation/AutomationHubService.js';
import { registerSurfaceRuntimeGovernanceFactories } from './surfaceRuntimeGovernanceFactories.js';
import type { PermissionService } from '../domain/security/application/services/PermissionService.js';
import { SharedSurfaceCommandService } from '../services/SharedSurfaceCommandService.js';
import { InternalSurfaceApiService } from '../api/internal/InternalSurfaceApiService.js';
import { ZavorthA2UIService } from '../services/ZavorthA2UIService.js';
import { ChatWidgetStreamingService } from '../domain/surface/application/services/ChatWidgetStreamingService.js';
import { IdleCompactionService } from '../domain/execution/application/services/IdleCompactionService.js';
import { NestedSessionReporter } from '../domain/execution/application/services/NestedSessionReporter.js';
import { PrismTemplateCatalog } from '../domain/surface/infrastructure/templates/PrismTemplateCatalog.js';
import {
  PrismStateService,
  type PrismRuntimeStateBusDispatcher,
} from '../domain/surface/application/services/PrismStateService.js';
import { GenerativeUIReliabilityService } from '../domain/surface/application/services/GenerativeUIReliabilityService.js';
import { UniversalDocumentExtractionAdapter } from '../adapters/documents/UniversalDocumentExtractionAdapter.js';
import { ZavorthRuntimeStateBusService } from '../services/ZavorthRuntimeStateBusService.js';
import type {
  AgentRunRuntimeEventBus,
  AgentRunRuntimeEventType,
} from '../domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { logger } from '../logger.js';
import { ServiceRegistry, type ServiceFactory, type ServiceResolver } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import type { BootstrapFoundation } from './bootstrapTypes.js';
// Compile-time type seam: the surface-runtime factory composition speaks the
// primary gateway's concrete surface (getExecutionController, getOpsController,
// the decision-spine port). Type-only — zero runtime coupling (documented in
// the P8/S2 end-state gate as the bootstrap composition seam).
import type { IBotGateway } from '../domain/channels/domain/contracts/IBotGateway.js';
import type { MessageChannel } from '../contracts/PlatformContract.js';
import type { SharedSurfaceCommandServiceDeps } from '../domain/surface/presentation/shared-surface/factory/SharedSurfaceCommandServiceFactory.js';

export type SurfaceRuntimeFactoryDeps = {
  readonly foundation: BootstrapFoundation;
  readonly botGateway: IBotGateway;
};

import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { ZavorthTransactionModelConsentResolver } from '../domain/governance/infrastructure/transaction/ZavorthTransactionModelConsentResolver.js';
import { ZavorthTransactionModelIntentExtractor } from '../domain/governance/infrastructure/transaction/ZavorthTransactionModelIntentExtractor.js';
import { EngineRegistryService } from '../services/design/EngineRegistryService.js';
import { StaticHtmlRuntime } from '../services/design/StaticHtmlRuntime.js';
import { CanvasPreviewServer } from '../services/CanvasPreviewServer.js';
import { SandboxProcessRuntime } from '../services/design/SandboxProcessRuntime.js';

export function registerSurfaceRuntimeFactories(deps: SurfaceRuntimeFactoryDeps): void {
  const { foundation, botGateway } = deps;

  if (!ServiceRegistry.has(ServiceTokens.BotGateway)) {
    ServiceRegistry.register(ServiceTokens.BotGateway, botGateway);
  }
  registerSurfaceRuntimeGovernanceFactories();
  registerOnce(ServiceTokens.A2UIService, () => new ZavorthA2UIService());
  // Real boot order: the foundation registers the composite bus FIRST, so
  // the pub/sub bus joins it as a CHILD (subscriptions work on the token
  // everyone already holds). Only when no bus exists yet (light boots) does
  // the pub/sub bus become the token itself.
  const pubsubRuntimeEventBus = {
    listeners: new Set<(type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => void | Promise<void>>(),
    emit: async (type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => {
      for (const listener of pubsubRuntimeEventBus.listeners) {
        try {
          await listener(type, payload);
        } catch (err) {
          logger.warn('[AgentRunRuntimeEventBus] Listener invocation error', {
            type,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    },
    subscribe: (listener: (type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => void | Promise<void>) => {
      pubsubRuntimeEventBus.listeners.add(listener);
      return () => pubsubRuntimeEventBus.listeners.delete(listener);
    },
    snapshot: () => ({ listenerCount: pubsubRuntimeEventBus.listeners.size }),
  };
  const existingBus = ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
    ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus) as AgentRunRuntimeEventBus & { addBus?(bus: AgentRunRuntimeEventBus): void }
    : null;
  if (existingBus && typeof existingBus.addBus === 'function') {
    existingBus.addBus(pubsubRuntimeEventBus);
    logger.info('[AgentRunRuntimeEventBus] Pub/sub bus joined the composite as a child - subscriptions are live.');
  } else if (!existingBus) {
    ServiceRegistry.registerOnce(ServiceTokens.AgentRunRuntimeEventBus, () => pubsubRuntimeEventBus);
  }
  ServiceRegistry.registerOnce(ServiceTokens.ZavorthRuntimeStateBusService, () => new ZavorthRuntimeStateBusService());
  ServiceRegistry.registerOnce(ServiceTokens.JitConsentResolver, () => {
    const runtime = getRuntimeCompositionRoot('surface-runtime').getAgentLLMRuntime();
    return new ZavorthTransactionModelConsentResolver(runtime);
  });
  ServiceRegistry.registerOnce(ServiceTokens.JitIntentExtractor, () => {
    const runtime = getRuntimeCompositionRoot('surface-runtime').getAgentLLMRuntime();
    return new ZavorthTransactionModelIntentExtractor(runtime);
  });
  ServiceRegistry.registerOnce(ServiceTokens.EngineRegistry, () => {
    const registry = new EngineRegistryService();
    registry.register({
      manifest: {
        id: 'static-html',
        kind: 'static-html',
        name: 'Static HTML Preview',
        description: 'Serves single-file HTML/CSS/Tailwind designs with SSE hot patches and variant routing.',
        capabilities: ['html', 'css', 'javascript', 'tailwind', 'svg', 'images'],
        costClass: 'free',
        securityLevel: 'in-process',
        requiresUserSetup: false,
      },
      factory: () => new StaticHtmlRuntime(new CanvasPreviewServer()),
    });
    registry.register({
      manifest: {
        id: 'sandbox-process',
        kind: 'sandbox-process',
        name: 'Sandbox Process Runtime',
        description: 'Runs real dev servers in isolated sandbox processes with ephemeral ports and rigorous teardown.',
        capabilities: ['node', 'npm', 'dev-server', 'python', 'go', 'docker', 'installable-dependencies'],
        costClass: 'medium',
        securityLevel: 'container',
        requiresUserSetup: false,
      },
      factory: () => new SandboxProcessRuntime(),
    });
    return registry;
  });
  ServiceRegistry.registerOnce(ServiceTokens.ChatWidgetStreamingService, () => ChatWidgetStreamingService.getInstance());
  ServiceRegistry.registerOnce(ServiceTokens.IdleCompactionService, () => IdleCompactionService.getInstance());
  ServiceRegistry.registerOnce(ServiceTokens.NestedSessionReporter, () => NestedSessionReporter.getInstance());
  ServiceRegistry.registerOnce(ServiceTokens.GenerativeUIReliabilityService, () => GenerativeUIReliabilityService.getInstance());
  ServiceRegistry.registerOnce(ServiceTokens.UniversalDocumentExtractor, () => new UniversalDocumentExtractionAdapter());
  ServiceRegistry.registerOnce(ServiceTokens.PrismTemplateCatalog, () => PrismTemplateCatalog.getInstance());
  ServiceRegistry.registerOnce(ServiceTokens.PrismStateService, (resolver) => {
    const eventBus = resolver.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? resolver.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;
    const stateBus = resolver.has(ServiceTokens.ZavorthRuntimeStateBusService)
      ? resolver.get(ServiceTokens.ZavorthRuntimeStateBusService)
      : null;

    const stateBusDispatcher: PrismRuntimeStateBusDispatcher = {
      dispatch: async (action) => {
        if (stateBus) {
          stateBus.dispatch({
            type: 'surface-event',
            source: action.source ?? 'prism-state-bridge',
            payload: {
              metadata: {
                domain: action.domain,
                action: action.action,
                payload: action.payload,
              },
            },
          });
        }
      },
    };

    const onPrompt = async (text: string, _widgetId: string, sessionId: string) => {
      if (resolver.has(ServiceTokens.CoreOrchestrator)) {
        const coreOrchestrator = resolver.get(ServiceTokens.CoreOrchestrator);
        await coreOrchestrator.processMessage({
          platform: 'api',
          userId: 'user',
          chatId: sessionId,
          isGroup: false,
          rawText: text,
          reply: async () => {},
          editMessage: async () => {},
        });
      }
    };

    const onAction = async (action: string, payload: unknown, _widgetId: string, sessionId: string) => {
      if (resolver.has(ServiceTokens.CoreOrchestrator)) {
        const coreOrchestrator = resolver.get(ServiceTokens.CoreOrchestrator);
        const actionPayloadText = typeof payload === 'object' && payload !== null
          ? JSON.stringify(payload)
          : String(payload ?? '');
        const messageText = actionPayloadText ? `[Action: ${action}] ${actionPayloadText}` : `[Action: ${action}]`;
        await coreOrchestrator.processMessage({
          platform: 'api',
          userId: 'user',
          chatId: sessionId,
          isGroup: false,
          rawText: messageText,
          reply: async () => {},
          editMessage: async () => {},
        });
      }
    };

    return PrismStateService.getInstance({
      eventBus,
      stateBusDispatcher,
      onPrompt,
      onAction,
    });
  });
  ServiceRegistry.registerOnce(ServiceTokens.WidgetStateBridgeService, (resolver) => {
    return resolver.get(ServiceTokens.PrismStateService);
  });
  registerOnce(ServiceTokens.CoreOrchestrator, (resolver) =>
    new CoreOrchestrator(
      foundation.logRepo,
      resolver.get(ServiceTokens.DiscordSurfacePolicyService),
    ));
  registerOnce(ServiceTokens.RuntimeDiagnosticsService, (resolver) =>
    new RuntimeDiagnosticsService(
      foundation.taskManager,
      foundation.logRepo,
      undefined,
      {},
      resolver.has(ServiceTokens.GenerativeUIReliabilityService)
        ? resolver.get(ServiceTokens.GenerativeUIReliabilityService)
        : GenerativeUIReliabilityService.getInstance(),
    ));
  registerOnce(ServiceTokens.GatewaySessionStoreService, () =>
    new GatewaySessionStoreService());
  registerOnce(ServiceTokens.GatewaySessionService, () =>
    new GatewaySessionService({
      taskManager: foundation.taskManager,
      permissionService: resolveSharedPermissionService(botGateway),
    }));
  registerOnce(ServiceTokens.GatewaySessionReadModelService, (resolver) =>
    new GatewaySessionReadModelService(
      resolver.get(ServiceTokens.GatewaySessionService),
      { sessionStoreService: resolver.get(ServiceTokens.GatewaySessionStoreService) },
    ));
  registerOnce(ServiceTokens.GatewayChannelRegistryService, () =>
    new GatewayChannelRegistryService({ hasDispatcher: true, canSpawnWeb: false }));
  registerOnce(ServiceTokens.GatewayChannelRouterService, (resolver) =>
    new GatewayChannelRouterService({
      sessionStoreService: resolver.get(ServiceTokens.GatewaySessionStoreService),
      sessionReadModelService: resolver.get(ServiceTokens.GatewaySessionReadModelService),
      channelRegistryService: resolver.get(ServiceTokens.GatewayChannelRegistryService),
      surfaceTaskDispatcher: botGateway.getSurfaceTaskDispatcher() as unknown as SharedSurfaceCommandServiceDeps['surfaceTaskDispatcher'],
    }));
  registerOnce(ServiceTokens.MemoryService, () => new MemoryService());
  registerOnce(ServiceTokens.GatewaySessionToolsService, (resolver) =>
    new GatewaySessionToolsService(
      resolver.get(ServiceTokens.GatewaySessionService),
      {
        sessionStoreService: resolver.get(ServiceTokens.GatewaySessionStoreService),
        sessionReadModelService: resolver.get(ServiceTokens.GatewaySessionReadModelService),
        channelRouterService: resolver.get(ServiceTokens.GatewayChannelRouterService),
      },
    ));
  registerOnce(ServiceTokens.ZavorthSessionToolsService, (resolver) =>
    new ZavorthSessionToolsService({
      taskManager: foundation.taskManager,
      gatewaySessionReadModelService: resolver.get(ServiceTokens.GatewaySessionReadModelService),
    }));
  registerOnce(ServiceTokens.ZavorthSessionPlaneService, (resolver) =>
    new ZavorthSessionPlaneService({
      sessionToolsService: resolver.get(ServiceTokens.ZavorthSessionToolsService),
      gatewaySessionToolsService: resolver.get(ServiceTokens.GatewaySessionToolsService),
      sessionStoreService: resolver.get(ServiceTokens.GatewaySessionStoreService),
      channelRegistryService: resolver.get(ServiceTokens.GatewayChannelRegistryService),
    }));
  registerOnce(ServiceTokens.ZavorthMemoryPlaneService, (resolver) =>
    new ZavorthMemoryPlaneService({
      gatewaySessionReadModelService: resolver.get(ServiceTokens.GatewaySessionReadModelService),
      memoryService: resolver.get(ServiceTokens.MemoryService),
      trustLedgerPersistencePath: path.join(config.dataDir, 'memory', 'trust-ledger.json'),
      workspaceOperationalMemoryService: new WorkspaceOperationalMemoryService(
        foundation.taskManager,
        resolveSharedPermissionService(botGateway),
      ),
    }));
  registerOnce(ServiceTokens.ZavorthToolSurfaceService, (resolver) =>
    new ZavorthToolSurfaceService({
      sessionToolsService: resolver.get(ServiceTokens.ZavorthSessionToolsService),
      runtimeToolCatalogService: foundation.runtimeToolCatalogService,
    }));
  registerOnce(ServiceTokens.ZavorthGatewayService, (resolver) =>
    new ZavorthGatewayService({
      memoryPlaneService: resolver.get(ServiceTokens.ZavorthMemoryPlaneService),
      sessionToolsService: resolver.get(ServiceTokens.ZavorthSessionToolsService),
      toolSurfaceService: resolver.get(ServiceTokens.ZavorthToolSurfaceService),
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
    }));
  registerOnce(ServiceTokens.SelfModificationCommandService, () => {
    const permissionService = resolveSharedPermissionService(botGateway);
    const selfModificationCommandService = new SelfModificationCommandService({ permissionService });
    if (permissionService) {
      registerSelfmodPostApprovalEffects(permissionService, selfModificationCommandService);
    }
    return selfModificationCommandService;
  });
  registerOnce(ServiceTokens.SharedSurfaceCommandService, (resolver) =>
    new SharedSurfaceCommandService(
      sharedSurfaceCommandDeps(resolver, deps),
    ));
  registerOnce(ServiceTokens.InternalSurfaceApiService, (resolver) =>
    new InternalSurfaceApiService({
      commandService: resolver.get(ServiceTokens.SharedSurfaceCommandService),
    }));
  registerOnce(ServiceTokens.ActorSqliteStore, () => new ActorSqliteStore());
  registerOnce(ServiceTokens.ActorRegistryService, (resolver) =>
    new ActorRegistryService(resolver.get(ServiceTokens.ActorSqliteStore)));
  registerOnce(ServiceTokens.ActorAccessService, (resolver) =>
    new ActorAccessService(
      resolver.get(ServiceTokens.ActorRegistryService),
      resolver.get(ServiceTokens.ActorSqliteStore),
    ));
  registerOnce(ServiceTokens.TriggerPolicyService, () => new TriggerPolicyService());
  registerOnce(ServiceTokens.CouponService, (resolver) =>
    new CouponService(
      resolver.get(ServiceTokens.ActorSqliteStore),
      resolver.get(ServiceTokens.ActorRegistryService),
    ));
  registerOnce(ServiceTokens.ActorAuditService, (resolver) =>
    new ActorAuditService(resolver.get(ServiceTokens.ActorSqliteStore)));
  registerOnce(ServiceTokens.ActorCommandDispatcher, (resolver) =>
    new ActorCommandDispatcher(
      resolver.get(ServiceTokens.ActorRegistryService),
      resolver.get(ServiceTokens.CouponService),
      resolver.get(ServiceTokens.ActorSqliteStore),
      resolver.get(ServiceTokens.ActorAuditService),
    ));
  registerOnce(ServiceTokens.CentralChannelRuntime, (resolver) =>
    new CentralChannelRuntimeService(centralChannelRuntimeDeps(resolver, deps)));

  // Live scheduled-task dispatch: engine commands run through the same
  // orchestrator every channel uses. Attached only here — a runtime without
  // a surface keeps the engine in listener-only mode instead of guessing an
  // executor, and the recurring-automation profile gate still owns whether
  // the dispatch loop actually ticks.
  resolveSchedulerEngineOnce().start(async (command, userId, task) => {
    const coreOrchestrator = ServiceRegistry.get(ServiceTokens.CoreOrchestrator);
    let summary = '';
    await coreOrchestrator.processMessage({
      platform: 'api',
      userId,
      chatId: `scheduled:${task?.id ?? 'unknown'}`,
      isGroup: false,
      rawText: command,
      reply: async (text: string) => {
        summary = text;
      },
      editMessage: async () => {},
    });
    return { summary };
  });

  // The unified automations hub is the single listing and dispatch port over
  // the engine (bp_/cron_/rt_ declared sources); surfaces consume it from the
  // container instead of building private instances.
  registerOnce(ServiceTokens.AutomationHub, (hubResolver) =>
    new AutomationHubService({
      schedulerService: hubResolver.get(ServiceTokens.SchedulerEngine),
    }));
}

function resolveSharedPermissionService(botGateway: IBotGateway): PermissionService {
  return ServiceRegistry.has(ServiceTokens.OperatorSurfacePermissionService)
    ? (ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService) as PermissionService)
    : (botGateway.getPermissionService() as PermissionService);
}

/**
 * Registers the selfmod post-approval effects on the central permission
 * registry: approving a `selfmod:apply` request executes the preview apply and
 * approving a `selfmod:rollback` request executes the changeset rollback —
 * both re-enter the selfmod service, which confirms the approval through its
 * own central gate before touching the workspace. The handlers never pass
 * `approvedBy`: the request already carries the approve decision, and
 * re-deciding it would bypass the operator.
 */
export function registerSelfmodPostApprovalEffects(
  permissionService: Pick<PermissionService, 'registerPostApprovalEffect'>,
  selfModificationCommandService: Pick<SelfModificationCommandService, 'applyPreview' | 'rollbackChangeSet'>,
): void {
  permissionService.registerPostApprovalEffect('selfmod', 'apply', async (request) => {
    const previewId = String(request.requested_value || '').trim();
    if (!previewId) {
      return { success: false, summary: 'the approved request has no preview id to apply' };
    }
    const result = await selfModificationCommandService.applyPreview(
      previewId,
      request.requested_by || 'unknown',
      undefined,
      { approvalId: request.permission_id },
    );
    return { success: result.success === true, summary: result.summary };
  });

  permissionService.registerPostApprovalEffect('selfmod', 'rollback', async (request) => {
    const changeId = String(request.requested_value || '').trim();
    if (!changeId) {
      return { success: false, summary: 'the approved request has no change id to roll back' };
    }
    const result = await selfModificationCommandService.rollbackChangeSet(
      changeId,
      request.requested_by || 'unknown',
      {},
      undefined,
      { approvalId: request.permission_id },
    );
    return { success: result.success === true, summary: result.summary };
  });
}

function registerOnce<T>(token: ServiceToken<T>, factory: ServiceFactory<T>): void {
  ServiceRegistry.registerOnce(token, factory);
}

function sharedSurfaceCommandDeps(
  resolver: ServiceResolver,
  deps: SurfaceRuntimeFactoryDeps,
): SharedSurfaceCommandServiceDeps {
  const { foundation, botGateway } = deps;
  return {
    runtimeDiagnostics: resolver.get(ServiceTokens.RuntimeDiagnosticsService),
    taskManager: foundation.taskManager as unknown as SharedSurfaceCommandServiceDeps['taskManager'],
    memoryPlaneService: resolver.get(ServiceTokens.ZavorthMemoryPlaneService),
    sessionPlaneService: resolver.get(ServiceTokens.ZavorthSessionPlaneService),
    toolSurfaceService: resolver.get(ServiceTokens.ZavorthToolSurfaceService),
    gatewayService: resolver.get(ServiceTokens.ZavorthGatewayService),
    discordSurfacePolicyService: resolver.get(ServiceTokens.DiscordSurfacePolicyService),
    permissionService: resolveSharedPermissionService(botGateway),
    taskApprovalController: botGateway.getPermissionController() as unknown as SharedSurfaceCommandServiceDeps['taskApprovalController'],
    taskExecutionController: botGateway.getExecutionController() as unknown as SharedSurfaceCommandServiceDeps['taskExecutionController'],
    surfaceTaskDispatcher: botGateway.getSurfaceTaskDispatcher() as unknown as SharedSurfaceCommandServiceDeps['surfaceTaskDispatcher'],
    selfModificationCommandService: resolver.get(ServiceTokens.SelfModificationCommandService),
    formatPermissionCreatedMessage: botGateway.formatPermissionCreatedMessage.bind(botGateway) as unknown as SharedSurfaceCommandServiceDeps['formatPermissionCreatedMessage'],
    buildPermissionKeyboard: botGateway.buildPermissionKeyboard.bind(botGateway) as unknown as SharedSurfaceCommandServiceDeps['buildPermissionKeyboard'],
    workflowController: botGateway.getWorkflowController() as unknown as SharedSurfaceCommandServiceDeps['workflowController'],
    opsController: botGateway.getOpsController() as unknown as SharedSurfaceCommandServiceDeps['opsController'],
    surfaceDecisionSpine: botGateway.getSurfaceDecisionSpine() as unknown as SharedSurfaceCommandServiceDeps['surfaceDecisionSpine'],
  };
}

function centralChannelRuntimeDeps(
  resolver: ServiceResolver,
  deps: SurfaceRuntimeFactoryDeps,
) {
  const { botGateway } = deps;
  const coreOrchestrator = resolver.get(ServiceTokens.CoreOrchestrator);
  const surfaceDecisionSpine = botGateway.getSurfaceDecisionSpine();
  return {
    actorRegistry: resolver.get(ServiceTokens.ActorRegistryService),
    actorAccessService: resolver.get(ServiceTokens.ActorAccessService),
    triggerPolicyService: resolver.get(ServiceTokens.TriggerPolicyService),
    actorCommandDispatcher: resolver.get(ServiceTokens.ActorCommandDispatcher),
    // Scheduled persona routines ride the unified scheduler engine tick — the
    // same motor every automation consumer shares, never a parallel engine.
    schedulerTickSource: resolveSchedulerEngineOnce(),
    orchestrator: {
      processMessage: async (context: { channelId?: string; userId: string; sessionId: string; text: string }) => {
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
      resolveApproval: async (intent: { requiresApproval: boolean; intentId: string }) => {
        if (!intent.requiresApproval) {
          return {
            approved: true,
            reason: 'Approved by policy (no approval required).',
          };
        }
        const claimingType = surfaceDecisionSpine.findClaimingType(intent.intentId) as string | null | undefined;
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
  };
}
