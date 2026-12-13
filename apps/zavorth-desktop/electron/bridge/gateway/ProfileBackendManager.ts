import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BackgroundSlotRetryDeferredError,
  isBackgroundSlotWaitTimeout,
  LocalBackendQueueFullError,
  LocalBackendSlotWaitTimeoutError,
  releaseLocalBackendSlotAfterExit,
  stopManagedPoolProcess,
  waitForManagedPoolProcessExit,
  type BackendPoolManager,
  type LocalBackendSpawnPriority,
  type LocalBackendSpawnRequest,
  type ManagedPoolProcess,
  type ReleaseLocalBackendSlot,
} from '../BackendPoolManager.js';
import type { ProfileEnsureBackendResult } from '../../../src/core/contracts/IpcContracts.js';
import type { DesktopGatewayProfile } from './DesktopProfileRegistry.js';

export interface ProfileBackendEnsureOptions {
  readonly priority?: LocalBackendSpawnPriority;
  readonly timeoutMs?: number;
}

export interface SpawnedProfileWorkerInfo {
  readonly port: number;
  readonly wsUrl: string;
  readonly httpUrl: string;
}

export interface ProfileBackendLauncher {
  spawnLocalProfile(params: {
    readonly profileId: string;
    readonly token: string;
  }): {
    readonly child: ChildProcess;
    readonly ready: Promise<SpawnedProfileWorkerInfo>;
  };
}

export function profilePoolKey(profileId: string, scopeKind: 'local' | 'remote' = 'local'): string {
  return scopeKind === 'remote' ? `conn:remote::${profileId}` : `conn:local::${profileId}`;
}

export function isRemoteDesktopProfile(profile: DesktopGatewayProfile): boolean {
  if (profile.kind === 'remote' || profile.kind === 'cloud' || profile.kind === 'ssh') {
    return true;
  }
  if (profile.managedLocal === true) {
    return false;
  }
  try {
    const parsed = new URL(profile.url);
    const host = parsed.hostname.toLowerCase();
    return host !== '127.0.0.1' && host !== 'localhost' && host !== '::1';
  } catch {
    return false;
  }
}

function resolveWorkerScriptSpec(): { readonly command: string; readonly prefixArgs: readonly string[] } {
  const hereDir = path.dirname(fileURLToPath(import.meta.url));
  const distCandidate = path.resolve(hereDir, 'profile-backend.js');
  if (fs.existsSync(distCandidate)) {
    return { command: process.execPath, prefixArgs: [distCandidate] };
  }
  const distFromRootCandidate = path.resolve(process.cwd(), 'dist-electron', 'profile-backend.js');
  if (fs.existsSync(distFromRootCandidate)) {
    return { command: process.execPath, prefixArgs: [distFromRootCandidate] };
  }
  const tsWorker = path.resolve(hereDir, 'ProfileBackendWorker.ts');
  if (fs.existsSync(tsWorker)) {
    return { command: process.execPath, prefixArgs: ['--import', 'tsx', tsWorker] };
  }
  const desktopTsWorker = path.resolve(
    process.cwd(),
    'apps',
    'zavorth-desktop',
    'electron',
    'bridge',
    'gateway',
    'ProfileBackendWorker.ts',
  );
  return { command: process.execPath, prefixArgs: ['--import', 'tsx', desktopTsWorker] };
}

export function createDefaultProfileBackendLauncher(): ProfileBackendLauncher {
  return {
    spawnLocalProfile: ({ profileId, token }) => {
      const spec = resolveWorkerScriptSpec();
      const child = spawn(
        spec.command,
        [...spec.prefixArgs, '--profile', profileId, '--host', '127.0.0.1', '--port', '0'],
        {
          env: {
            ...process.env,
            ELECTRON_RUN_AS_NODE: '1',
            ZAVORTH_PROFILE_BACKEND_TOKEN: token,
          },
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        },
      );

      const ready = new Promise<SpawnedProfileWorkerInfo>((resolve, reject) => {
        let stdoutBuf = '';
        let stderrBuf = '';
        let settled = false;

        const finishReject = (err: Error): void => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          child.removeListener('error', onError);
          child.removeListener('exit', onExit);
          child.stdout?.removeListener('data', onStdout);
          child.stderr?.removeListener('data', onStderr);
          reject(err);
        };

        const timer = setTimeout(() => {
          finishReject(
            new Error(
              `Timed out waiting for local profile backend "${profileId}" readiness.${stderrBuf ? ` ${stderrBuf.trim()}` : ''}`,
            ),
          );
        }, 15_000);
        if (typeof timer.unref === 'function') timer.unref();

        const onError = (err: Error): void => {
          finishReject(err);
        };

        const onExit = (code: number | null, signal: NodeJS.Signals | null): void => {
          finishReject(
            new Error(
              `Local profile backend "${profileId}" exited before ready (code=${String(code)}, signal=${String(signal)}).${stderrBuf ? ` ${stderrBuf.trim()}` : ''}`,
            ),
          );
        };

        const onStderr = (chunk: Buffer): void => {
          stderrBuf += chunk.toString('utf8');
          if (stderrBuf.length > 4096) stderrBuf = stderrBuf.slice(-4096);
        };

        const onStdout = (chunk: Buffer): void => {
          stdoutBuf += chunk.toString('utf8');
          const lines = stdoutBuf.split(/\r?\n/);
          stdoutBuf = lines.pop() ?? '';
          for (const line of lines) {
            const prefix = 'ZAVORTH_PROFILE_BACKEND_READY ';
            if (line.startsWith(prefix)) {
              try {
                const payload = JSON.parse(line.slice(prefix.length)) as Partial<SpawnedProfileWorkerInfo>;
                if (
                  typeof payload.port === 'number' &&
                  payload.port > 0 &&
                  typeof payload.wsUrl === 'string' &&
                  typeof payload.httpUrl === 'string'
                ) {
                  if (settled) return;
                  settled = true;
                  clearTimeout(timer);
                  child.removeListener('error', onError);
                  child.removeListener('exit', onExit);
                  child.stdout?.removeListener('data', onStdout);
                  child.stderr?.removeListener('data', onStderr);
                  resolve({
                    port: payload.port,
                    wsUrl: payload.wsUrl,
                    httpUrl: payload.httpUrl,
                  });
                  return;
                }
              } catch {
                // Ignore malformed partial line and continue scanning.
              }
            }
          }
        };

        child.on('error', onError);
        child.on('exit', onExit);
        child.stdout?.on('data', onStdout);
        child.stderr?.on('data', onStderr);
      });

      return { child, ready };
    },
  };
}

export class ProfileBackendManager {
  readonly #pool: BackendPoolManager<ManagedPoolProcess>;
  readonly #launcher: ProfileBackendLauncher;
  readonly #inFlightDials = new Map<string, Promise<ProfileEnsureBackendResult>>();
  #disposed = false;

  constructor(
    pool: BackendPoolManager<ManagedPoolProcess>,
    launcher: ProfileBackendLauncher = createDefaultProfileBackendLauncher(),
  ) {
    this.#pool = pool;
    this.#launcher = launcher;
  }

  get pool(): BackendPoolManager<ManagedPoolProcess> {
    return this.#pool;
  }

  syncRemoteProfiles(profiles: readonly DesktopGatewayProfile[]): void {
    for (const profile of profiles) {
      if (isRemoteDesktopProfile(profile)) {
        const key = profilePoolKey(profile.id, 'remote');
        this.#pool.registerRemoteDescriptor(key, {
          profileId: profile.id,
          url: profile.url,
          kind: profile.kind ?? 'remote',
          label: profile.label,
        });
      }
    }
  }

  touchProfile(profile: DesktopGatewayProfile): number {
    const scope = isRemoteDesktopProfile(profile)
      ? profilePoolKey(profile.id, 'remote')
      : profilePoolKey(profile.id, 'local');
    return this.#pool.touch(scope);
  }

  async ensureBackend(
    profile: DesktopGatewayProfile,
    options: ProfileBackendEnsureOptions = {},
  ): Promise<ProfileEnsureBackendResult> {
    if (this.#disposed) {
      return {
        ok: false,
        profileId: profile.id,
        errorCode: 'pool.disposed',
        error: 'Profile backend pool has been disposed.',
      };
    }

    if (isRemoteDesktopProfile(profile)) {
      const key = profilePoolKey(profile.id, 'remote');
      this.#pool.registerRemoteDescriptor(key, {
        profileId: profile.id,
        url: profile.url,
        kind: profile.kind ?? 'remote',
        label: profile.label,
      });
      this.#pool.touch(key);
      return {
        ok: true,
        profileId: profile.id,
        poolKey: key,
        mode: 'remote-descriptor',
        url: profile.url,
      };
    }

    const poolKey = profilePoolKey(profile.id, 'local');
    const priority: LocalBackendSpawnPriority =
      options.priority === 'background' ? 'background' : 'foreground';

    if (priority === 'foreground') {
      this.#pool.markPendingForeground(poolKey);
    }

    const existingEntry = this.#pool.getEntry(poolKey);
    if (
      existingEntry?.process &&
      existingEntry.url &&
      (existingEntry.process.exitCode === null || existingEntry.process.exitCode === undefined) &&
      !existingEntry.process.killed
    ) {
      if (priority === 'foreground') {
        this.#pool.promote(poolKey);
      }
      this.#pool.touch(poolKey);
      return {
        ok: true,
        profileId: profile.id,
        poolKey,
        mode: 'local-process',
        url: existingEntry.url,
        pid: existingEntry.pid,
      };
    }

    const existingDial = this.#inFlightDials.get(poolKey);
    if (existingDial) {
      if (priority === 'foreground') {
        this.#pool.promote(poolKey);
      }
      return existingDial;
    }

    const dialPromise = this.#startLocalProfileBackend(profile, poolKey, priority, options.timeoutMs)
      .finally(() => {
        if (this.#inFlightDials.get(poolKey) === dialPromise) {
          this.#inFlightDials.delete(poolKey);
        }
      });

    this.#inFlightDials.set(poolKey, dialPromise);
    return dialPromise;
  }

  async #startLocalProfileBackend(
    profile: DesktopGatewayProfile,
    poolKey: string,
    priority: LocalBackendSpawnPriority,
    timeoutMs?: number,
  ): Promise<ProfileEnsureBackendResult> {
    let spawnRequest: LocalBackendSpawnRequest;
    let releaseSlot: ReleaseLocalBackendSlot | null = null;

    try {
      spawnRequest = this.#pool.requestLocalSlot(poolKey, priority, {
        ...(typeof timeoutMs === 'number' ? { timeoutMs } : {}),
      });
      releaseSlot = await spawnRequest.acquired;
    } catch (error) {
      const errorCode =
        error instanceof BackgroundSlotRetryDeferredError
          ? 'pool.background_backoff'
          : error instanceof LocalBackendSlotWaitTimeoutError
            ? 'pool.slot_timeout'
            : error instanceof LocalBackendQueueFullError
              ? 'pool.queue_full'
              : 'pool.slot_failed';
      return {
        ok: false,
        profileId: profile.id,
        poolKey,
        errorCode,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    if (this.#disposed) {
      releaseSlot();
      return {
        ok: false,
        profileId: profile.id,
        poolKey,
        errorCode: 'pool.disposed',
        error: 'Profile backend pool disposed before spawn started.',
      };
    }

    const token = profile.token?.trim() || crypto.randomBytes(24).toString('base64url');
    let child: ChildProcess;
    let readyPromise: Promise<SpawnedProfileWorkerInfo>;

    try {
      const launched = this.#launcher.spawnLocalProfile({ profileId: profile.id, token });
      child = launched.child;
      readyPromise = launched.ready;
    } catch (error) {
      releaseSlot();
      return {
        ok: false,
        profileId: profile.id,
        poolKey,
        errorCode: 'pool.spawn_failed',
        error: error instanceof Error ? error.message : String(error),
      };
    }

    const safeReleaseSlot = releaseSlot;
    const onUnexpectedExit = () => {
      this.#pool.handleProcessExited(poolKey, child);
    };
    child.once('exit', onUnexpectedExit);

    let info: SpawnedProfileWorkerInfo;
    try {
      info = await readyPromise;
    } catch (error) {
      child.removeListener('exit', onUnexpectedExit);
      await releaseLocalBackendSlotAfterExit(safeReleaseSlot, async () => {
        stopManagedPoolProcess(child);
        await waitForManagedPoolProcessExit(child);
      });
      return {
        ok: false,
        profileId: profile.id,
        poolKey,
        errorCode: 'pool.startup_failed',
        error: error instanceof Error ? error.message : String(error),
      };
    }

    if (this.#disposed || child.exitCode !== null || child.killed) {
      child.removeListener('exit', onUnexpectedExit);
      await releaseLocalBackendSlotAfterExit(safeReleaseSlot, async () => {
        stopManagedPoolProcess(child);
        await waitForManagedPoolProcessExit(child);
      });
      return {
        ok: false,
        profileId: profile.id,
        poolKey,
        errorCode: 'pool.aborted',
        error: 'Local profile backend exited or was disposed during startup.',
      };
    }

    this.#pool.registerSpawnedBackend(poolKey, {
      process: child,
      pid: child.pid,
      profileId: profile.id,
      kind: 'local',
      url: info.wsUrl,
      port: info.port,
      token,
      spawnPriority: priority,
      spawnRequest,
      releaseSlot: safeReleaseSlot,
    });

    return {
      ok: true,
      profileId: profile.id,
      poolKey,
      mode: 'local-process',
      url: info.wsUrl,
      pid: child.pid,
    };
  }

  async stopProfile(profileId: string): Promise<void> {
    await Promise.all([
      this.#pool.stop(profilePoolKey(profileId, 'local')),
      this.#pool.stop(profilePoolKey(profileId, 'remote')),
    ]);
  }

  async dispose(): Promise<void> {
    this.#disposed = true;
    await this.#pool.stopAll();
  }
}
