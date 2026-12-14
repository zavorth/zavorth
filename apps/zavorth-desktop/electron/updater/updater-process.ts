/**
 * Handoff resolution and spawn observation for the detached updater.
 *
 * Two hand-off shapes exist:
 *  - a repo-owned script (`scripts/desktop-update/windows.ps1` on Windows,
 *    `scripts/desktop-update/posix.sh` elsewhere) spawned detached while
 *    the desktop quits — every `zavorth update` refreshes the code that
 *    drives the NEXT update;
 *  - the staged installer binary (`<ZAVORTH_HOME>/zavorth-setup.exe`),
 *    Windows-only by policy (other platforms need no hand-off).
 *
 * A hand-off only counts when the spawned child survives an observation
 * window (or exits 0 — the Windows `cmd start` wrapper shape). Nothing
 * here reports success on spawn alone.
 */

import { spawn, type SpawnOptions } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';

import { hiddenWindowsChildOptions } from '../windows-child-options.js';

function stagedFileExists(candidate: string): boolean {
  try {
    return statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function stagedFileMtimeMs(candidate: string): number | null {
  try {
    return statSync(candidate).mtimeMs;
  } catch {
    return null;
  }
}

/** File prerequisites only: dependency recovery must remain reachable through update. */
export function windowsUpdatePrerequisiteError(
  updateRoot: string,
  deps: { readonly fileExists?: (candidate: string) => boolean } = {},
): string | null {
  const fileExists = deps.fileExists ?? stagedFileExists;
  const maintainedDir = path.join(updateRoot, 'scripts', 'desktop-update');
  const required = [path.join(updateRoot, 'venv', 'Scripts', 'python.exe')];

  if (fileExists(maintainedDir)) {
    required.push(path.join(maintainedDir, 'windows.ps1'));
  }

  for (const candidate of required) {
    if (fileExists(candidate)) {
      continue;
    }
    return `Update aborted: ${candidate} is missing or unreadable. Repair the installation and review antivirus quarantine before retrying.`;
  }

  return null;
}

export interface UpdaterChild {
  readonly pid?: number;
  unref: () => void;
}

export interface ResolveUpdateScriptHandoffDeps {
  readonly isWindows?: boolean;
  readonly fileExists?: (candidate: string) => boolean;
}

export interface UpdateScriptHandoff {
  readonly command: string;
  readonly args: readonly string[];
  readonly scriptPath: string;
}

/** Windows PowerShell hand-off: modern layout first, then the pre-reorg flat
 *  path (an updated asar can meet a checkout from either side of the move). */
export function resolveUpdateScriptHandoff(
  updateRoot: string,
  deps: ResolveUpdateScriptHandoffDeps = {},
): UpdateScriptHandoff | null {
  const isWindows = deps.isWindows ?? process.platform === 'win32';

  if (!isWindows) {
    return null;
  }

  const exists = deps.fileExists ?? stagedFileExists;

  for (const candidate of [
    path.join(updateRoot, 'scripts', 'desktop-update', 'windows.ps1'),
    path.join(updateRoot, 'scripts', 'desktop-update.ps1'),
  ]) {
    if (exists(candidate)) {
      return {
        command: 'powershell',
        args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', candidate],
        scriptPath: candidate,
      };
    }
  }

  return null;
}

/** POSIX hand-off (`/bin/bash …/posix.sh`); null when the checkout predates it. */
export function resolvePosixScriptHandoff(
  updateRoot: string,
  deps: ResolveUpdateScriptHandoffDeps = {},
): UpdateScriptHandoff | null {
  const isWindows = deps.isWindows ?? process.platform === 'win32';

  if (isWindows) {
    return null;
  }

  const scriptPath = path.join(updateRoot, 'scripts', 'desktop-update', 'posix.sh');
  const exists = deps.fileExists ?? stagedFileExists;

  if (!exists(scriptPath)) {
    return null;
  }

  return { command: '/bin/bash', args: [scriptPath], scriptPath };
}

/**
 * Wrap a PowerShell hand-off so it survives a detached, hidden spawn:
 * `cmd /c start "" /min …` allocates the child its own minimized console
 * (a detached+hidden PowerShell dies before `-File` on Windows). The
 * spawned pid is the wrapper's — callers must not use it as a marker owner
 * for this shape; the script claims the marker itself.
 */
export function wrapHandoffForDetachedConsole(
  handoff: UpdateScriptHandoff,
  extraArgs: readonly string[],
): { readonly command: string; readonly args: readonly string[] } {
  return {
    command: 'cmd.exe',
    args: ['/d', '/s', '/c', 'start', '', '/min', handoff.command, ...handoff.args, ...extraArgs],
  };
}

/** Electron/Chromium internal switches that must NOT be replayed on re-exec.
 *  `--no-sandbox` is deliberately kept: it is the user's sandbox opt-out. */
export const INTERNAL_ARG_PREFIXES = [
  '--type=',
  '--user-data-dir=',
  '--enable-features=',
  '--disable-features=',
  '--field-trial-handle=',
  '--enable-logging',
  '--log-file=',
  '--disable-gpu-sandbox',
  '--lang=',
  '--inspect',
  '--remote-debugging-port=',
] as const;

/** Filter Electron internals from argv so a relaunch replays only intent. */
export function collectRelaunchArgs(argv: unknown): string[] {
  if (!Array.isArray(argv)) {
    return [];
  }

  return argv.filter((arg): arg is string => {
    if (typeof arg !== 'string' || arg.length === 0) {
      return false;
    }

    return !INTERNAL_ARG_PREFIXES.some((prefix) =>
      prefix.endsWith('=') ? arg.startsWith(prefix) : arg === prefix || arg.startsWith(`${prefix}=`),
    );
  });
}

/** True when the user opted out of the SUID sandbox (env or `--no-sandbox`). */
export function sandboxFallbackFromEnv(
  env: Record<string, string | undefined>,
  launchArgs: readonly string[],
): boolean {
  const disable = String(env.ELECTRON_DISABLE_SANDBOX || '').trim();

  if (disable === '1' || disable.toLowerCase() === 'true') {
    return true;
  }

  return launchArgs.includes('--no-sandbox');
}

export interface ResolveStagedUpdaterBinaryDeps {
  readonly isWindows?: boolean;
  readonly fileExists?: (candidate: string) => boolean;
  readonly stagedMtimeMs?: (candidate: string) => number | null;
}

/**
 * Staged installers older than this have no self-PID exclusion when
 * acquiring the update marker and refuse a pre-written marker naming the
 * updater itself. Compared against the start of 2026-07-31 UTC.
 */
export const MARKER_SELF_ADOPT_EPOCH_MS = Date.UTC(2026, 6, 31);

/**
 * Decide which staged installer binary — if any — may be handed an update.
 * Windows-only policy: POSIX updates in place and needs no hand-off. Null
 * when nothing is staged (dev/source run); callers degrade gracefully.
 */
export function resolveStagedUpdaterBinary(
  zavorthHome: string,
  deps: ResolveStagedUpdaterBinaryDeps = {},
): string | null {
  const isWindows = deps.isWindows ?? process.platform === 'win32';

  if (!isWindows) {
    return null;
  }

  const fileExists = deps.fileExists ?? stagedFileExists;
  const candidate = path.join(zavorthHome, 'zavorth-setup.exe');

  return fileExists(candidate) ? candidate : null;
}

/**
 * True when the staged installer is new enough to survive a pre-written
 * marker. Unreadable mtime counts as UNSUPPORTED: the pre-write is
 * best-effort hardening, while a wedged updater is unrecoverable.
 */
export function stagedUpdaterSupportsPrewrittenMarker(
  candidate: string,
  deps: ResolveStagedUpdaterBinaryDeps = {},
): boolean {
  const mtimeMs = (deps.stagedMtimeMs ?? stagedFileMtimeMs)(candidate);
  return typeof mtimeMs === 'number' && Number.isFinite(mtimeMs) && mtimeMs >= MARKER_SELF_ADOPT_EPOCH_MS;
}

export interface SpawnUpdaterProcessDeps {
  readonly isWindows?: boolean;
  readonly spawnProcess?: (command: string, args: readonly string[], options: SpawnOptions) => UpdaterChild;
}

/** Spawn the detached updater with the hidden-console + unref semantics every
 *  hand-off must follow; injectable for tests. */
export function spawnUpdaterProcess(
  updater: string,
  updaterArgs: readonly string[],
  options: SpawnOptions,
  deps: SpawnUpdaterProcessDeps = {},
): UpdaterChild {
  const isWindows = deps.isWindows ?? process.platform === 'win32';
  const spawnOptions = hiddenWindowsChildOptions(options, isWindows) as SpawnOptions;
  const child = deps.spawnProcess
    ? deps.spawnProcess(updater, updaterArgs, spawnOptions)
    : spawn(updater, updaterArgs, spawnOptions);

  child.unref();
  return child;
}

export interface UpdaterHandoffOutcome {
  readonly ok: boolean;
  readonly reason?: 'spawn-error' | 'early-exit';
  readonly message?: string;
  readonly code?: number | null;
  readonly signal?: string | null;
}

export interface ObserveUpdaterHandoffDeps {
  readonly setTimeoutFn?: (callback: () => void, ms: number) => unknown;
  readonly clearTimeoutFn?: (timer: unknown) => void;
}

/** Copy for a hand-off that did not take: nothing changed, app keeps running. */
export function describeUpdaterHandoffFailure(outcome: Pick<UpdaterHandoffOutcome, 'message'>): string {
  const lead =
    "The updater couldn't start, so nothing was changed and Zavorth keeps running as before. " +
    'Try again; if it keeps failing, open the logs and send them to support.';

  return outcome.message ? `${lead}\n\nDetails: ${outcome.message}` : lead;
}

/**
 * Watch a just-spawned detached updater for the settle window. Success is
 * no `error` event AND (survives the window OR exits 0 — the `cmd start`
 * wrapper exits 0 by design). Failure is a spawn error, non-zero exit, or
 * signal death inside the window. Bare test doubles settle ok.
 */
export function observeUpdaterHandoff(
  child: UpdaterChild,
  settleMs: number,
  deps: ObserveUpdaterHandoffDeps = {},
): Promise<UpdaterHandoffOutcome> {
  const setTimeoutFn = deps.setTimeoutFn ?? setTimeout;
  const clearTimeoutFn =
    deps.clearTimeoutFn ?? ((timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>));

  const observable = child as UpdaterChild & {
    once?: (event: string, listener: (...args: unknown[]) => void) => unknown;
    removeListener?: (event: string, listener: (...args: unknown[]) => void) => unknown;
  };

  if (typeof observable.once !== 'function') {
    return new Promise((resolve) => {
      setTimeoutFn(() => resolve({ ok: true }), settleMs);
    });
  }

  return new Promise((resolve) => {
    let settled = false;

    const finish = (outcome: UpdaterHandoffOutcome): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeoutFn(timer);
      observable.removeListener?.('error', onError);
      observable.removeListener?.('exit', onExit);
      resolve(outcome);
    };

    const onError = (...args: unknown[]): void => {
      const error = args[0] as (Error & { code?: string }) | undefined;
      finish({
        ok: false,
        reason: 'spawn-error',
        message: `updater spawn failed: ${error?.code || error?.message || 'unknown error'}`,
      });
    };

    const onExit = (...args: unknown[]): void => {
      const code = args[0] as number | null;
      const signal = args[1] as string | null;

      if (signal || (typeof code === 'number' && code !== 0)) {
        finish({
          ok: false,
          reason: 'early-exit',
          message: signal
            ? `updater died from signal ${signal} before the settle window elapsed`
            : `updater exited ${code} before the settle window elapsed`,
          code: code ?? null,
          signal: signal ?? null,
        });
        return;
      }

      finish({ ok: true, code: code ?? 0, signal: null });
    };

    const timer = setTimeoutFn(() => finish({ ok: true }), settleMs);

    // `once` presence was proven by the early return above; bind the local
    // so the narrowed type survives into this promise executor.
    const onceFn = observable.once as (event: string, listener: (...args: unknown[]) => void) => unknown;
    const once = onceFn.bind(observable) as (event: string, listener: (...args: unknown[]) => void) => unknown;
    once('error', onError);
    once('exit', onExit);
  });
}
