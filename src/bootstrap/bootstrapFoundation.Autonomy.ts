import path from 'node:path';
import { GoalLoopDaemonService } from '../../src/domain/execution/infrastructure/goal-loop/GoalLoopDaemonService.js';
import { GoalLoopService } from '../../src/domain/execution/application/services/GoalLoopService.js';
import { GoalLoopWorkerService } from '../../src/domain/execution/application/services/GoalLoopWorkerService.js';
import { GoalPlaneService } from '../../src/domain/execution/application/services/GoalPlaneService.js';
import { bindAutonomySchedulePlane } from '../../src/domain/execution/application/services/AutonomySchedulePlane.js';
import { AutonomyRoutineWorkerService } from '../domain/execution/application/services/AutonomyRoutineWorkerService.js';
import { TaskPlaneService } from '../../src/domain/execution/application/services/TaskPlaneService.js';
import { ZavorthOperationalStateDbService } from '../../src/domain/execution/application/services/ZavorthOperationalStateDbService.js';
import { registerLlmScheduleResolver } from '../../src/domain/execution/application/services/scheduling/NaturalScheduleParser.js';
import { LlmScheduleResolverService } from '../../src/domain/execution/application/services/scheduling/LlmScheduleResolverService.js';
import { resolveSchedulerEngineOnce } from '../../src/domain/execution/infrastructure/composition/SchedulerEngineComposition.js';
import { ZavorthMemoryLearningLoopService } from '../domain/memory/application/ZavorthMemoryLearningLoopService.js';
import { createMemoryDreamTickListener } from '../domain/memory/application/dreaming/index.js';
import { MnemosDreamConsolidationService } from '../domain/memory/application/services/MnemosDreamConsolidationService.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import type { ZavorthAgentGateway } from '../domain/execution/infrastructure/agent/index.js';
import { loadAutomationsYaml } from '../shared/config/automationsGate.js';
import { yamlFirst } from '../shared/config/yamlPrecedence.js';
import { config } from '../shared/config/index.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import { UserModelFactStore } from '../domain/memory/user-model/UserModelFactStore.js';
import { UserModelDocumentImportService } from '../domain/memory/user-model/UserModelDocumentImportService.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { UnifiedSchedulerBrakeService } from '../../src/domain/execution/application/services/scheduler/UnifiedSchedulerBrakeService.js';
import { UnifiedSchedulerBrakeToken } from './unifiedSchedulerBrakeToken.js';
import type { MaintenanceAutomationService } from '../domain/execution/infrastructure/action/MaintenanceAutomationService.js';
import { logger } from '../logger.js';

export type FoundationAutonomyPlanes = {
  goalLoopDaemon: GoalLoopDaemonService | null;
};

/**
 * Autonomy planes: the shared task and schedule plane storage, the LLM-backed
 * natural-language schedule resolver, the governed scheduler engine in
 * listener-only mode, and, when enabled, the goal loop daemon together with its
 * worker and the materialized-routine worker.
 */
export function wireAutonomyPlanes(services: {
  logRepo: LogRepository;
  agentGateway: ZavorthAgentGateway;
  maintenance: Pick<MaintenanceAutomationService, 'disable' | 'enable' | 'getStatus'>;
}): FoundationAutonomyPlanes {
  const { logRepo, agentGateway, maintenance } = services;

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

  // One brake for every recurring-work system (U0.1): the engine kill switch,
  // the autonomy plane kill switch and the maintenance cycle's persisted
  // enabled flag. Registered lazily so importing this module constructs
  // nothing; the /automation command resolves it on first execution.
  ServiceRegistry.registerOnce(UnifiedSchedulerBrakeToken, () => new UnifiedSchedulerBrakeService({
    engine: resolveSchedulerEngineOnce(),
    autonomyPlane: sharedSchedulePlane,
    maintenance,
  }));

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

  // Memory dreaming rides the same tick: recurring session knowledge earns a
  // durable persistent twin every sweep interval, gated by origin trust.
  resolveSchedulerEngineOnce().registerTickListener(createMemoryDreamTickListener({
    memoryLoop: new ZavorthMemoryLearningLoopService(),
  }));

  try {
    MnemosDreamConsolidationService.getInstance({ autoAttachChatStream: true }).startIdleMonitor();
  } catch (error: unknown) {
    logger.warn('[BOOT] MnemosDreamConsolidationService skipped:', error);
  }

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
      stateDbFactory: (runtime) => new ZavorthOperationalStateDbService(runtime),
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
  } else if (yamlFirst(null, process.env.ZAVORTH_GOAL_LOOP_DAEMON_ENABLED, 'ZAVORTH_GOAL_LOOP_DAEMON_ENABLED', 'automations.goalLoopDaemonEnabled', (raw: string) => (raw || 'true').toLowerCase(), 'true') === 'false') {
    logRepo.log(
      'info',
      'GoalLoopDaemon',
      'Goal Loop daemon disabled by ZAVORTH_GOAL_LOOP_DAEMON_ENABLED=false.',
    );
  } else {
    logRepo.log('info', 'GoalLoopDaemon', 'Goal Loop daemon disabled.');
  }

  return { goalLoopDaemon };
}

export function initializeUserModelPipeline(logRepo: LogRepository): void {
  const factStore = new UserModelFactStore({
    dataDir: path.join(config.projectRoot, 'data', 'runtime', 'user-model'),
  });
  const documentImportService = new UserModelDocumentImportService({
    projectRoot: config.projectRoot,
    factStore,
  });
  void documentImportService.runImport().catch((err: unknown) => {
    logger.warn('UserModelDocumentImportService startup migration skipped', {
      error: err instanceof Error ? err.message : String(err),
    });
  });
  logRepo.log('info', 'UserModelCoreV2', 'User Model Core v2 active with real-time trajectory reflection.');
}