import { config } from '../shared/config/index.js';
import { createBootstrapToolRuntime } from './bootstrapToolRuntime.js';
import { loadAutomationsYaml } from '../shared/config/automationsGate.js';
import { yamlFirst } from '../shared/config/yamlPrecedence.js';
import { logger } from '../logger.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { TaskManager } from '../domain/execution/orchestrator/TaskManager.js';
import { Database } from '../shared/infrastructure/storage/Database.js';
import { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import { TaskRepository } from '../shared/infrastructure/storage/TaskRepository.js';
import { AIGatewayProxyService } from '../domain/gateway/application/AIGatewayProxyService.js';
import { AIGatewaySidecarService } from '../domain/gateway/application/AIGatewaySidecarService.js';
import { CapabilityLifecycleService } from '../domain/ecosystem/application/CapabilityLifecycleService.js';
import { ConfigVersioningService } from '../domain/infrastructure/application/ConfigVersioningService.js';
import { RuntimeArtifactMaintenanceService } from '../domain/workspace/application/RuntimeArtifactMaintenanceService.js';
import { RuntimeLogMaintenanceService } from '../domain/infrastructure/application/RuntimeLogMaintenanceService.js';
import { RuntimeProfileService } from '../../src/domain/execution/infrastructure/scheduler/RuntimeProfileService.js';
import { TerminalSidecarService } from '../../src/domain/surface/infrastructure/terminal/TerminalSidecarService.js';
import {
  bindVoiceSteeringToAgentGateway,
} from '../domain/channels/voice/VoiceSteeringBootstrap.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import path from 'node:path';
import {
  getProductSurfaceRuntime,
  type ProductSurfaceToolExecution,
} from '../domain/surface/application/ZavorthProductSurfaceRuntimeService.js';
import {
  ZavorthAgentGateway,
  createDefaultAgentRunStore,
  createDefaultAgentWorkflowQueueStore,
} from '../domain/execution/infrastructure/agent/index.js';
import { Monitor } from '../domain/observability/monitoring/Monitor.js';
import { RecoveryManager } from '../domain/execution/orchestrator/RecoveryManager.js';
import { runCapabilityPreflightWiring } from './bootstrapFoundation.Preflight.js';
import { initializeFoundationStorage } from './bootstrapFoundation.Storage.js';
import { createFoundationCoreServices } from './bootstrapFoundation.CoreServices.js';
import { createFoundationRuntimeMaintenanceTimer } from './bootstrapFoundation.RuntimeMaintenance.js';
import { wireFoundationContextEngine } from './bootstrapFoundation.ContextEngine.js';
import { createFoundationAgentGateway } from './bootstrapFoundation.AgentGateway.js';
import { wireFoundationMeetingRuntime } from './bootstrapMeetingRuntime.js';
import { wireSessionContinuumCapture } from './bootstrapFoundation.TurnCapture.js';
import { wireAutonomyPlanes, initializeUserModelPipeline } from './bootstrapFoundation.Autonomy.js';
import { initializeFoundationBootIntegrations, teardownFoundationBootIntegrations } from './bootstrapFoundation.BootIntegrations.js';
import {
  defaultAgentEgressPolicy,
  agentEgressBoundaryPolicy,
  resolveEgressEnforcementMode,
  sentinelEgressEvidenceSink,
} from './sentinelEgressBoundary.js';
import { runCorrelationSweep } from '../domain/security/sentinel/SentinelCorrelationSweep.js';
import { SentinelViolationLedger } from '../domain/security/sentinel/SentinelViolationLedger.js';
import { auditEgressBoundaryInstallation, rememberInstalledBoundary } from '../domain/security/sentinel/EgressBoundaryAudit.js';
import { installAgentEgressGate } from '../domain/security/sentinel/SentinelEgressGate.js';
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
  // The network boundary is installed before any provider client is built,
  // because the OpenAI SDK takes its transport from the global fetch at
  // construction time - a gate installed later would govern nothing.
  installAgentEgressGate(
    agentEgressBoundaryPolicy(),
    sentinelEgressEvidenceSink(),
  );
  // Remembered so the plane can tell later whether it still governs. Installing
  // a boundary and keeping it are different problems, and only the second has
  // a check.
  rememberInstalledBoundary(globalThis.fetch);

  logger.info('[BOOT] storage-init');
  void import('../domain/providers/catalog/DynamicModelCatalogService.js')
    .then(async ({ DynamicModelCatalogService }) => {
      const { createDefaultModelCatalogSource } = await import('../domain/providers/infrastructure/catalog/defaultModelCatalogSource.js');
      return DynamicModelCatalogService.ensureFreshCatalog({ source: createDefaultModelCatalogSource() });
    })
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
    // The correlation sweep, on the same tick as the other maintenance. It
    // was a pure function nobody called, so the system could see a burst and
    // say nothing; running it here is what makes the finding real rather than
    // merely possible.
    onMaintenanceTick: () => {
      runCorrelationSweep({ ledger: SentinelViolationLedger.getInstance() });
      // The boundary audits its own installation. A plane that cannot tell it
      // was displaced is a plane that trusts.
      auditEgressBoundaryInstallation();
    },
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
  const activeProfile = runtimeProfileService.getProfile();
  const toolRuntimeServices = createBootstrapToolRuntime(logRepo, {
    profile: activeProfile,
    deferNonCoreFamilies: activeProfile === 'core',
  });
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
  wireFoundationMeetingRuntime({
    agentGateway,
    workspacePath: config.projectRoot,
    bindings: () => toolRuntimeServices.pluginOs?.wireAdapters.snapshot() || {},
  });

  bindVoiceSteeringToAgentGateway(agentGateway, config.projectRoot);

wireSessionContinuumCapture({ agentGateway, logRepo });

  const { goalLoopDaemon } = wireAutonomyPlanes({ logRepo, agentGateway, maintenance: maintenanceAutomation });

  initializeUserModelPipeline(logRepo);

  initializeFoundationBootIntegrations(logRepo);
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
