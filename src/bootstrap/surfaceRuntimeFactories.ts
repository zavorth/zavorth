import path from 'node:path';
import { config } from '../shared/config/index.js';
import { CoreOrchestrator } from '../shared/runtime/core/CoreOrchestrator.js';
import { WorkspaceOperationalMemoryService } from '../domain/memory/application/services/WorkspaceOperationalMemoryService.js';
import { ZavorthSessionToolsService } from '../domain/surface/infrastructure/session/ZavorthSessionToolsService.js';
import { GatewaySessionReadModelService } from '../domain/surface/infrastructure/session/GatewaySessionReadModelService.js';
import { GatewaySessionService, type PermissionServiceLike } from '../domain/surface/infrastructure/session/GatewaySessionService.js';
import { GatewaySessionStoreService } from '../domain/surface/infrastructure/session/GatewaySessionStoreService.js';
import { GatewaySessionToolsService } from '../domain/surface/infrastructure/session/GatewaySessionToolsService.js';
import { ZavorthGatewayService } from '../domain/gateway/application/ZavorthGatewayService.js';
import { CentralChannelRuntimeService } from '../domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import { ActorSqliteStore } from '../infrastructure/actors/ActorSqliteStore.js';
import { ActorRegistryService } from '../application/actors/ActorRegistryService.js';
import { ActorAccessService } from '../application/actors/ActorAccessService.js';
import { TriggerPolicyService } from '../application/actors/TriggerPolicyService.js';
import { CouponService } from '../application/actors/CouponService.js';
import { ActorAuditService } from '../application/actors/ActorAuditService.js';
import { ActorCommandDispatcher } from '../application/actors/ActorCommandDispatcher.js';

import { GoalLoopStatusProjectionService } from '../domain/execution/application/GoalLoopStatusProjectionService.js';
import { ZavorthMemoryPlaneService } from '../domain/memory/application/ZavorthMemoryPlaneService.js';
import { ZavorthSessionPlaneService } from '../domain/sessions/application/ZavorthSessionPlaneService.js';
import { ZavorthToolSurfaceService } from '../domain/surface/application/ZavorthToolSurfaceService.js';
import { GatewayChannelRegistryService } from '../domain/channels/infrastructure/gateway/GatewayChannelRegistryService.js';
import { GatewayChannelRouterService } from '../domain/channels/infrastructure/gateway/GatewayChannelRouterService.js';
import { MemoryService } from '../domain/memory/infrastructure/persistence/MemoryService.js';
import { RuntimeDiagnosticsService } from '../domain/governance/infrastructure/health/RuntimeDiagnosticsService.js';
import { SelfModificationCommandService, type SelfmodCentralApprovalPort } from '../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { resolveSchedulerEngineOnce } from '../domain/execution/infrastructure/composition/SchedulerEngineComposition.js';
import { AutomationHubService } from '../application/automation/AutomationHubService.js';
import { registerSurfaceRuntimeGovernanceFactories } from './surfaceRuntimeGovernanceFactories.js';
import type { SurfaceResponse } from '../contracts/surface/SurfaceResponseContract.js';
import type { PermissionService } from '../domain/security/application/services/PermissionService.js';
import { SharedSurfaceCommandService } from '../domain/workspace/application/SharedSurfaceCommandService.js';
import { InternalSurfaceApiService } from '../api/internal/InternalSurfaceApiService.js';
import { ZavorthA2UIService } from '../application/services/ZavorthA2UIService.js';
import { ChatWidgetStreamingService } from '../domain/surface/application/services/ChatWidgetStreamingService.js';
import { IdleCompactionService } from '../domain/execution/application/services/IdleCompactionService.js';
import { NestedSessionReporter } from '../domain/execution/application/services/NestedSessionReporter.js';
import { PrismTemplateCatalog } from '../domain/surface/infrastructure/templates/PrismTemplateCatalog.js';
import {
  PrismStateService,
  type PrismRuntimeStateBusDispatcher,
} from '../domain/surface/application/services/PrismStateService.js';
import { GenerativeUIReliabilityService } from '../domain/surface/application/services/GenerativeUIReliabilityService.js';
import { PrismUIReliabilityService } from '../domain/surface/application/services/PrismUIReliabilityService.js';
import { PrismSpeculativeUiService } from '../domain/surface/application/services/PrismSpeculativeUiService.js';
import { PrismMorphicSurfaceBridge } from '../domain/surface/application/services/PrismMorphicSurfaceBridge.js';
import { ShowWidgetTool } from '../domain/ecosystem/tools/ShowWidgetTool.js';
import {
  WidgetStreamRenderService,
  type WidgetStreamChunk,
} from '../domain/surface/application/services/WidgetStreamRenderService.js';
import { WidgetRenderTranscript } from '../domain/surface/application/services/WidgetRenderTranscript.js';
import {
  ChannelWidgetRenderBridgeService,
  attachChannelWidgetRenderBridge,
  projectResponseText,
} from '../domain/surface/infrastructure/adapters/ChannelWidgetRenderBridgeService.js';
import { HtmlWidgetSandboxAdapter } from '../domain/surface/infrastructure/adapters/HtmlWidgetSandboxAdapter.js';
import { ZavorthRuntimeStateBusService } from '../domain/infrastructure/application/ZavorthRuntimeStateBusService.js';
import type { AgentRunRuntimeEventType } from '../domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { logger } from '../logger.js';
import { ServiceRegistry, type ServiceFactory, type ServiceResolver } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import { ExecutionApprovalTokens } from './executionApprovalTokens.js';
import type { BootstrapFoundation } from './bootstrapTypes.js';
import type { IBotGateway } from '../domain/channels/domain/contracts/IBotGateway.js';
import type { MessageChannel } from '../contracts/core/PlatformContract.js';
import type { SharedSurfaceCommandServiceDeps } from '../domain/surface/presentation/shared-surface/factory/SharedSurfaceCommandServiceFactory.js';
import type { PermissionServiceLike as WorkspaceOperationalMemoryPermissionPort } from '../domain/memory/infrastructure/workspace-operational-memory/WorkspaceOperationalMemoryTypes.js';
import type { SurfaceTaskDispatcherLike } from '../domain/execution/orchestrator/SurfaceRuntime.js';

/**
 * Primary surface gateway seam (P8/S2): bootstrap composes the primary
 * gateway through the IBotGateway contract, never the plugin package. The
 * two operational members the shared-surface factory consumes complete the
 * structural contract the telegram plugin satisfies at composition time.
 */
type PrimarySurfaceGateway = IBotGateway & {
  getExecutionController(): unknown;
  getOpsController(): unknown;
};

export type SurfaceRuntimeFactoryDeps = {
  readonly foundation: BootstrapFoundation;
  readonly botGateway: PrimarySurfaceGateway;
};

import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { ZavorthTransactionModelConsentResolver } from '../domain/governance/infrastructure/transaction/ZavorthTransactionModelConsentResolver.js';
import { ZavorthTransactionModelIntentExtractor } from '../domain/governance/infrastructure/transaction/ZavorthTransactionModelIntentExtractor.js';

export function registerSurfaceRuntimeFactories(deps: SurfaceRuntimeFactoryDeps): void {
  const { foundation, botGateway } = deps;

  if (!ServiceRegistry.has(ServiceTokens.BotGateway)) {
    ServiceRegistry.register(ServiceTokens.BotGateway, botGateway);
  }
  registerSurfaceRuntimeGovernanceFactories();
  registerOnce(ServiceTokens.A2UIService, () => new ZavorthA2UIService());
  ServiceRegistry.registerOnce(ServiceTokens.AgentRunRuntimeEventBus, () => {
    const listeners = new Set<(type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => void | Promise<void>>();
    return {
      emit: async (type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => {
        for (const listener of listeners) {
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
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      snapshot: () => ({ listenerCount: listeners.size }),
    };
  });
  ServiceRegistry.registerOnce(ServiceTokens.ZavorthRuntimeStateBusService, () => new ZavorthRuntimeStateBusService());
  ServiceRegistry.registerOnce(ServiceTokens.JitConsentResolver, () => {
    const runtime = getRuntimeCompositionRoot('surface-runtime').getAgentLLMRuntime();
    return new ZavorthTransactionModelConsentResolver(runtime);
  });
  ServiceRegistry.registerOnce(ServiceTokens.JitIntentExtractor, () => {
    const runtime = getRuntimeCompositionRoot('surface-runtime').getAgentLLMRuntime();
    return new ZavorthTransactionModelIntentExtractor(runtime);
  });
  ServiceRegistry.registerOnce(ServiceTokens.ChatWidgetStreamingService, (resolver) => {
    const eventBus = resolver.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? resolver.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;
    return new ChatWidgetStreamingService(eventBus);
  });
  ServiceRegistry.registerOnce(ServiceTokens.IdleCompactionService, (resolver) => {
    const eventBus = resolver.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? resolver.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;
    return new IdleCompactionService({}, eventBus);
  });
  ServiceRegistry.registerOnce(ServiceTokens.NestedSessionReporter, (resolver) => {
    const eventBus = resolver.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? resolver.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;
    return new NestedSessionReporter(eventBus);
  });
  ServiceRegistry.registerOnce(ServiceTokens.GenerativeUIReliabilityService, () => new GenerativeUIReliabilityService());
  ServiceRegistry.registerOnce(
    ServiceTokens.PrismUIReliabilityService,
    (resolver) => resolver.get(ServiceTokens.GenerativeUIReliabilityService) as unknown as PrismUIReliabilityService,
  );
  ServiceRegistry.registerOnce(ServiceTokens.PrismTemplateCatalog, () => new PrismTemplateCatalog());
  ServiceRegistry.registerOnce(
    ServiceTokens.PrismSpeculativeUiService,
    () => new PrismSpeculativeUiService(new ShowWidgetTool()),
  );
  // One record per run of what each generated surface degraded to, so the
  // run's own reply can carry it to every channel.
  ServiceRegistry.registerOnce(ServiceTokens.WidgetRenderTranscript, () => new WidgetRenderTranscript());
  // The sandbox port finally has an implementation: the same pure builder the
  // browser uses, so what the engine declares is what any surface mounts.
  ServiceRegistry.registerOnce(ServiceTokens.WidgetSandboxPort, () => new HtmlWidgetSandboxAdapter());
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

    const reliabilityService = resolver.has(ServiceTokens.GenerativeUIReliabilityService)
      ? resolver.get(ServiceTokens.GenerativeUIReliabilityService)
      : undefined;

    return new PrismStateService({
      eventBus,
      stateBusDispatcher,
      onPrompt,
      onAction,
      reliabilityService,
    });
  });
  ServiceRegistry.registerOnce(ServiceTokens.WidgetStateBridgeService, (resolver) => {
    return resolver.get(ServiceTokens.PrismStateService);
  });
  ServiceRegistry.registerOnce(ServiceTokens.PrismMorphicSurfaceBridge, (resolver) => {
    return new PrismMorphicSurfaceBridge(resolver.get(ServiceTokens.PrismStateService));
  });
  // The render mile: streamed widget chunks are assembled into renderable
  // payloads and announced as `agent.widget.render`, where a surface paints
  // them (or degrades them to text through the channel engine).
  ServiceRegistry.registerOnce(ServiceTokens.WidgetRenderService, (resolver) => {
    const eventBus = resolver.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? resolver.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;
    const renderBus = eventBus
      ? {
          emit: (type: string, payload?: Record<string, unknown>) => eventBus.emit(type as never, payload),
        }
      : null;
    const renderService = new WidgetStreamRenderService(renderBus);
    if (eventBus && typeof eventBus.subscribe === 'function') {
      eventBus.subscribe((type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => {
        if (type !== 'agent.widget.stream' || !payload) return;
        const chunk = payload as unknown as WidgetStreamChunk;
        if (!renderService.observe(chunk)) return;
        const channel = typeof payload.channel === 'string' ? payload.channel : null;
        const sessionId =
          typeof payload.sessionId === 'string' ? payload.sessionId : null;
        void renderService.render(chunk.widgetId, channel, sessionId).catch((error: unknown) => {
          logger.warn('[WidgetStreamRenderService] Render failed', {
            widgetId: chunk.widgetId,
            error: error instanceof Error ? error.message : String(error),
          });
        });
      });
    }
    return renderService;
  });
  // Channel delivery of generated surfaces: the render mile's decision is
  // translated into the response vocabulary and delivered through the shared
  // surface reply path, so every channel (present or future) receives the
  // right form without per-channel code.
  registerOnce(ServiceTokens.ChannelWidgetRenderBridge, (resolver) => {
    const transcript = resolver.get(ServiceTokens.WidgetRenderTranscript);
    const bridge = new ChannelWidgetRenderBridgeService({
      deliveryPort: {
        deliver: async ({ channel, runId, response }) => {
          // The reply every channel already sends is the delivery path: the
          // degraded text form is recorded for the run, and the executor
          // appends it to that reply. No second path, no per-channel code.
          transcript.add(runId, projectResponseText(channel, response));
        },
      },
    });
    const eventBus = resolver.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? resolver.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;
    if (eventBus) {
      attachChannelWidgetRenderBridge(eventBus, bridge);
    }
    return bridge;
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
      permissionService: resolveSharedPermissionService(botGateway) as unknown as PermissionServiceLike,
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
      surfaceTaskDispatcher: botGateway.getSurfaceTaskDispatcher() as unknown as SurfaceTaskDispatcherLike,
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
        resolveSharedPermissionService(botGateway) as unknown as WorkspaceOperationalMemoryPermissionPort,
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
      // Boot-owned approval lease: the control surface publishes the pair
      // before this lazy factory ever resolves in a real boot. Standalone
      // surface composition (tests) keeps the gateway's documented default.
      proactivePermissions: resolver.has(ExecutionApprovalTokens.ProactivePermissionLedger)
        ? resolver.get(ExecutionApprovalTokens.ProactivePermissionLedger)
        : undefined,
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
    const selfModificationCommandService = new SelfModificationCommandService({ permissionService: permissionService as unknown as SelfmodCentralApprovalPort });
    if (permissionService) {
      registerSelfmodPostApprovalEffects(permissionService as unknown as Pick<PermissionService, 'registerPostApprovalEffect'>, selfModificationCommandService);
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

function resolveSharedPermissionService(botGateway: PrimarySurfaceGateway) {
  return ServiceRegistry.has(ServiceTokens.OperatorSurfacePermissionService)
    ? ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService)
    : botGateway.getPermissionService();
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
    // The gateway is the long-running host that owns channel connections:
    // this is the only composition that opts into the background refresh.
    startProactiveTokenRefresh: true,
    taskManager: foundation.taskManager as unknown as SharedSurfaceCommandServiceDeps['taskManager'],
    memoryPlaneService: resolver.get(ServiceTokens.ZavorthMemoryPlaneService),
    sessionPlaneService: resolver.get(ServiceTokens.ZavorthSessionPlaneService),
    toolSurfaceService: resolver.get(ServiceTokens.ZavorthToolSurfaceService),
    gatewayService: resolver.get(ServiceTokens.ZavorthGatewayService),
    discordSurfacePolicyService: resolver.get(ServiceTokens.DiscordSurfacePolicyService),
    permissionService: resolveSharedPermissionService(botGateway) as unknown as SharedSurfaceCommandServiceDeps['permissionService'],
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
      processMessage: async (context: {
        channelId?: string;
        userId: string;
        sessionId: string;
        text: string;
        attachments?: readonly { mimeType: string; data: string; fileName?: string | null }[];
        metadata?: Readonly<Record<string, unknown>>;
        signal?: AbortSignal;
      }) => {
        let replyText = '';
        let surfaceResponse: SurfaceResponse | null = null;
        let actions: string[] = [];
        await coreOrchestrator.processMessage({
          platform: (context.channelId || 'cli') as MessageChannel,
          userId: context.userId,
          chatId: context.sessionId,
          isGroup: false,
          rawText: context.text,
          inlineData: context.attachments?.map((a) => ({ mimeType: a.mimeType, data: a.data })),
          locale: typeof context.metadata?.locale === 'string' ? context.metadata.locale : undefined,
          reply: async (text: string, options?: Record<string, unknown>) => {
            replyText = text;
            if (options && typeof options === 'object') {
              if ('surfaceResponse' in options && options.surfaceResponse) {
                surfaceResponse = options.surfaceResponse as SurfaceResponse;
              }
              if ('actions' in options && Array.isArray(options.actions)) {
                actions = options.actions as string[];
              }
            }
          },
          editMessage: async () => {},
        });
        return { text: replyText || 'Message processed.', surfaceResponse, actions };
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
        const claimingType = typeof surfaceDecisionSpine.findClaimingType === 'function' ? surfaceDecisionSpine.findClaimingType(intent.intentId) : null;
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
