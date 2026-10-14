/**
 * User-model mnemos bridge wiring (core sub-module).
 *
 * Builds the procedural memory bridge the tool executor uses to ground
 * user-model facts. Isolated so the core aggregator stays within the
 * composition-root import ceiling.
 */

import path from 'node:path';

import { UserModelFactStore } from '../services/user-model/UserModelFactStore.js';
import { UserModelMnemosProceduralBridgeService } from '../services/user-model/UserModelMnemosProceduralBridgeService.js';
import { config as runtimeConfig } from '../config/index.js';

export function createUserModelMnemosBridge(): UserModelMnemosProceduralBridgeService {
  const projectRoot = runtimeConfig.projectRoot || process.cwd();
  const factStore = new UserModelFactStore({
    dataDir: path.join(projectRoot, 'data', 'runtime', 'user-model'),
  });
  return new UserModelMnemosProceduralBridgeService({ factStore, projectRoot });
}
