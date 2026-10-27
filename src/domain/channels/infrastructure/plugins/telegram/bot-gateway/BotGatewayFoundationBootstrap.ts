import { logger } from '../../../../../../logger.js';
import { Bot } from 'grammy';
import { ChannelCommandParser } from '../../../../../../domain/channels/application/commands/ChannelCommandParser.js';
import { AudioHandler } from '../AudioHandler.js';
import { VideoHandler } from '../../../../../../domain/channels/infrastructure/telegram/media/VideoHandler.js';
import { OutputStageService } from '../../../../../surface/application/OutputStageService.js';
import { LogRepository } from '../../../../../../shared/infrastructure/storage/LogRepository.js';
import { LocalExecutor } from '../../../../../../domain/execution/infrastructure/executors/LocalExecutor.js';
import { ExecutionGateway } from '../../../../../../domain/execution/infrastructure/gateway/ExecutionGateway.js';
import { ExternalAgentGatewayExecutorAdapter } from '../../../../../../domain/execution/infrastructure/executors/ExternalAgentGatewayExecutorAdapter.js';
import type { ZavorthExternalAgentGatewayService } from '../../../../../execution/application/ZavorthExternalAgentGatewayService.js';
import { SwarmExecutor } from '../../../../../../domain/execution/infrastructure/executors/SwarmExecutor.js';
import { AuditLogger } from '../../../../../observability/monitoring/AuditLogger.js';

function resolveExternalAgentGateway(): ZavorthExternalAgentGatewayService | null {
  try {
    if (ServiceRegistry.has(ServiceTokens.ExternalAgentGateway)) {
      return ServiceRegistry.get(ServiceTokens.ExternalAgentGateway);
    }
  } catch {
    return null;
  }
  return null;
}
import { ZavorthBridgePreferenceStore } from '../../../../../../domain/execution/agents/ZavorthBridgePreferenceStore.js';
import { ZavorthBridgeControlService } from '../../../../../../application/services/ZavorthBridgeControlService.js';
import { ZavorthBridgePromptService } from '../../../../../../application/services/ZavorthBridgePromptService.js';
import { WslControlService } from '../../../../../../application/services/WslControlService.js';
import { SystemCleanupService } from '../../../../../../application/services/SystemCleanupService.js';
import { ChatCleanupService } from '../../../cleanup/ChatCleanupService.js';
import { PermissionService } from '../../../../../../domain/security/application/services/PermissionService.js';
import { SecurityLockService } from '../../../../../../domain/governance/application/services/SecurityLockService.js';
import { FunGamesService } from '../../../../../../application/services/FunGamesService.js';
import { WelcomeService } from '../../../../../../application/services/WelcomeService.js';
import { AntiSpamService } from '../../../../../governance/application/AntiSpamService.js';
import { MessageFilterService } from '../../../../../../application/services/MessageFilterService.js';
import { WarnService } from '../../../../../../application/services/WarnService.js';
import { GroupStatsService } from '../../../../../../application/services/GroupStatsService.js';
import { RuntimeDiagnosticsService } from '../../../../../../domain/governance/infrastructure/health/RuntimeDiagnosticsService.js';
import { RuntimeCompositionService } from '../../../../../infrastructure/application/RuntimeCompositionService.js';
import { WorkspaceProfileService } from '../../../../../workspace/application/WorkspaceProfileService.js';
import { WorkspaceCommandService } from '../../../../../workspace/application/WorkspaceCommandService.js';
import { HostIdentityService } from '../../../../../../application/services/HostIdentityService.js';
import { resolveSurfaceProjection } from '../../../../domain/ports/ISurfaceProjection.js';
import type { ISurfaceProjection } from '../../../../domain/ports/ISurfaceProjection.js';
import { CapabilityLifecycleService } from '../../../../../ecosystem/application/CapabilityLifecycleService.js';
import { RuntimeProfileService } from '../../../../../../domain/execution/infrastructure/scheduler/RuntimeProfileService.js';
import { SupervisedRuntimeNotificationService } from '../../../../../execution/application/SupervisedRuntimeNotificationService.js';
import { TelegramChannelContractService } from '../TelegramChannelContractService.js';
import { createTelegramHoneypotMonitor } from './BotGatewayHoneypotBootstrap.js';
import { ServiceRegistry } from '../../../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../../../bootstrap/ServiceTokens.js';
import type { BotGatewayRuntimeOptions } from './BotGatewayBootstrapTypes.js';
import type { TaskManager } from '../../../../../../domain/execution/orchestrator/TaskManager.js';
import type { ContextEngine } from '../../../../../memory/application/context-engine/ContextEngine.js';
import type { LegacyUnifiedGatewayAdapter } from '../../../../../memory/application/context-engine/LegacyUnifiedGatewayAdapter.js';
import type { ZavorthAgentGateway } from '../../../../../../runtime/agent/index.js';
import type { TelemetryRuntimeService } from '../../../../../governance/infrastructure/telemetry/TelemetryRuntimeService.js';
import type { HoneypotMonitor } from '../../../../../observability/monitoring/HoneypotMonitor.js';

type BotGatewayFoundationTarget = {
  telegramLiveEnabled: boolean;
  bot: Bot;
  parser: ChannelCommandParser;
  audioHandler: AudioHandler;
  videoHandler: VideoHandler;
  zavorthBridgePreferenceStore: ZavorthBridgePreferenceStore;
  outputStage: OutputStageService;
  hostIdentityService: HostIdentityService;
  zavorthBridgeControlService: ZavorthBridgeControlService;
  zavorthBridgePromptService: ZavorthBridgePromptService;
  runtimeComposition: RuntimeCompositionService;
  contextEngine: ContextEngine | null;
  legacyUnifiedGateway: LegacyUnifiedGatewayAdapter | null;
  agentGateway: ZavorthAgentGateway | null;
  runtimeProfileService: RuntimeProfileService;
  capabilityLifecycleService: CapabilityLifecycleService;
  telegramChannelContractService: TelegramChannelContractService;
  telemetryRuntime: TelemetryRuntimeService;
  supervisedRuntimeNotificationService: SupervisedRuntimeNotificationService;
  surfaceIdentityService: ISurfaceProjection;
  executionGateway: ExecutionGateway;
  auditLogger: AuditLogger;
  wslControl: WslControlService;
  systemCleanup: SystemCleanupService;
  chatCleanup: ChatCleanupService;
  permissionService: PermissionService;
  securityLock: SecurityLockService;
  honeypot: HoneypotMonitor;
  funGamesService: FunGamesService;
  welcomeService: WelcomeService;
  antiSpamService: AntiSpamService;
  messageFilterService: MessageFilterService;
  warnService: WarnService;
  groupStatsService: GroupStatsService;
  runtimeDiagnostics: RuntimeDiagnosticsService;
  workspaceProfileService: WorkspaceProfileService;
  workspaceCommandService: WorkspaceCommandService;
  taskManager: TaskManager;
  logRepo: LogRepository;
};

export function initializeBotGatewayFoundation(
  gateway: BotGatewayFoundationTarget,
  token: string,
  logRepo: LogRepository,
  runtimeComposition?: RuntimeCompositionService,
  runtimeOptions?: BotGatewayRuntimeOptions,
): void {
  // Grammy rejects empty tokens at construction. When Telegram is not configured,
  // still build BotGateway so the web control surface can boot; live polling must
  // not start until a real TELEGRAM_BOT_TOKEN is present.
  const resolvedToken = String(token || '').trim();
  gateway.telegramLiveEnabled = resolvedToken.length > 0;
  if (!gateway.telegramLiveEnabled) {
    logger.warn(
      'Telegram bot token is empty — control surface boots without live Telegram polling.',
    );
  }
  gateway.bot = new Bot(
    resolvedToken || '0:TELEGRAM_DISABLED_LOCAL_BOOT',
  );
  gateway.parser = new ChannelCommandParser();
  gateway.audioHandler = new AudioHandler();
  gateway.videoHandler = new VideoHandler(gateway.audioHandler);
  gateway.zavorthBridgePreferenceStore = new ZavorthBridgePreferenceStore();
  gateway.outputStage = new OutputStageService({
    audioHandler: gateway.audioHandler,
    preferenceStore: gateway.zavorthBridgePreferenceStore,
  });
  gateway.hostIdentityService = new HostIdentityService();
  gateway.zavorthBridgeControlService = new ZavorthBridgeControlService();
  gateway.zavorthBridgePromptService = new ZavorthBridgePromptService(logRepo);
  gateway.runtimeComposition = runtimeComposition || new RuntimeCompositionService();
  gateway.contextEngine = runtimeOptions?.contextEngine || null;
  gateway.legacyUnifiedGateway = runtimeOptions?.legacyUnifiedGateway || null;
  gateway.agentGateway = runtimeOptions?.agentGateway || null;
  gateway.runtimeProfileService =
    runtimeOptions?.runtimeProfileService || new RuntimeProfileService();
  gateway.capabilityLifecycleService =
    runtimeOptions?.capabilityLifecycleService ||
    new CapabilityLifecycleService({
      runtimeProfileService: gateway.runtimeProfileService,
    });
  gateway.telegramChannelContractService =
    runtimeOptions?.telegramChannelContractService || new TelegramChannelContractService();
  gateway.telemetryRuntime = gateway.runtimeComposition.getTelemetryRuntime();
  gateway.supervisedRuntimeNotificationService =
    new SupervisedRuntimeNotificationService();
  gateway.surfaceIdentityService = resolveSurfaceProjection();

  gateway.executionGateway = new ExecutionGateway(
    logRepo,
    undefined,
    undefined,
    gateway.telemetryRuntime,
  );
  gateway.executionGateway.setHostIdentityService(gateway.hostIdentityService);
  const executionTierGuard = (gateway.executionGateway as unknown as { getActiveGuard?: () => unknown }).getActiveGuard?.();
  if (typeof (gateway.runtimeComposition as unknown as { setTierGuard?: (g: unknown) => void }).setTierGuard === 'function') {
    (gateway.runtimeComposition as unknown as { setTierGuard: (g: unknown) => void }).setTierGuard(executionTierGuard);
  }
  gateway.executionGateway.registerExecutor('local', new LocalExecutor());
  gateway.executionGateway.registerExecutor('local_executor', new LocalExecutor());

  const agentGateway = resolveExternalAgentGateway();
  if (agentGateway) {
    const agentProfiles: Array<{ profileId: string; executorName: string }> = [
      { profileId: 'codex-cli', executorName: 'codex' },
      { profileId: 'gemini-cli', executorName: 'gemini_cli' },
      { profileId: 'ai-studio', executorName: 'aistudio' },
      { profileId: 'gemini-managed-agent', executorName: 'gemini_managed_agent' },
      { profileId: 'jules', executorName: 'jules' },
      { profileId: 'stitch', executorName: 'stitch' },
      { profileId: 'claude-code', executorName: 'claude_code' },
      { profileId: 'opencode-cli', executorName: 'opencode' },
    ];
    for (const { profileId, executorName } of agentProfiles) {
      gateway.executionGateway.registerExecutor(
        executorName,
        new ExternalAgentGatewayExecutorAdapter({ profileId, gateway: agentGateway, executorName }),
      );
    }
  } else {
    logger.warn('[BotGatewayFoundation] External agent gateway not available; vendor-specific executors not registered.');
  }

  gateway.executionGateway.registerExecutor(
    'swarm',
    new SwarmExecutor(
      gateway.runtimeComposition.getLlmRuntime(),
    ),
  );

  gateway.auditLogger = ServiceRegistry.has(ServiceTokens.OperatorAuditLogger)
    ? ServiceRegistry.get(ServiceTokens.OperatorAuditLogger)
    : new AuditLogger();
  gateway.auditLogger
    .init()
    .catch((error: Error) =>
      logger.error('AuditLogger init error:', error.message),
    );

  gateway.wslControl = ServiceRegistry.has(ServiceTokens.OperatorWslControlService)
    ? ServiceRegistry.get(ServiceTokens.OperatorWslControlService)
    : new WslControlService();
  gateway.systemCleanup = new SystemCleanupService();
  gateway.chatCleanup = new ChatCleanupService();
  gateway.permissionService = ServiceRegistry.has(ServiceTokens.OperatorSurfacePermissionService)
    ? ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService)
    : new PermissionService(
      undefined,
      gateway.telemetryRuntime,
    );
  gateway.securityLock = ServiceRegistry.has(ServiceTokens.OperatorSecurityLockService)
    ? ServiceRegistry.get(ServiceTokens.OperatorSecurityLockService)
    : new SecurityLockService();
  gateway.honeypot = createTelegramHoneypotMonitor(gateway);
  gateway.honeypot.start();

  gateway.funGamesService = new FunGamesService();
  gateway.welcomeService = new WelcomeService();
  gateway.antiSpamService = new AntiSpamService();
  gateway.messageFilterService = new MessageFilterService();
  gateway.warnService = new WarnService();
  gateway.groupStatsService = new GroupStatsService();
  gateway.runtimeDiagnostics = ServiceRegistry.has(ServiceTokens.RuntimeDiagnosticsService)
    ? ServiceRegistry.get(ServiceTokens.RuntimeDiagnosticsService)
    : new RuntimeDiagnosticsService(
      gateway.taskManager,
      gateway.logRepo,
    );
  gateway.workspaceProfileService = new WorkspaceProfileService();
  gateway.workspaceCommandService = new WorkspaceCommandService();
}
