/**
 * Windows-only helper for the update hand-off: stop every separately-running
 * messaging gateway BEFORE the venv-shim lock poll.
 *
 * A single gateway.pid read misses multi-profile setups, and tree-killing
 * the recorded worker PID does not reach the parent launcher that holds the
 * venv shim lock. Delegating to `zavorth gateway stop --all` discovers every
 * profile's launcher + worker and drains in-flight work — the same logic
 * the CLI's own update pause relies on.
 *
 * Pure + dependency-injected so the launcher/worker and multi-profile
 * behavior is assertable without booting Electron. The call site is the
 * update apply path: never invoke this for a mere version check.
 */

import { execFileSync, type ExecFileSyncOptionsWithStringEncoding } from 'node:child_process';
import fs from 'node:fs';

export interface StopGatewayBeforeUpdateDeps {
  /** Defaults to process.platform === 'win32'; injectable for tests. */
  isWindows?: boolean;
  /** Defaults to fs.existsSync; injectable for tests. */
  existsSync?: (p: string) => boolean;
  /** Defaults to execFileSync from node:child_process; injectable for tests. */
  execFileSync?: (
    command: string,
    args: string[],
    options: ExecFileSyncOptionsWithStringEncoding,
  ) => Buffer | string;
  /** Observability hook for tests. */
  spy?: (command: string, args: string[]) => void;
}

export const GATEWAY_STOP_TIMEOUT_MS = 20_000;

/**
 * Best-effort stop of all-profile messaging gateways via the CLI.
 * Never throws: a wedged/absent CLI must not abort the update hand-off
 * (the shim-lock poll still fails loudly if the venv stays held). Returns
 * true when the CLI ran, false when skipped (non-Windows / missing CLI).
 */
export function stopGatewayBeforeUpdate(
  zavorthCliPath: string,
  zavorthHome: string,
  deps: StopGatewayBeforeUpdateDeps = {},
): boolean {
  void zavorthHome;
  return runGatewayLifecycleCommand(zavorthCliPath, ['gateway', 'stop', '--all'], deps);
}

/**
 * Counterpart for aborted updates: `gateway stop --all` before the lock
 * gate takes gateways down even when the update later ABORTS (venv blocked,
 * probe failure, updater spawn failure). The updater's own pause machinery
 * resumes what it pauses — this mirrors that on abort paths, or a failed
 * update strands every profile's gateway stopped. Best-effort, never throws.
 */
export function startGatewaysAfterUpdateAbort(zavorthCliPath: string, deps: StopGatewayBeforeUpdateDeps = {}): boolean {
  return runGatewayLifecycleCommand(zavorthCliPath, ['gateway', 'start', '--all'], deps);
}

function runGatewayLifecycleCommand(zavorthCliPath: string, args: string[], deps: StopGatewayBeforeUpdateDeps): boolean {
  const isWindows = deps.isWindows ?? process.platform === 'win32';

  if (!isWindows) {
    return false;
  }

  const existsSync = deps.existsSync ?? fs.existsSync;
  const exec = deps.execFileSync ?? execFileSync;

  if (deps.spy) {
    deps.spy(zavorthCliPath, args);
  }

  if (!existsSync(zavorthCliPath)) {
    return false;
  }

  try {
    exec(zavorthCliPath, args, {
      timeout: GATEWAY_STOP_TIMEOUT_MS,
      windowsHide: true,
      stdio: 'ignore',
      encoding: 'utf8',
    });
    return true;
  } catch {
    // Best-effort by contract (see header comment).
    return false;
  }
}
