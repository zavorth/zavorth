import { config } from '../config/index.js';
import { createBootstrapToolRuntime } from './bootstrapToolRuntime.js';
import { loadAutomationsYaml } from '../config/automationsGate.js';
import { yamlFirst } from '../config/yamlPrecedence.js';
import { ZavorthComposeParserService } from '../services/compose/ZavorthComposeParserService.js';
import { AutonomousMemorySessionLifecycleBridge } from '../services/memory/AutonomousMemorySessionLifecycleBridge.js';
import { logger } from '../logger.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { GoalLoopDaemonService } from '../services/GoalLoopDaemonService.js';
import { GoalLoopService } from '../services/GoalLoopService.js';
import { GoalLoopWorkerService } from '../services/GoalLoopWorkerService.js';
import { registerLlmScheduleResolver } from '../services/scheduling/NaturalScheduleParser.js';
import { LlmScheduleResolverService } from '../services/scheduling/LlmScheduleResolverService.js';
import { resolveSchedulerEngineOnce } from '../services/SchedulerEngineComposition.js';
import { GoalPlaneService } from '../services/GoalPlaneService.js';
import { TaskManager } from '../orchestrator/TaskManager.js';
import { bindAutonomySchedulePlane } from '../services/AutonomySchedulePlane.js';
import { AutonomyRoutineWorkerService } from '../services/AutonomyRoutineWorkerService.js';
import { TaskPlaneService } from '../services/TaskPlaneService.js';
import { Database } from '../storage/Database.js';
import { LogRepository } from '../storage/LogRepository.js';
import { TaskRepository } from '../storage/TaskRepository.js';
import { AIGatewayProxyService } from '../services/AIGatewayProxyService.js';
import { AIGatewaySidecarService } from '../services/AIGatewaySidecarService.js';
import { CapabilityLifecycleService } from '../services/CapabilityLifecycleService.js';
import { ConfigVersioningService } from '../services/ConfigVersioningService.js';
import { DiscordBootPolicyService } from '../services/DiscordBootPolicyService.js';
import { MaintenanceAutomationService } from '../services/MaintenanceAutomationService.js';
import { OperationsActionService } from '../services/OperationsActionService.js';
import { PlatformCapabilityService } from '../services/PlatformCapabilityService.js';
import { ProcessLockService } from '../services/ProcessLockService.js';
import { RuntimeArtifactMaintenanceService } from '../services/RuntimeArtifactMaintenanceService.js';
import { RuntimeLogMaintenanceService } from '../services/RuntimeLogMaintenanceService.js';
import { RuntimeProfileService } from '../services/RuntimeProfileService.js';
import { TerminalSidecarService } from '../services/TerminalSidecarService.js';
import { ChannelProgressRuntimeBridgeService } from '../services/ChannelProgressRuntimeBridgeService.js';
import {
  bindVoiceSteeringToAgentGateway,
} from '../services/voice/VoiceSteeringBootstrap.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import path from 'node:path';
import {
  getProductSurfaceRuntime,
  type ProductSurfaceToolExecution,
} from '../services/ZavorthProductSurfaceRuntimeService.js';
import { UserModelFactStore } from '../services/user-model/UserModelFactStore.js';
import { UserModelLegacyMigrationService } from '../services/user-model/UserModelLegacyMigrationService.js';
import { SessionContinuumService, resolveSessionContinuumStorePath } from '../services/SessionContinuumService.js';
import { ModelPickerContractService } from '../domain/providers/index.js';
import { SkillCuratorPlaneService } from '../skills/SkillCuratorPlaneService.js';
import {
  ZavorthAgentGateway,
  createDefaultAgentRunStore,
  createDefaultAgentWorkflowQueueStore,
} from '../runtime/agent/index.js';
import { captureConversationTurn } from '../services/learned-knowledge/ConversationContinuumCapture.js';
import { LearnedKnowledgePlaneService } from '../services/learned-knowledge/index.js';
import { Monitor } from '../monitoring/Monitor.js';
import { RecoveryManager } from '../orchestrator/RecoveryManager.js';
import { runCapabilityPreflightWiring } from './bootstrapFoundation.Preflight.js';
import { initializeFoundationStorage } from './bootstrapFoundation.Storage.js';
import { createFoundationCoreServices } from './bootstrapFoundation.CoreServices.js';
import { createFoundationRuntimeMaintenanceTimer } from './bootstrapFoundation.RuntimeMaintenance.js';
import { wireFoundationContextEngine } from './bootstrapFoundation.ContextEngine.js';
import { createFoundationAgentGateway } from './bootstrapFoundation.AgentGateway.js';
import { wireSessionContinuumCapture } from './bootstrapFoundation.TurnCapture.js';
import { teardownFoundationBootIntegrations } from './bootstrapFoundation.BootIntegrations.js';
import type {
  BootstrapFoundation,
  BootstrapPreflight,
  BootstrapRuntimeServices,
  BootstrapSupervisor,
} from './bootstrapTypes.js';

/**
 * Foundation composition root. This module is the thin coordinator: it keeps
 * the public bootstrap surface (preflight, foundation construction, remote
 * runtime startup) and delegates each construction group to the per-concern
 * bootstrapFoundation.* modules, preserving the exact boot statement order.
 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function runCapabilityPreflight(): BootstrapPreflight {
  return runCapabilityPreflightWiring();
}

export async function initializeBootstrapFoundation(
  preflight: BootstrapPreflight,
  runtimeArtifactMaintenanceService: RuntimeArtifactMaintenanceService,
  runtimeLogMaintenanceService: RuntimeLogMaintenanceService,
): Promise<BootstrapFoundation> {
  logger.info('[BOOT] storage-init');
  void import('../services/providers/catalog/DynamicModelCatalogService.js')
    .then(({ DynamicModelCatalogService }) => DynamicModelCatalogService.ensureFreshCatalog())
    .then((result) => {
      logger.debug('[BOOT] model catalog freshness', result);
    })
    .catch(() => undefined);
  const { processLock, logRepo, taskRepo } = await initializeFoundationStorage();

  const coreServices = createFoundationCoreServices(logRepo);
  const runtimeMaintenance = createFoundationRuntimeMaintenanceTimer({
    runtimeLogMaintenanceService,
    runtimeArtifactMaintenanceService,
    capabilityLifecycleService: coreServices.capabilityLifecycleService,
    skillCuratorPlaneService: coreServices.skillCuratorPlaneService,
    logRepo,
  });
  const {
    runtimeProfileService,
    capabilityLifecycleService,
    configVersioningService,
    maintenanceAutomation,
    skillCuratorPlaneService,
    dormantCapabilityCleanup,
  } = coreServices;

  logRepo.log('info', 'Bootstrap', 'Repositories initialized.');
  logRepo.log(
    'info',
    'Bootstrap',
    `Runtime profile active: ${runtimeProfileService.getProfile()} (policy=${config.zavorthCapabilityPolicy}).`,
  );
  for (const cleanup of dormantCapabilityCleanup) {
    logRepo.log(
      'info',
      'Bootstrap',
      `Dormant capability ${cleanup.capabilityId}: cleaned ${cleanup.removedPaths.length} path(s) at boot.`,
    );
  }
  for (const capability of preflight.capabilities) {
    logRepo.log(
      capability.readiness === 'ready' ? 'info' : 'warn',
      'Bootstrap',
      `Channel ${capability.platform}: ${capability.readiness}/${capability.implementationState} via ${capability.transport}. ${capability.notes.join(' ')}`,
    );
  }

  const taskManager = new TaskManager(taskRepo, logRepo);
  const toolRuntimeServices = createBootstrapToolRuntime(logRepo);
  logRepo.log('info', 'Bootstrap', 'TaskManager unified and tools registered.');
  try {
    if (!process.env.ZAVORTH_TOOL_EXPOSURE_PROFILE) {
      process.env.ZAVORTH_TOOL_EXPOSURE_PROFILE = 'daily-ops';
    }
  } catch {
    /* soft */
  }

  // Await Plugin OS wiring so channel/agent hosts see dynamic capability tools (soft timeout).
  try {
    const waitUntilReady = toolRuntimeServices.pluginOs?.waitUntilReady as
      | ((timeoutMs?: number) => Promise<{ ok?: boolean; timedOut?: boolean; waitedMs?: number }>)
      | undefined;
    if (typeof waitUntilReady === 'function') {
      const timeoutMs = Math.max(0, Number(process.env.ZAVORTH_PLUGIN_OS_READY_TIMEOUT_MS) || 15000);
      const ready = await waitUntilReady(timeoutMs);
      if (ready?.timedOut) {
        logRepo.log(
          'warn',
          'Bootstrap',
          `Plugin OS ready timed out after ${ready.waitedMs ?? timeoutMs}ms (soft-fail; mesh tools still available).`,
        );
      } else {
        logRepo.log('info', 'Bootstrap', 'Plugin OS ready for channel host.');
      }
    }
  } catch (error: unknown) {
    logRepo.log(
      'warn',
      'Bootstrap',
      `Plugin OS ready wait soft-failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const contextEngineRuntime = wireFoundationContextEngine({
    logRepo,
    runtimeComposition: toolRuntimeServices.runtimeComposition,
  });
  const agentGateway = createFoundationAgentGateway(toolRuntimeServices.toolRuntime);

  bindVoiceSteeringToAgentGateway(agentGateway, config.projectRoot);

wireSessionContinuumCapture({ agentGateway, logRepo });

  // Always materialize the shared schedule plane storage (restart survival).
  // Daemon tick is optional; control/cron/action bind this same path when plane is missing.
  const sharedTaskPlane = new TaskPlaneService({
    storePath: `${config.runtimeDir}/task-plane.json`,
    stateDbPath: config.dbPath,
  });
  const sharedSchedulePlane = bindAutonomySchedulePlane({
    runtimeDir: config.runtimeDir,
    taskPlane: sharedTaskPlane,
  });

  // Natural-language schedules are interpreted exclusively by this
  // LLM resolver (registered before the daemon or every tool can resolve text).
  registerLlmScheduleResolver(new LlmScheduleResolverService({
    llmRuntime: getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService(),
  }));

  // The unified governed scheduler engine starts in listener-only mode: its
  // tick hosts registered consumers (persona routines, future planes) while
  // live task dispatch is attached by the surface runtime once a command
  // dispatcher exists. Stopped again by stopRuntimeMaintenance().
  resolveSchedulerEngineOnce().start(null);

  let goalLoopDaemon: GoalLoopDaemonService | null = null;
  if (config.goalLoopDaemonEnabled) {
    const taskPlane = sharedTaskPlane;
    const goalPlane = new GoalPlaneService({
      storePath: `${config.runtimeDir}/goal-plane.json`,
      taskPlane,
      stateDbPath: config.dbPath,
    });
    const goalLoop = new GoalLoopService({
      goalPlane,
      taskPlane,
      stateDbPath: config.dbPath,
      llmRuntime: getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService(),
    });
    const goalLoopWorker = new GoalLoopWorkerService({
      goalPlane,
      taskPlane,
      loop: goalLoop,
      agentRunner: {
        run: (request, options) => agentGateway.handle(request, options),
      },
      stateDbPath: config.dbPath,
    });
    // Materialized autonomy routine tasks run through the same
    // agent gateway, gated by risk level inside the worker.
    const autonomyRoutineWorker = new AutonomyRoutineWorkerService({
      taskPlane,
      agentRunner: {
        run: (request, options) => agentGateway.handle(request, options),
      },
      stateDbPath: config.dbPath,
    });
    goalLoopDaemon = new GoalLoopDaemonService({
      taskPlane,
      worker: goalLoopWorker,
      routineWorker: autonomyRoutineWorker,
      schedulePlane: sharedSchedulePlane,
      stateDbPath: config.dbPath,
    });
    goalLoopDaemon.start({
      daemonId: 'bootstrap-goal-loop-daemon',
      intervalMs: config.goalLoopDaemonIntervalMs,
      leaseMs: config.goalLoopDaemonLeaseMs,
      staleAfterMs: config.goalLoopDaemonStaleAfterMs,
      maxItems: config.goalLoopDaemonMaxItems,
    });
    logRepo.log(
      'info',
      'GoalLoopDaemon',
      `Goal Loop daemon active: interval=${config.goalLoopDaemonIntervalMs}ms maxItems=${config.goalLoopDaemonMaxItems}.`,
    );
  } else if (loadAutomationsYaml().goalLoopDaemonEnabled === false) {
    logRepo.log(
      'info',
      'GoalLoopDaemon',
      'Goal Loop daemon disabled by automations.goalLoopDaemonEnabled=false in zavorth.yml.',
    );
  } else if (yamlFirst(null, process.env.ZAVORTH_GOAL_LOOP_DAEMON_ENABLED, 'ZAVORTH_GOAL_LOOP_DAEMON_ENABLED', 'automations.goalLoopDaemonEnabled', (raw) => (raw || 'true').toLowerCase(), 'true') === 'false') {
    logRepo.log(
      'info',
      'GoalLoopDaemon',
      'Goal Loop daemon disabled by ZAVORTH_GOAL_LOOP_DAEMON_ENABLED=false.',
    );
  } else {
    logRepo.log('info', 'GoalLoopDaemon', 'Goal Loop daemon disabled.');
  }

  const factStore = new UserModelFactStore({
    dataDir: path.join(config.projectRoot, 'data', 'runtime', 'user-model'),
  });
  const migrationService = new UserModelLegacyMigrationService({
    projectRoot: config.projectRoot,
    factStore,
  });
  void migrationService.runMigration().catch((err: unknown) => {
    logger.warn('UserModelLegacyMigrationService startup migration skipped', {
      error: err instanceof Error ? err.message : String(err),
    });
  });
  logRepo.log('info', 'UserModelCoreV2', 'User Model Core v2 active with real-time trajectory reflection.');

  const composeConfig = ZavorthComposeParserService.initializeFromProjectRoot(config.projectRoot);
  if (composeConfig) {
    logRepo.log(
      'info',
      'ComposeStack',
      `Loaded declarative compose stack "${composeConfig.name}" v${composeConfig.version}.`,
    );
  }

  AutonomousMemorySessionLifecycleBridge.initialize(config.projectRoot);
  logRepo.log('info', 'AutonomousMemory', 'Autonomous memory session lifecycle bridge active.');

  return {
    ...preflight,
    ...toolRuntimeServices,
    ...contextEngineRuntime,
    agentGateway,
    processLock,
    logRepo,
    taskManager,
    runtimeProfileService,
    capabilityLifecycleService,
    configVersioningService,
    maintenanceAutomation,
    skillCuratorPlaneService,
    stopRuntimeMaintenance() {
      teardownFoundationBootIntegrations();
      goalLoopDaemon?.stop({ daemonId: 'bootstrap-goal-loop-daemon' });
      if (ServiceRegistry.has(ServiceTokens.SchedulerEngine)) {
        ServiceRegistry.get(ServiceTokens.SchedulerEngine).stop();
      }
      runtimeMaintenance.stop();
    },
  };
}

export async function startRemoteRuntimeServices(
  foundation: BootstrapFoundation,
  supervisor: BootstrapSupervisor,
): Promise<BootstrapRuntimeServices> {
  supervisor.updateProgress('sidecars');
  logger.info('[BOOT] sidecars');

  const aiGatewaySidecar = new AIGatewaySidecarService(foundation.logRepo);
  const aiGatewayGateway = new AIGatewayProxyService();
  const terminalSidecar = new TerminalSidecarService(foundation.logRepo);
  const remoteBootEnabled = foundation.capabilityLifecycleService.shouldBootCapability('remote');

  if (remoteBootEnabled) {
    foundation.capabilityLifecycleService.markCapabilityState(
      'remote',
      'provisioning',
      'Inicializando sidecars remotos do profile current.',
    );
    void aiGatewaySidecar.start().catch((error: unknown) => {
      const message = errorMessage(error);
      foundation.capabilityLifecycleService.markCapabilityState(
        'remote',
        'degraded',
        `Failed to start AIGateway sidecar: ${message}`,
      );
      foundation.logRepo.log(
        'warn',
        'AIGatewaySidecar',
        `Failed to start the AIGateway sidecar during main bootstrap: ${message}`,
      );
    });
  } else {
    foundation.capabilityLifecycleService.markCapabilityState(
      'remote',
      'dormant',
      `Profile ${foundation.runtimeProfileService.getProfile()} kept remote sidecars dormant.`,
    );
    foundation.logRepo.log(
      'info',
      'AIGatewaySidecar',
      `Profile ${foundation.runtimeProfileService.getProfile()} does not start remote sidecars at boot.`,
    );
  }

  if (remoteBootEnabled) {
    const gatewayHealthUrl = `${trimTrailingSlashes(config.zavorthAIGatewayGatewayBaseUrl)}/health`;
    if (await supervisor.isHttpHealthy(gatewayHealthUrl)) {
      foundation.capabilityLifecycleService.markCapabilityState('remote', 'active', 'AIGateway detected as healthy.');
      foundation.logRepo.log(
        'info',
        'AIGatewayGateway',
        'AIGateway gateway already online in another process.',
      );
    } else {
      foundation.capabilityLifecycleService.markCapabilityState(
        'remote',
        'ready',
        'AIGateway gateway was not online; the remote sidecar remains available on demand.',
      );
      foundation.logRepo.log(
        'warn',
        'AIGatewayGateway',
        'AIGateway own gateway was not online during main bootstrap; it can be started on demand by the operational launcher.',
      );
    }

    void terminalSidecar.start().catch((error: unknown) => {
      const message = errorMessage(error);
      foundation.capabilityLifecycleService.markCapabilityState(
        'remote',
        'degraded',
        `Failed to start ZavorthBridge remote sidecar: ${message}`,
      );
      foundation.logRepo.log(
        'warn',
        'ZavorthTerminalSidecar',
        `Failed to start the ZavorthBridge remote sidecar during main bootstrap: ${message}`,
      );
    });
  }

  logger.info('[BOOT] sidecars-ready');
  supervisor.updateProgress('mcp-runtime');
  logger.info('[BOOT] mcp-runtime');
  await foundation.mcpRuntime.start();
  logger.info('[BOOT] mcp-runtime-ready');

  const sysMonitor = new Monitor(foundation.logRepo);
  sysMonitor.startHeartbeat();

  supervisor.updateProgress('boot-recovery');
  logger.info('[BOOT] boot-recovery');
  const recovery = new RecoveryManager(foundation.taskManager, foundation.logRepo);
  await recovery.runBootRecovery();
  logger.info('[BOOT] boot-recovery-ready');

  return {
    aiGatewaySidecar,
    aiGatewayGateway,
    terminalSidecar,
    sysMonitor,
  };
}

export function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charAt(end - 1) === '/') {
    end -= 1;
  }
  return value.slice(0, end);
}
