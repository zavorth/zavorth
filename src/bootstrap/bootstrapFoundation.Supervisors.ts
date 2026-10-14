/**
 * Foundation runtime supervisor wiring (bootstrap sub-module).
 *
 * Builds the system monitor and orchestrator recovery manager so the
 * foundation composition root stays within the wiring import ceiling.
 */

import { Monitor } from '../monitoring/Monitor.js';
import { RecoveryManager } from '../orchestrator/RecoveryManager.js';
import type { TaskManager } from '../orchestrator/TaskManager.js';
import type { LogRepository } from '../storage/LogRepository.js';

export function createFoundationSupervisors(
  taskManager: TaskManager,
  logRepo: LogRepository,
): { monitor: Monitor; recovery: RecoveryManager } {
  const monitor = new Monitor(logRepo);
  const recovery = new RecoveryManager(taskManager, logRepo);
  return { monitor, recovery };
}
