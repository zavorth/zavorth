import path from 'node:path';
import { config } from '../config/index.js';
import { logger } from '../logger.js';
import { UserModelFactStore } from '../services/user-model/UserModelFactStore.js';
import { UserModelLegacyMigrationService } from '../services/user-model/UserModelLegacyMigrationService.js';
import type { LogRepository } from '../storage/LogRepository.js';

/**
 * User Model Core v2: the fact store plus the legacy migration kicked off
 * in the background (soft-fail so a migration error never blocks boot).
 */
export function initializeUserModelPipeline(logRepo: LogRepository): void {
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
}
