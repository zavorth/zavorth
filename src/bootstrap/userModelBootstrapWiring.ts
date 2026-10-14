/**
 * User-model bootstrap wiring (autonomy sub-module).
 *
 * Moves the user-model pipeline initialization out of the autonomy foundation
 * so the bootstrap stays within the composition-root import ceiling.
 */

import path from 'node:path';

import { UserModelFactStore } from '../services/user-model/UserModelFactStore.js';
import { UserModelLegacyMigrationService } from '../services/user-model/UserModelLegacyMigrationService.js';
import { config } from '../config/index.js';
import { logger } from '../logger.js';
import type { LogRepository } from '../storage/LogRepository.js';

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
