import { config } from '../config/index.js';
import { loadAutomationsYaml } from '../config/automationsGate.js';
import { yamlFirst } from '../config/yamlPrecedence.js';
import type { ZavorthAgentGateway } from '../runtime/agent/index.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import { bindAutonomySchedulePlane } from '../services/AutonomySchedulePlane.js';
import { AutonomyRoutineWorkerService } from '../services/AutonomyRoutineWorkerService.js';
import { GoalLoopDaemonService } from '../services/GoalLoopDaemonService.js';
import { GoalLoopService } from '../services/GoalLoopService.js';
import { GoalLoopWorkerService } from '../services/GoalLoopWorkerService.js';
import { resolveSchedulerEngineOnce } from '../services/SchedulerEngineComposition.js';
import { GoalPlaneService } from '../services/GoalPlaneService.js';
import { registerLlmScheduleResolver } from '../services/scheduling/NaturalScheduleParser.js';
import { LlmScheduleResolverService } from '../services/scheduling/LlmScheduleResolverService.js';
import { TaskPlaneService } from '../services/TaskPlaneService.js';
import type { LogRepository } from '../storage/LogRepository.js';

export type FoundationAutonomyPlanes = {
  goalLoopDaemon: GoalLoopDaemonService | null;
};

/**
 * Autonomy planes: the shared task plane and schedule plane storage, the
 * LLM-backed natural language schedule resolver, the governed scheduler
 * engine in listener-only mode and, when enabled, the goal loop daemon with
 * its worker and autonomy routine worker.
 */
export function wireAutonomyPlanes(services: {
  logRepo: LogRepository;
  agentGateway: ZavorthAgentGateway;
}): FoundationAutonomyPlanes {
  const { logRepo, agentGateway } = services;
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
    const schedulePlane = sharedSchedulePlane;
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
      schedulePlane,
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
      `Goal Loop daemon active: interval=${config.goalLoopDaemonIntervalMs}ms maxItems=${config.goalLoopDaemonMaxItems} schedule=${schedulePlane.getStorageDir()}.`,
    );
  } else if (loadAutomationsYaml().goalLoopDaemonEnabled === false) {
    logRepo.log(
      'info',
      'GoalLoopDaemon',
      `Goal Loop daemon desativado por automations.goalLoopDaemonEnabled=false em zavorth.yml (schedule plane remains at ${sharedSchedulePlane.getStorageDir()}).`,
    );
  } else if (yamlFirst(null, process.env.ZAVORTH_GOAL_LOOP_DAEMON_ENABLED, 'ZAVORTH_GOAL_LOOP_DAEMON_ENABLED', 'automations.goalLoopDaemonEnabled', (raw) => (raw || 'true').toLowerCase(), 'true') === 'false') {
    logRepo.log(
      'info',
      'GoalLoopDaemon',
      `Goal Loop daemon desativado por ZAVORTH_GOAL_LOOP_DAEMON_ENABLED=false (schedule plane remains at ${sharedSchedulePlane.getStorageDir()}).`,
    );
  } else {
    logRepo.log(
      'info',
      'GoalLoopDaemon',
      `Goal Loop daemon desativado (schedule plane remains at ${sharedSchedulePlane.getStorageDir()}).`,
    );
  }

  return { goalLoopDaemon };
}
