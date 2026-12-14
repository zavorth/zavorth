/**
 * The main-process side of the update check and apply hand-off.
 *
 * A development build has no installed release to compare against, so it
 * answers `unavailable` instead of inventing a version. The renderer
 * decides how to present each honest state. Apply never reports success
 * without a spawned, observed updater (see update-apply.ts).
 */

import type { App, IpcMain } from 'electron';
import os from 'node:os';
import path from 'node:path';

import {
  APP_LIFECYCLE_IPC_CHANNELS,
  type UpdateApplyIpcResult,
  type UpdateGateIpcResult,
} from '../../src/core/contracts/AppLifecycleIpc.js';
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
import { applyDesktopUpdate } from './update-apply.js';
import { updateGateReason } from './update-gate.js';
import { readLiveUpdateMarker } from './update-marker.js';

export { canAutoRestartForUpdate, planDifferentialUpdate };
export type { BackgroundUpdateStage, UpdateReleaseChannel };

export interface UpdateIpcOptions {
  readonly ipcMain: IpcMain;
  readonly app: App;
  readonly repo?: string;
  readonly channel?: UpdateReleaseChannel;
  /** Zavorth home holding the marker, staged binary and update scripts. */
  readonly zavorthHome: string;
  /** CLI path for gateway stop/start around the hand-off; empty disables it. */
  readonly zavorthCliPath?: string;
  readonly updateInFlightRef?: { readonly current: boolean };
  /** Called after a successful hand-off so the shell can quit and dwell. */
  readonly onHandedOff?: () => void;
  readonly log?: (message: string) => void;
}

const UPDATE_REPO = 'zavorth/zavorth';

export function registerUpdateIpc(options: UpdateIpcOptions): () => void {
  const repo = options.repo ?? UPDATE_REPO;
  const log = options.log ?? ((message: string) => console.warn(message));
  const internalInFlight = { current: false };
  const inFlightRef = options.updateInFlightRef ?? internalInFlight;
  const gateDeps = {
    hasLiveMarker: () => readLiveUpdateMarker(options.zavorthHome) !== null,
    isUpdateInFlight: () => inFlightRef.current,
  };
  let cache: UpdateCheckCache | null = null;

  const checkHandler = async (): Promise<UpdateCheckResult> => {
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

  const applyHandler = async (): Promise<UpdateApplyIpcResult> => {
    const result = await applyDesktopUpdate({
      zavorthHome: options.zavorthHome,
      zavorthCliPath: options.zavorthCliPath,
      isPackaged: options.app.isPackaged,
      onInFlightChange: (inFlight) => {
        (inFlightRef as { current: boolean }).current = inFlight;
      },
      log,
    });

    if (result.status === 'handed-off') {
      options.onHandedOff?.();
    }

    return result;
  };

  const gateHandler = async (): Promise<UpdateGateIpcResult> => {
    const marker = readLiveUpdateMarker(options.zavorthHome);
    return {
      reason: updateGateReason(gateDeps),
      liveMarkerPid: marker?.pid ?? null,
    };
  };

  options.ipcMain.handle(APP_LIFECYCLE_IPC_CHANNELS.UPDATES_CHECK, checkHandler);
  options.ipcMain.handle(APP_LIFECYCLE_IPC_CHANNELS.UPDATES_APPLY, applyHandler);
  options.ipcMain.handle(APP_LIFECYCLE_IPC_CHANNELS.UPDATES_GATE, gateHandler);

  return () => {
    options.ipcMain.removeHandler(APP_LIFECYCLE_IPC_CHANNELS.UPDATES_CHECK);
    options.ipcMain.removeHandler(APP_LIFECYCLE_IPC_CHANNELS.UPDATES_APPLY);
    options.ipcMain.removeHandler(APP_LIFECYCLE_IPC_CHANNELS.UPDATES_GATE);
  };
}

/** The Zavorth home for update state: `ZAVORTH_HOME` when set, else `~/.zavorth`. */
export function resolveZavorthHome(
  env: Record<string, string | undefined> = process.env,
  homedir: string = os.homedir(),
): string {
  const fromEnv = env.ZAVORTH_HOME?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  return path.join(homedir, '.zavorth');
}
