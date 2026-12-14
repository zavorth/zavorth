/**
 * Desktop update apply orchestration (the hand-off path).
 *
 * Sequence — every abort path restarts what the stop took down, and success
 * is only reported after the spawned updater survives observation:
 *   conflict refusal → prerequisites (Windows) → stop gateways →
 *   resolve script/binary hand-off → spawn → pre-write marker (script
 *   shape always; binary only when self-adopt-capable) → observe.
 *
 * The caller quits only on `handed-off`. A failed observation restarts the
 * gateways and reports the failure — the app keeps running untouched.
 * All side effects are injected so the sequence is unit-testable; the
 * download/rebuild work itself belongs to the external updater.
 */

import type { SpawnOptions } from 'node:child_process';

import {
  startGatewaysAfterUpdateAbort,
  stopGatewayBeforeUpdate,
  type StopGatewayBeforeUpdateDeps,
} from '../gateway-stop-before-update.js';
import {
  describeUpdaterHandoffFailure,
  observeUpdaterHandoff,
  resolvePosixScriptHandoff,
  resolveStagedUpdaterBinary,
  resolveUpdateScriptHandoff,
  spawnUpdaterProcess,
  stagedUpdaterSupportsPrewrittenMarker,
  windowsUpdatePrerequisiteError,
  wrapHandoffForDetachedConsole,
  type ObserveUpdaterHandoffDeps,
  type UpdaterChild,
} from './updater-process.js';
import { updateHandoffConflict, writeUpdateMarker } from './update-marker.js';

export type UpdateApplyStatus = 'handed-off' | 'unavailable' | 'failed';

export interface UpdateApplyResult {
  readonly status: UpdateApplyStatus;
  readonly message?: string;
  readonly handoffKind?: 'script' | 'staged-binary' | 'posix-script';
}

export interface UpdateApplyDeps {
  readonly zavorthHome: string;
  /** The Zavorth CLI used for gateway stop/start. Empty disables that leg. */
  readonly zavorthCliPath?: string;
  readonly isWindows?: boolean;
  readonly isPackaged: boolean;
  readonly branch?: string;
  readonly settleMs?: number;
  readonly spawnUpdater?: (
    command: string,
    args: readonly string[],
    options: SpawnOptions,
  ) => UpdaterChild;
  readonly observeHandoff?: (
    child: UpdaterChild,
    settleMs: number,
    deps?: ObserveUpdaterHandoffDeps,
  ) => Promise<{ ok: boolean; message?: string }>;
  readonly stopGateways?: (deps: StopGatewayBeforeUpdateDeps) => boolean;
  readonly startGateways?: (deps: StopGatewayBeforeUpdateDeps) => boolean;
  readonly fileExists?: (candidate: string) => boolean;
  readonly stagedMtimeMs?: (candidate: string) => number | null;
  readonly onInFlightChange?: (inFlight: boolean) => void;
  readonly log?: (message: string) => void;
}

const DEFAULT_SETTLE_MS = 2_500;

export async function applyDesktopUpdate(deps: UpdateApplyDeps): Promise<UpdateApplyResult> {
  const log = deps.log ?? (() => undefined);
  const isWindows = deps.isWindows ?? process.platform === 'win32';
  const settleMs = deps.settleMs ?? DEFAULT_SETTLE_MS;
  const gatewayLifecycleDeps: StopGatewayBeforeUpdateDeps = {
    ...(deps.fileExists ? { existsSync: deps.fileExists } : {}),
  };

  if (!deps.isPackaged) {
    return { status: 'unavailable', message: 'Updates run in the installed app.' };
  }

  const conflict = updateHandoffConflict(deps.zavorthHome, {
    ...(deps.fileExists === undefined ? {} : {}),
  });

  if (conflict) {
    return { status: 'failed', message: conflict.message };
  }

  if (isWindows) {
    const prerequisiteError = windowsUpdatePrerequisiteError(deps.zavorthHome, {
      ...(deps.fileExists ? { fileExists: deps.fileExists } : {}),
    });

    if (prerequisiteError) {
      return { status: 'failed', message: prerequisiteError };
    }
  }

  deps.onInFlightChange?.(true);

  try {
    if (deps.zavorthCliPath) {
      const stop = deps.stopGateways ?? ((lifecycleDeps) => stopGatewayBeforeUpdate(deps.zavorthCliPath as string, deps.zavorthHome, lifecycleDeps));
      stop(gatewayLifecycleDeps);
    }

    const scriptHandoff = resolveUpdateScriptHandoff(deps.zavorthHome, {
      isWindows,
      ...(deps.fileExists ? { fileExists: deps.fileExists } : {}),
    });
    const posixHandoff = scriptHandoff
      ? null
      : resolvePosixScriptHandoff(deps.zavorthHome, {
          isWindows,
          ...(deps.fileExists ? { fileExists: deps.fileExists } : {}),
        });
    const stagedBinary = !scriptHandoff && !posixHandoff
      ? resolveStagedUpdaterBinary(deps.zavorthHome, {
          isWindows,
          ...(deps.fileExists ? { fileExists: deps.fileExists } : {}),
          ...(deps.stagedMtimeMs ? { stagedMtimeMs: deps.stagedMtimeMs } : {}),
        })
      : null;

    if (!scriptHandoff && !posixHandoff && !stagedBinary) {
      if (deps.zavorthCliPath) {
        const start = deps.startGateways ?? ((lifecycleDeps) => startGatewaysAfterUpdateAbort(deps.zavorthCliPath as string, lifecycleDeps));
        start(gatewayLifecycleDeps);
      }
      return {
        status: 'unavailable',
        message:
          'No updater is available on this install. Run `zavorth update` from a terminal, ' +
          'or reinstall the desktop app.',
      };
    }

    let command: string;
    let args: readonly string[];
    let handoffKind: NonNullable<UpdateApplyResult['handoffKind']>;
    let prewriteMarker = false;

    if (scriptHandoff) {
      const wrapped = wrapHandoffForDetachedConsole(scriptHandoff, []);
      command = wrapped.command;
      args = wrapped.args;
      handoffKind = 'script';
      // The wrapper pid is disposable; the script claims the marker itself.
      prewriteMarker = false;
    } else if (posixHandoff) {
      command = posixHandoff.command;
      args = posixHandoff.args;
      handoffKind = 'posix-script';
      prewriteMarker = false;
    } else {
      const binary = stagedBinary as string;
      command = binary;
      args = ['--update', ...(deps.branch ? ['--branch', deps.branch] : [])];
      handoffKind = 'staged-binary';
      prewriteMarker = stagedUpdaterSupportsPrewrittenMarker(binary, {
        ...(deps.stagedMtimeMs ? { stagedMtimeMs: deps.stagedMtimeMs } : {}),
      });
    }

    const spawnUpdater =
      deps.spawnUpdater ??
      ((cmd, spawnArgs, options) => spawnUpdaterProcess(cmd, spawnArgs, options, { isWindows }));
    const child = spawnUpdater(command, args, { detached: true, stdio: 'ignore' });

    if (prewriteMarker && typeof child.pid === 'number') {
      writeUpdateMarker(deps.zavorthHome, child.pid);
    }

    const observe = deps.observeHandoff ?? observeUpdaterHandoff;
    const outcome = await observe(child, settleMs);

    if (!outcome.ok) {
      log(`[update] hand-off did not take: ${outcome.message ?? 'unknown failure'}`);
      if (deps.zavorthCliPath) {
        const start = deps.startGateways ?? ((lifecycleDeps) => startGatewaysAfterUpdateAbort(deps.zavorthCliPath as string, lifecycleDeps));
        start(gatewayLifecycleDeps);
      }
      return { status: 'failed', message: describeUpdaterHandoffFailure(outcome) };
    }

    return { status: 'handed-off', handoffKind };
  } finally {
    deps.onInFlightChange?.(false);
  }
}
