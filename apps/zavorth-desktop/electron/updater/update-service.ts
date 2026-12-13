/**
 * The main-process side of the update check.
 *
 * A development build has no installed release to compare against, so it
 * answers `unavailable` instead of inventing a version. The renderer decides
 * how to present each honest state.
 */

import type { App, IpcMain } from 'electron';

import { APP_LIFECYCLE_IPC_CHANNELS } from '../../src/core/contracts/AppLifecycleIpc.js';
import {
  checkForUpdate,
  type UpdateCheckCache,
  type UpdateCheckResult,
} from './update-check.js';
import {
  canAutoRestartForUpdate,
  planDifferentialUpdate,
  type BackgroundUpdateStage,
  type UpdateReleaseChannel,
} from './differential-update-planner.js';

export { canAutoRestartForUpdate, planDifferentialUpdate };
export type { BackgroundUpdateStage, UpdateReleaseChannel };

export interface UpdateIpcOptions {
  readonly ipcMain: IpcMain;
  readonly app: App;
  readonly repo?: string;
  readonly channel?: UpdateReleaseChannel;
}

const UPDATE_REPO = 'zavorth/zavorth';

export function registerUpdateIpc(options: UpdateIpcOptions): () => void {
  const repo = options.repo ?? UPDATE_REPO;
  let cache: UpdateCheckCache | null = null;

  const handler = async (): Promise<UpdateCheckResult> => {
    if (!options.app.isPackaged) {
      return {
        status: 'unavailable',
        message: 'Update checks run in the installed app.',
      };
    }

    const currentVersion = options.app.getVersion();
    const result = await checkForUpdate({
      currentVersion,
      fetchImpl: globalThis.fetch,
      repo,
      cached: cache,
    });
    cache = { fetchedAt: Date.now(), currentVersion, result };
    return result;
  };

  options.ipcMain.handle(APP_LIFECYCLE_IPC_CHANNELS.UPDATES_CHECK, handler);

  return () => {
    options.ipcMain.removeHandler(APP_LIFECYCLE_IPC_CHANNELS.UPDATES_CHECK);
  };
}
