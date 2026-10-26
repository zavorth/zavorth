import { config } from '../shared/config/index.js';
import { logger } from '../logger.js';
import { ProcessLockService } from '../domain/governance/application/services/ProcessLockService.js';
import { Database } from '../shared/infrastructure/storage/Database.js';
import { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import { TaskRepository } from '../shared/infrastructure/storage/TaskRepository.js';

export type FoundationStorage = {
  processLock: ProcessLockService;
  logRepo: LogRepository;
  taskRepo: TaskRepository;
};

/**
 * Storage initialization: the single-instance process lock for the runtime,
 * the SQLite database singleton and the log/task repositories on top of it.
 */
export async function initializeFoundationStorage(): Promise<FoundationStorage> {
  const processLock = new ProcessLockService(config.processLockFile);
  processLock.acquire('zavorth-runtime');
  process.on('exit', () => processLock.release());

  await Database.getInstance();
  const logRepo = new LogRepository();
  const taskRepo = new TaskRepository();
  await logRepo.init();
  await taskRepo.init();
  logger.info('[BOOT] storage-ready');

  return { processLock, logRepo, taskRepo };
}
