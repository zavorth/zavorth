import * as path from 'node:path';
import { resolveZavorthDataDir } from '../../../../../../shared/config/index.js';

import { TaskManager } from '../../../../../../domain/execution/orchestrator/TaskManager.js';
import { MultiAgentPipeline } from '../../../telegram/pipeline/MultiAgentPipeline.js';
import { Monitor } from '../../../../../observability/monitoring/Monitor.js';
import { LogRepository } from '../../../../../../shared/infrastructure/storage/LogRepository.js';
import { DeepSearchService } from '../../../../../ecosystem/application/DeepSearchService.js';
import { FileDeliveryService } from '../../../../../workspace/application/FileDeliveryService.js';
import { SnippetService } from '../../../../../../application/services/SnippetService.js';
import { MemoryService } from '../../../../../../domain/memory/infrastructure/persistence/MemoryService.js';
import { OperatorModeService } from '../../../../../../application/services/OperatorModeService.js';
import { JulesQueueWorker } from '../../../../../../domain/execution/orchestrator/JulesQueueWorker.js';
import { ResearchQueueWorker } from '../../../../../../domain/execution/orchestrator/ResearchQueueWorker.js';
import { GroupModerationService } from '../../../../../../domain/channels/infrastructure/telegram/moderation/GroupModerationService.js';
import { TelegramMenuController } from '../controllers/TelegramMenuController.js';
import { TelegramOpsController } from '../controllers/TelegramOpsController.js';
import { TelegramFunController } from '../controllers/TelegramFunController.js';
import { TelegramMediaController } from '../controllers/TelegramMediaController.js';
import { TelegramZavorthBridgeController } from '../controllers/TelegramZavorthBridgeController.js';
import { TelegramHubController } from '../controllers/TelegramHubController.js';
import { TelegramPermissionController } from '../controllers/TelegramPermissionController.js';
import { TelegramEchoApprovalController } from '../controllers/TelegramToolRuntimeApprovalController.js';
import { TelegramKnowledgeController } from '../controllers/TelegramKnowledgeController.js';
import { TelegramSchedulerController } from '../controllers/TelegramSchedulerController.js';
import { TelegramInspectionController } from '../controllers/TelegramInspectionController.js';
import { TelegramSecurityController } from '../controllers/TelegramSecurityController.js';
import { TelegramExecutionController } from '../controllers/TelegramExecutionController.js';
import { TelegramChainController } from '../controllers/TelegramChainController.js';
import { TelegramGroupAdminController } from '../controllers/TelegramGroupAdminController.js';
import { TelegramGroupEventController } from '../controllers/TelegramGroupEventController.js';
import { TelegramLifecycleController } from '../controllers/TelegramLifecycleController.js';
import { TelegramProviderController } from '../controllers/TelegramProviderController.js';
import { TelegramResearchController } from '../controllers/TelegramResearchController.js';
import { TelegramPipelineController } from '../controllers/TelegramPipelineController.js';
import { TelegramCapabilityController } from '../controllers/TelegramCapabilityController.js';
import { TelegramFileDeliveryController } from '../controllers/TelegramFileDeliveryController.js';
import { TelegramSkillCatalogController } from '../controllers/TelegramSkillCatalogController.js';
import {
  createAiStudioPermissionRequest,
  createZavorthBridgePermissionRequest,
  createExternalExecutorPermissionRequest,
  truncateForTelegram,
} from '../BotGatewayHelpers.js';
import { getDefaultWorkspace, persistTask } from '../TelegramTaskSupport.js';
import { ServiceRegistry } from '../../../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from '../../../../../../bootstrap/ServiceTokens.js';
import { registerDefaultChannelSurfaceOps } from '../../../../../../shared/infrastructure/channels/surface-bridge/ChannelSurfaceOpsAdapter.js';

import type { BotGatewayRuntimeOptions } from './BotGatewayBootstrapTypes.js';
import type { Bot, Context, InlineKeyboard } from 'grammy';
import type { ChannelCommandParser } from '../../../../../../domain/channels/application/commands/ChannelCommandParser.js';
import type { AudioHandler } from '../AudioHandler.js';
import type { VideoHandler } from '../../../../../../domain/channels/infrastructure/telegram/media/VideoHandler.js';
import type { ExecutionGateway } from '../../../../../../domain/execution/infrastructure/gateway/ExecutionGateway.js';
import type { AuditLogger } from '../../../../../observability/monitoring/AuditLogger.js';
import type { ZavorthBridgePreferenceStore } from '../../../../../../domain/execution/agents/ZavorthBridgePreferenceStore.js';
import type { ZavorthBridgeControlService } from '../../../../../../application/services/ZavorthBridgeControlService.js';
import type { ZavorthBridgePromptService } from '../../../../../../application/services/ZavorthBridgePromptService.js';
import type { WslControlService } from '../../../../../../application/services/WslControlService.js';
import type { SystemCleanupService } from '../../../../../../application/services/SystemCleanupService.js';
import type { ChatCleanupService } from '../../../cleanup/ChatCleanupService.js';
import type { PermissionService } from '../../../../../../domain/security/application/services/PermissionService.js';
import type { SecurityLockService } from '../../../../../../domain/governance/application/services/SecurityLockService.js';
import type { SchedulerService } from '../../../../../../domain/execution/application/services/SchedulerService.js';
import type { FunGamesService } from '../../../../../../application/services/FunGamesService.js';
import type { WelcomeService } from '../../../../../../application/services/WelcomeService.js';
import type { AntiSpamService } from '../../../../../governance/application/AntiSpamService.js';
import type { MessageFilterService } from '../../../../../../application/services/MessageFilterService.js';
import type { WarnService } from '../../../../../../application/services/WarnService.js';
import type { GroupStatsService } from '../../../../../../application/services/GroupStatsService.js';
import type { ZavorthControlService } from '../../../../../../application/services/ZavorthControlService.js';
import type { DailyReportService } from '../../../../../surface/application/DailyReportService.js';
import type { CapabilityLifecycleService } from '../../../../../ecosystem/application/CapabilityLifecycleService.js';
import type { RuntimeDiagnosticsService } from '../../../../../../domain/governance/infrastructure/health/RuntimeDiagnosticsService.js';
import type { RuntimeCompositionService } from '../../../../../infrastructure/application/RuntimeCompositionService.js';
import type { TelemetryRuntimeService } from '../../../../../governance/infrastructure/telemetry/TelemetryRuntimeService.js';
import type { HostIdentityService } from '../../../../../../application/services/HostIdentityService.js';
import type { BotGatewaySupport } from './BotGatewaySupport.js';
import type { OutputStageService } from '../../../../../surface/application/OutputStageService.js';
import type { PermissionRequest } from '../../../../../../contracts/core/PermissionRequest.js';
import type { NaturalConversationIngressMetadata } from './support/BotGatewayMessageProcessing.js';
import type { WorkflowRunService } from '../../../../../execution/application/WorkflowRunService.js';
import type { ProductObservabilityService } from '../../../../../observability/application/ProductObservabilityService.js';
import {
  InMemoryCentralApprovalPort,
  LlmChatModeAuthoringPort,
  ModeAuthority,
  ModeCommandAdapter,
  ModeApprovalGateway,
  ModeApprovalCoordinatorBridge,
  ModeDivergenceLog,
  ModeShadowSync,
  ModeTurnBoundaryHook,
  ModeAuthoringService,
  createModeRuntime,
  JsonFileSessionModeStore,
  type ApprovalCoordinatorBridgePort,
  type TierSink,
} from '../../../../../modes/index.js';
import { createLlmRuntimeChatPort } from '../../../../../execution/agents/LlmChatPort.js';
import { getUnifiedApprovalHarness } from '../../../../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { LlmRuntimeService } from '../../../../../../domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { config } from '../../../../../../shared/config/index.js';
import { JsonFileModeRepository } from '../../../../../modes/index.js';

type BotGatewayControllerTarget = {
  bot: Bot;
  parser: ChannelCommandParser;
  auditLogger: AuditLogger;
  executionGateway: ExecutionGateway;
  zavorthBridgePreferenceStore: ZavorthBridgePreferenceStore;
  zavorthBridgeControlService: ZavorthBridgeControlService;
  zavorthBridgePromptService: ZavorthBridgePromptService;
  runtimeDiagnostics: RuntimeDiagnosticsService;
  wslControl: WslControlService;
  capabilityLifecycleService: CapabilityLifecycleService;
  funGamesService: FunGamesService;
  permissionService: PermissionService;
  audioHandler: AudioHandler;
  videoHandler: VideoHandler;
  outputStage: OutputStageService;
  welcomeService: WelcomeService;
  antiSpamService: AntiSpamService;
  messageFilterService: MessageFilterService;
  warnService: WarnService;
  groupStatsService: GroupStatsService;
  schedulerService: SchedulerService;
  systemCleanup: SystemCleanupService;
  chatCleanup: ChatCleanupService;
  securityLock: SecurityLockService;
  hostIdentityService: HostIdentityService;
  telemetryRuntime: TelemetryRuntimeService;
  botGatewaySupport: BotGatewaySupport;
  buildPermissionKeyboard: (permission: PermissionRequest) => InlineKeyboard;
  runtimeComposition: RuntimeCompositionService;
  processTextMessage: (
    ctx: Context,
    text: string,
    inlineData?: Array<{ mimeType: string; data: string }>,
    ingressMetadata?: NaturalConversationIngressMetadata,
  ) => Promise<void>;
  operatorModeService: OperatorModeService;
  zavorthControlService: ZavorthControlService;
  dailyReportService: DailyReportService;
  groupModerationService: GroupModerationService;
  menuController: TelegramMenuController;
  opsController: TelegramOpsController;
  providerController: TelegramProviderController;
  researchController: TelegramResearchController;
  researchQueueWorker: ResearchQueueWorker;
  julesQueueWorker: JulesQueueWorker;
  lifecycleController: TelegramLifecycleController;
  funController: TelegramFunController;
  groupAdminController: TelegramGroupAdminController;
  groupEventController: TelegramGroupEventController;
  mediaController: TelegramMediaController;
  permissionController: TelegramPermissionController;
  echoApprovalController: TelegramEchoApprovalController;
  knowledgeController: TelegramKnowledgeController;
  schedulerController: TelegramSchedulerController;
  inspectionController: TelegramInspectionController;
  securityController: TelegramSecurityController;
  executionController: TelegramExecutionController;
  chainController: TelegramChainController;
  pipelineController: TelegramPipelineController;
  fileDeliveryController: TelegramFileDeliveryController;
  capabilityController: TelegramCapabilityController;
  hubController: TelegramHubController;
  skillCatalogController: TelegramSkillCatalogController;
  zavorthBridgeController: TelegramZavorthBridgeController;
};

function resolveOrRegister<T>(token: ServiceToken<T>, build: () => T): T {
  if (ServiceRegistry.has(token)) {
    return ServiceRegistry.get(token);
  }
  const instance = build();
  ServiceRegistry.register(token, instance);
  return instance;
}

export function initializeBotGatewayControllers(
  gateway: BotGatewayControllerTarget,
  taskManager: TaskManager,
  logRepo: LogRepository,
  workflowRunService: WorkflowRunService,
  productObservabilityService: ProductObservabilityService,
  _runtimeOptions?: BotGatewayRuntimeOptions,
): void {
  // Wire the default surface-bridge binding before the first reply so every
  // transport consumer resolves the surface ops port through the registry.
  registerDefaultChannelSurfaceOps();

  // Mode system mount (modes §12/§14.5, MIGRATION-MAP steps 1–2): the gateway
  // composes ONE mode runtime. The global tier state is the user authority
  // and the dual-write sink, so every tier check keeps enforcing exactly what
  // the modern composer computes; divergences are observed, and the /mode
  // command routes through ModeSwitchService with central approvals — never
  // through a gateway-local mutation.
  const modeDivergenceLog = new ModeDivergenceLog();
  const modeTierSink: TierSink = {
    getTier: () => ((gateway.executionGateway as unknown as { getTierState?: () => { get: () => unknown } }).getTierState?.()?.get() as never) ?? 'normal',
    setTier: (tier) => {
      (gateway.executionGateway as unknown as { getTierState?: () => { set: (t: unknown) => void } }).getTierState?.()?.set(tier);
    },
  };
  const modeAuthority = new ModeAuthority(modeTierSink, modeDivergenceLog);
    // Connect mode proposals to the channel approval rendering system: the
  // coordinator registers them as pending approvals, and the surface
  // capability system (SurfaceCapabilityGate) decides how to render them
  // (buttons on channels that support them, numbered text otherwise).
  const modeApprovalCoordinatorBridge: ApprovalCoordinatorBridgePort = {
    registerPendingApproval: (input) => getUnifiedApprovalHarness().adaptCoordinatorRegister(input),
    approve: async (ref, opts) => getUnifiedApprovalHarness().adaptCoordinatorApprove(ref, { resolvedBy: opts?.resolvedBy }),
    reject: async (ref, opts) => getUnifiedApprovalHarness().adaptCoordinatorReject(ref, { reason: opts?.reason }),
  };
  const modeCentral = new ModeApprovalCoordinatorBridge(modeApprovalCoordinatorBridge);
  // Wire the coordinator's gateway port: mode proposals routed to the mode
  // system, everything else delegates to the original (no-op) port. This
  // means the coordinator's ALL resolution paths — buttons, free text,
  // semantic classification — work for mode proposals.
  const modeCoordinator = getUnifiedApprovalHarness().getCoordinator();
  const modeCoordinatorPort = modeCoordinator.getGatewayPort();
  ModeApprovalCoordinatorBridge.wireGatewayPort(modeCentral, modeCoordinatorPort);
  const modeApprovalGateway = new ModeApprovalGateway(modeCentral, {
    decide: (requestId, decision) => modeRuntime.switchService.decide(requestId, decision),
  });
  const modesDataDir = resolveZavorthDataDir(config.projectRoot, 'modes');
  const modeRuntime = createModeRuntime({
    store: new JsonFileSessionModeStore(path.join(modesDataDir, 'session-mode-state.json')),
    policies: modeAuthority,
    repository: new JsonFileModeRepository(modesDataDir),
    approvalSubmitter: modeApprovalGateway.submitter,
  });
  // Load persisted custom modes — failures are logged, the boot continues.
  void modeRuntime.boot().catch((error) => {
    logRepo.log('error', 'BotGateway', `[ModeRuntime] persisted mode load failed: ${error instanceof Error ? error.message : String(error)}`);
  });
  // §13 authoring: the model comes from the harness's own LLM runtime — the
  // same providers the executors use, via createLlmRuntimeChatPort.
  const modeAuthoring = new ModeAuthoringService({
    llm: new LlmChatModeAuthoringPort(createLlmRuntimeChatPort(new LlmRuntimeService())),
    registry: modeRuntime.registry,
    bus: modeRuntime.bus,
    central: modeCentral,
    repository: new JsonFileModeRepository(modesDataDir),
  });
  modeApprovalGateway.attach();
  const modeCommands = new ModeCommandAdapter({
    registry: modeRuntime.registry,
    switchService: modeRuntime.switchService,
    authority: modeAuthority,
    central: modeCentral,
    authoring: modeAuthoring,
    gateway: modeApprovalGateway,
  });
  modeCommands.attachAuthorityApprovals();
  // Authority raises and mode activations route their decisions through the
  // same central port the switch approvals use.
  modeApprovalGateway.setDecisionsSink((decision) => {
    modeCommands.dispatchCentralDecision(decision);
  });
  const modeShadow = new ModeShadowSync(modeRuntime.bus, modeTierSink, modeDivergenceLog);
  modeShadow.attach();
  (gateway.executionGateway as unknown as { setModeTurnBoundary?: (hook: unknown) => void }).setModeTurnBoundary?.(
    new ModeTurnBoundaryHook(modeRuntime.switchService, modeDivergenceLog),
  );

  gateway.operatorModeService = resolveOrRegister(
    ServiceTokens.OperatorSurfaceModeService,
    () => new OperatorModeService(),
  );
  gateway.menuController = new TelegramMenuController(gateway.bot);
  gateway.opsController = new TelegramOpsController(
    logRepo,
    gateway.auditLogger,
    gateway.executionGateway,
    gateway.zavorthBridgePreferenceStore,
    gateway.zavorthControlService,
    gateway.dailyReportService,
    gateway.operatorModeService,
    gateway.runtimeDiagnostics,
    gateway.wslControl,
    // 10–12: supervisedRuntimeService, autoRepairService, integrationHubService
    // — undefined activates their constructor defaults.
    undefined,
    undefined,
    undefined,
    productObservabilityService,
    gateway.capabilityLifecycleService,
    // 15–17: runtimeAccessManifestService, runtimeBootstrapService,
    // runtimeOfficialRemoteAccessService — defaults again.
    undefined,
    undefined,
    undefined,
    modeCommands,
    modeAuthoring,
  );
  gateway.providerController = new TelegramProviderController();
  const deepSearchService = new DeepSearchService(logRepo);
  gateway.researchController = new TelegramResearchController(taskManager);
  gateway.researchQueueWorker = new ResearchQueueWorker({
    taskManager,
    deepSearchService,
    botApi: gateway.bot.api,
    log: logRepo.log.bind(logRepo),
  });
  gateway.julesQueueWorker = new JulesQueueWorker({
    taskManager,
    botApi: gateway.bot.api,
    log: logRepo.log.bind(logRepo),
  });
  gateway.lifecycleController = new TelegramLifecycleController({
    logRepo,
    menuController: gateway.menuController,
  });
  gateway.funController = new TelegramFunController(
    gateway.funGamesService,
    gateway.bot.api,
  );
  gateway.groupModerationService = new GroupModerationService(
    gateway.bot.api,
    gateway.auditLogger,
  );
  gateway.groupAdminController = new TelegramGroupAdminController({
    warnService: gateway.warnService,
    moderationService: gateway.groupModerationService,
    statsService: gateway.groupStatsService,
    welcomeService: gateway.welcomeService,
    antiSpamService: gateway.antiSpamService,
    messageFilterService: gateway.messageFilterService,
  });
  gateway.groupEventController = new TelegramGroupEventController({
    welcomeService: gateway.welcomeService,
    antiSpamService: gateway.antiSpamService,
    messageFilterService: gateway.messageFilterService,
    moderationService: gateway.groupModerationService,
    statsService: gateway.groupStatsService,
    warnService: gateway.warnService,
  });
  gateway.mediaController = new TelegramMediaController(
    gateway.audioHandler,
    gateway.videoHandler,
    async (ctx, messageText, inlineData, ingressMetadata) => {
      await gateway.processTextMessage(ctx, messageText, inlineData, ingressMetadata);
    },
    gateway.capabilityLifecycleService,
    gateway.zavorthBridgePreferenceStore,
    gateway.outputStage,
  );
  gateway.permissionController = new TelegramPermissionController({
    permissionService: gateway.permissionService,
    taskManager,
    persistTask: (task) => persistTask(taskManager, task),
    getZavorthBridgeController: () => gateway.zavorthBridgeController,
    resumeTaskExecution: (ctx, task) =>
      gateway.executionController.resumeTaskExecution(ctx, task),
    resumeWorkflowExecution: async (ctx, task) => {
      const workflowRunId = String(task.metadata?.workflow_run_id || '').trim();
      if (!workflowRunId) {
        return false;
      }

      const resumeStageId = String(
        task.metadata?.workflow_stage_id ||
          task.metadata?.workflow_resume_stage_id ||
          '',
      ).trim();
      const resumeArgs = ['resume', workflowRunId, resumeStageId]
        .filter(Boolean)
        .join(' ');
      await gateway.pipelineController.handleWorkflow(ctx, resumeArgs);
      return true;
    },
    resumeFileDeliveryPermission: (ctx, permission) =>
      gateway.fileDeliveryController.handleApprovedPermission(ctx, permission),
    resumeFileInspectionPermission: (ctx, permission) =>
      gateway.inspectionController.handleApprovedPermission(ctx, permission),
    handleUndo: (ctx, taskId) => gateway.executionController.handleUndo(ctx, taskId),
    workflowRunService,
    hostIdentityService: gateway.hostIdentityService,
    telemetryRuntime: gateway.telemetryRuntime,
    auditLogger: gateway.auditLogger,
  });
  // F5f ??? reuse existing STT transcript for permission once/session/always/deny
  gateway.mediaController.setVoicePermissionHandler((ctx, transcript) =>
    gateway.permissionController.tryHandleVoicePermissionTranscript(ctx, transcript),
  );
  gateway.echoApprovalController = new TelegramEchoApprovalController();
  gateway.knowledgeController = new TelegramKnowledgeController(
    resolveOrRegister(ServiceTokens.MemoryService, () => new MemoryService()),
    new SnippetService(),
  );
  gateway.schedulerController = new TelegramSchedulerController(
    () => gateway.schedulerService,
  );
  gateway.inspectionController = new TelegramInspectionController(
    taskManager,
    logRepo,
    {
      permissionService: gateway.permissionService,
      buildPermissionKeyboard:
        gateway.permissionController.buildPermissionKeyboard.bind(
          gateway.permissionController,
        ),
      formatPermissionCreatedMessage:
        gateway.permissionController.formatPermissionCreatedMessage.bind(
          gateway.permissionController,
        ),
    },
  );
  gateway.securityController = new TelegramSecurityController(
    gateway.bot,
    gateway.systemCleanup,
    gateway.chatCleanup,
    gateway.securityLock,
    gateway.hostIdentityService,
  );
  gateway.executionController = new TelegramExecutionController(
    {
      taskManager,
      logRepo,
      executionGateway: gateway.executionGateway,
      auditLogger: gateway.auditLogger,
      permissionService: gateway.permissionService,
      persistTask: (task) => persistTask(taskManager, task),
      applyPersistedPermissionPolicies: (task, executor) =>
        gateway.permissionController.applyPersistedPermissionPolicies(
          task,
          executor,
        ),
      buildPermissionKeyboard: gateway.buildPermissionKeyboard.bind(gateway),
      formatPermissionCreatedMessage:
        gateway.permissionController.formatPermissionCreatedMessage.bind(
          gateway.permissionController,
        ),
      createExternalExecutorPermissionRequest: (task, result) =>
        createExternalExecutorPermissionRequest(
          {
            taskManager,
            permissionService: gateway.permissionService,
            resolveRuntimeAdapterRole: (currentTask) =>
              gateway.botGatewaySupport.resolveRuntimeAdapterRole(currentTask),
            resolveApprovedExternalAccessPath: (currentResult) =>
              gateway.botGatewaySupport.resolveApprovedExternalAccessPath(
                currentResult,
              ),
            toWslPath: (targetPath) =>
              gateway.botGatewaySupport.toWslPath(targetPath),
          },
          task,
          result as never,
        ),
      createAiStudioPermissionRequest: (task, result) =>
        createAiStudioPermissionRequest(
          {
            taskManager,
            permissionService: gateway.permissionService,
          },
          task,
          result as never,
        ),
    },
    gateway.runtimeComposition.getToolRuntime(),
  );
  gateway.chainController = new TelegramChainController({
    parser: gateway.parser,
    processTextMessage: (ctx, text) => gateway.processTextMessage(ctx, text),
    truncateForTelegram,
  });
  gateway.pipelineController = new TelegramPipelineController(
    () => new MultiAgentPipeline(
      gateway.executionGateway,
      {
        taskManager,
        workflowRuns: workflowRunService,
      },
    ),
    getDefaultWorkspace,
  );
  gateway.fileDeliveryController = new TelegramFileDeliveryController(
    new FileDeliveryService(),
    {
      permissionService: gateway.permissionService,
      buildPermissionKeyboard:
        gateway.permissionController.buildPermissionKeyboard.bind(
          gateway.permissionController,
        ),
      formatPermissionCreatedMessage:
        gateway.permissionController.formatPermissionCreatedMessage.bind(
          gateway.permissionController,
        ),
    },
  );
  gateway.capabilityController = new TelegramCapabilityController({
    researchController: gateway.researchController,
    pipelineController: gateway.pipelineController,
    inspectionController: gateway.inspectionController,
    fileDeliveryController: gateway.fileDeliveryController,
    opsController: gateway.opsController,
  });
  gateway.hubController = new TelegramHubController({
    zavorthBridgePreferenceStore: gateway.zavorthBridgePreferenceStore,
    permissionService: gateway.permissionService,
    isOperatorModeEnabled: () => gateway.operatorModeService.isEnabled(),
    getHealthStats: () => {
      const monitor = new Monitor(logRepo);
      return monitor.getHealthStats();
    },
    formatSystemStatusReply: gateway.opsController.formatSystemStatusReply.bind(
      gateway.opsController,
    ) as never,
    formatModelsReply: gateway.opsController.formatModelsReply.bind(
      gateway.opsController,
    ),
    formatPermissionList:
      gateway.permissionController.formatPermissionList.bind(
        gateway.permissionController,
      ),
    handleZavorthControl: gateway.opsController.handleZavorthControl.bind(
      gateway.opsController,
    ),
    handleOperationalMode: gateway.opsController.handleOperationalMode.bind(
      gateway.opsController,
    ),
    handleWslCommand: gateway.opsController.handleWslCommand.bind(
      gateway.opsController,
    ),
    handleAudit: gateway.opsController.handleAudit.bind(gateway.opsController),
    renderHelpCard: gateway.menuController.renderHelpCard.bind(
      gateway.menuController,
    ),
  });
  gateway.skillCatalogController = new TelegramSkillCatalogController();
  gateway.zavorthBridgeController = new TelegramZavorthBridgeController({
    taskManager,
    zavorthBridgeControlService: gateway.zavorthBridgeControlService,
    zavorthBridgePromptService: gateway.zavorthBridgePromptService,
    zavorthBridgePreferenceStore: gateway.zavorthBridgePreferenceStore,
    capabilityLifecycleService: gateway.capabilityLifecycleService,
    permissionService: gateway.permissionService,
    botApi: gateway.bot.api,
    persistTask: (task) => persistTask(taskManager, task),
    truncateForTelegram,
    createPermissionRequest: (task, startResult, completion) =>
      createZavorthBridgePermissionRequest(
        {
          permissionService: gateway.permissionService,
        },
        task,
        startResult,
        completion,
      ),
    formatPermissionCreatedMessage:
      gateway.permissionController.formatPermissionCreatedMessage.bind(
        gateway.permissionController,
      ),
    buildPermissionKeyboard:
      gateway.permissionController.buildPermissionKeyboard.bind(
        gateway.permissionController,
      ),
    shortPermissionId: gateway.permissionController.shortPermissionId.bind(
      gateway.permissionController,
    ),
    runResearchFallback: (query) => deepSearchService.research(query),
  });
}
