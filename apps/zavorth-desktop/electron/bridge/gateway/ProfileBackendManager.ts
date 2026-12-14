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
import { adoptServedDashboardToken } from './DashboardToken.js';
import {
  assertRemoteInstallUpdateClear,
  connect as connectRemoteDashboard,
  disconnect as disconnectRemoteDashboard,
  terminateOwnedDashboardForUpdate,
  type RemoteDashboardConnection,
  type RemoteLifecycleDeps,
  type RemoteSshExecLike,
} from './RemoteLifecycle.js';
import {
  ManagedConnectionUpdateGate,
  assertManagedUpdatePreflightClear,
  executeManagedRemoteUpdate,
  refusedManagedSshUpdate,
  runManagedSshUpdate,
  waitForManagedRemoteClearance,
  type ManagedConnectionUpdateResult,
  type RemoteUpdateTarget,
} from './ManagedSshUpdate.js';
import {
  SshConnection,
  pickLocalPort,
  type SshConnectionConfig,
} from './SshConnection.js';
import {
  createBootstrapCoordinator,
  sshConfigFingerprint,
  type SshBootstrapCoordinator,
} from './SshBootstrapCoordinator.js';
import { createSshTeardownTracker, type SshTeardownTracker } from './SshTeardown.js';
import {
  createSshIsolatedKeepaliveRegistry,
  type SshIsolatedKeepaliveRegistry,
} from './SshIsolatedKeepalive.js';

export interface ProfileBackendEnsureOptions {
  readonly priority?: LocalBackendSpawnPriority;
  readonly timeoutMs?: number;
}

export interface ProfileBackendManagerOptions {
  readonly createSshConnection?: (profile: DesktopGatewayProfile) => SshConnection;
  readonly connectRemote?: (deps: RemoteLifecycleDeps) => Promise<RemoteDashboardConnection>;
  readonly keepaliveRegistry?: SshIsolatedKeepaliveRegistry;
}

interface SshProfileState {
  connection: SshConnection;
  descriptor: RemoteDashboardConnection;
}

/** Forwarding deps for the preview-reach lease, bound to a live SSH connection. */
export interface PreviewReachProfileDeps {
  readonly cancel: (localPort: number, remotePort: number) => Promise<void>;
  readonly forward: (localPort: number, remotePort: number, remoteHost?: string) => Promise<void>;
  readonly isCurrent: () => boolean;
  readonly pickLocalPort: () => Promise<number>;
}

async function waitForDashboard(baseUrl: string, token: string, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/status`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5_000),
      });
      if (response.ok) {
        return;
      }
      lastError = new Error(`${response.status}: ${await response.text()}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 750));
  }

  throw lastError instanceof Error ? lastError : new Error('Remote dashboard did not become ready in time.');
}

async function probeSshOwnershipProof(baseUrl: string, token: string): Promise<unknown> {
  const response = await fetch(`${baseUrl}/api/ssh/ownership`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`${response.status}: ${await response.text()}`);
  }

  return (await response.json()) as unknown;
}

function sshOwnershipIdFor(profile: DesktopGatewayProfile): string {
  const ssh = profile.ssh;
  const seed = `${profile.id}:${ssh?.user ?? ''}@${ssh?.host ?? ''}:${ssh?.port ?? 22}`;
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 32);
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
  readonly #sshCoordinator: SshBootstrapCoordinator = createBootstrapCoordinator();
  readonly #sshTeardowns: SshTeardownTracker = createSshTeardownTracker();
  readonly #keepalives: SshIsolatedKeepaliveRegistry;
  readonly #createSshConnection: (profile: DesktopGatewayProfile) => SshConnection;
  readonly #connectRemote: (deps: RemoteLifecycleDeps) => Promise<RemoteDashboardConnection>;
  readonly #sshStates = new Map<string, SshProfileState>();
  readonly #updateGate = new ManagedConnectionUpdateGate();
  #disposed = false;

  constructor(
    pool: BackendPoolManager<ManagedPoolProcess>,
    launcher: ProfileBackendLauncher = createDefaultProfileBackendLauncher(),
    options: ProfileBackendManagerOptions = {},
  ) {
    this.#pool = pool;
    this.#launcher = launcher;
    this.#keepalives =
      options.keepaliveRegistry ??
      createSshIsolatedKeepaliveRegistry({
        log: (message) => console.warn(`[ProfileBackendManager] ${message}`),
      });
    this.#createSshConnection =
      options.createSshConnection ??
      ((profile) => {
        const ssh = profile.ssh;
        if (!ssh) {
          throw new Error(`SSH profile "${profile.id}" has no ssh endpoint configuration.`);
        }
        const config: SshConnectionConfig = {
          host: ssh.host,
          ...(ssh.user ? { user: ssh.user } : {}),
          ...(ssh.port ? { port: ssh.port } : {}),
          ...(ssh.identityFile ? { keyPath: ssh.identityFile } : {}),
        };
        return new SshConnection(config, {
          ownershipId: sshOwnershipIdFor(profile),
          scope: profile.id,
          rememberLog: (message) => console.log(message),
        });
      });
    this.#connectRemote = options.connectRemote ?? connectRemoteDashboard;
  }

  get pool(): BackendPoolManager<ManagedPoolProcess> {
    return this.#pool;
  }

  syncRemoteProfiles(profiles: readonly DesktopGatewayProfile[]): void {
    for (const profile of profiles) {
      // SSH profiles register a real descriptor only after their tunnel is
      // established in ensureBackend; syncing the stored placeholder URL
      // would publish a dead endpoint.
      if (profile.kind === 'ssh') {
        continue;
      }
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

    if (profile.kind === 'ssh' && profile.ssh) {
      try {
        this.#updateGate.assertCanDial(profile.id);
      } catch (error) {
        return {
          ok: false,
          profileId: profile.id,
          errorCode: 'ssh.update_in_progress',
          error: error instanceof Error ? error.message : String(error),
        };
      }
      return this.#ensureSshBackend(profile, options);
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

  async #ensureSshBackend(
    profile: DesktopGatewayProfile,
    options: ProfileBackendEnsureOptions,
  ): Promise<ProfileEnsureBackendResult> {
    const ssh = profile.ssh;
    if (!ssh) {
      return {
        ok: false,
        profileId: profile.id,
        errorCode: 'ssh.config_missing',
        error: `SSH profile "${profile.id}" has no ssh endpoint configuration.`,
      };
    }

    const scope = profile.id;
    const fingerprint = sshConfigFingerprint(scope, {
      host: ssh.host,
      user: ssh.user,
      port: ssh.port,
      keyPath: ssh.identityFile,
      remoteZavorthPath: ssh.remotePath,
      remoteProfile: ssh.remoteProfile,
    });
    const poolKey = profilePoolKey(profile.id, 'remote');

    try {
      const descriptor = await this.#sshCoordinator.start(scope, fingerprint, async (lease) => {
        const existing = this.#sshStates.get(scope);
        if (existing) {
          return existing.descriptor;
        }

        const connection = this.#createSshConnection(profile);
        lease.onForceCleanup(async () => {
          this.#keepalives.stop(scope);
          await connection.close();
        });

        await connection.open({ signal: lease.signal });

        const remoteProfile = ssh.remoteProfile ?? '';
        const connected = await this.#connectRemote({
          ssh: {
            exec: (command, execOptions) =>
              connection.exec(command, {
                ...(execOptions?.timeoutMs ? { timeoutMs: execOptions.timeoutMs } : {}),
                ...(execOptions?.stdinData != null ? { stdinData: execOptions.stdinData } : {}),
              }),
          },
          profile: remoteProfile,
          remoteZavorthPath: ssh.remotePath ?? '',
          ownershipId: sshOwnershipIdFor(profile),
          forward: (localPort, remotePort) => connection.forward(localPort, remotePort),
          cancelForward: (localPort, remotePort) => connection.cancelForward(localPort, remotePort),
          pickLocalPort,
          waitForZavorth: (baseUrl, token) => waitForDashboard(baseUrl, token, options.timeoutMs ?? 45_000),
          probeReuseProof: (baseUrl, token) => probeSshOwnershipProof(baseUrl, token),
          adoptServedToken: (baseUrl, expected, adoptOptions) =>
            adoptServedDashboardToken(baseUrl, expected, {
              childAlive: adoptOptions.childAlive,
              label: adoptOptions.label,
              rememberLog: (message) => console.log(message),
            }),
          reuseToken: profile.token ?? '',
          rememberLog: (message) => console.log(message),
          signal: lease.signal,
        });

        lease.assertCurrent();
        this.#sshStates.set(scope, { connection, descriptor: connected });
        this.#keepalives.start(scope, { baseUrl: connected.baseUrl, token: connected.token });
        return connected;
      });

      const wsUrl = `ws://127.0.0.1:${descriptor.localPort}/`;
      this.#pool.registerRemoteDescriptor(poolKey, {
        profileId: profile.id,
        url: wsUrl,
        kind: 'ssh',
        label: profile.label,
      });
      this.#pool.touch(poolKey);
      return {
        ok: true,
        profileId: profile.id,
        poolKey,
        mode: 'remote-descriptor',
        url: wsUrl,
        pid: descriptor.pid,
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'SshBootstrapSupersededError') {
        return {
          ok: false,
          profileId: profile.id,
          poolKey,
          errorCode: 'ssh.superseded',
          error: error.message,
        };
      }
      return {
        ok: false,
        profileId: profile.id,
        poolKey,
        errorCode: 'ssh.ensure_failed',
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Preview-reach deps for an established SSH profile, or null when the
   * profile has no live SSH connection (non-SSH profiles cannot forward).
   * `isCurrent` goes false once that exact connection is torn down.
   */
  getPreviewReachDeps(profileId: string): PreviewReachProfileDeps | null {
    const state = this.#sshStates.get(profileId);

    if (!state) {
      return null;
    }

    const { connection } = state;

    return {
      cancel: (localPort, remotePort) => connection.cancelForward(localPort, remotePort),
      forward: (localPort, remotePort, remoteHost) => connection.forward(localPort, remotePort, remoteHost),
      isCurrent: () => this.#sshStates.get(profileId)?.connection === connection,
      pickLocalPort,
    };
  }

  /** Stop keepalive, kill the owned remote dashboard, then close SSH — in that order. */
  async #teardownSshScope(scope: string): Promise<void> {
    const state = this.#sshStates.get(scope);

    if (!state) {
      this.#keepalives.stop(scope);
      return;
    }

    this.#sshStates.delete(scope);
    this.#keepalives.stop(scope);
    await this.#sshTeardowns.track(state.connection, async () => {
      await disconnectRemoteDashboard(
        {
          exec: (command: string) => state.connection.exec(command),
        },
        state.descriptor.ownershipId,
      );
      await state.connection.close();
    });
  }

  /**
   * Run the managed SSH update transaction for one established SSH profile:
   * gate dials -> prove+drain the owned serve -> detached remote update ->
   * wait for marker clearance -> close transports -> restore -> lift gate.
   * The gate is in-memory; durable recovery journaling is not wired here.
   */
  async updateSshProfile(profile: DesktopGatewayProfile, correlationId: string): Promise<ManagedConnectionUpdateResult> {
    if (profile.kind !== 'ssh' || !profile.ssh) {
      return refusedManagedSshUpdate(profile.id, correlationId, 'This connection is not managed by Desktop SSH.');
    }

    let claimed = false;

    try {
      claimed = this.#updateGate.claim(profile.id, correlationId);
    } catch (error) {
      return refusedManagedSshUpdate(
        profile.id,
        correlationId,
        error instanceof Error ? error.message : String(error),
      );
    }

    if (!claimed) {
      return refusedManagedSshUpdate(
        profile.id,
        correlationId,
        `SSH connection "${profile.id}" already has a managed update in progress.`,
      );
    }

    const releaseGate = (): void => {
      this.#updateGate.release(profile.id, correlationId);
    };

    const state = this.#sshStates.get(profile.id);

    if (!state) {
      releaseGate();
      return refusedManagedSshUpdate(
        profile.id,
        correlationId,
        `SSH connection "${profile.id}" has no active backend to update.`,
      );
    }

    const sshExec: RemoteSshExecLike = {
      exec: (command, execOptions) =>
        state.connection.exec(command, {
          ...(execOptions?.timeoutMs ? { timeoutMs: execOptions.timeoutMs } : {}),
          ...(execOptions?.stdinData != null ? { stdinData: execOptions.stdinData } : {}),
        }),
    };
    const descriptor = state.descriptor;
    const target: RemoteUpdateTarget = {
      ssh: {
        exec: (command, execOptions) =>
          sshExec.exec(command, {
            ...(execOptions?.timeoutMs ? { timeoutMs: execOptions.timeoutMs } : {}),
            ...(execOptions?.stdinData != null ? { stdinData: execOptions.stdinData } : {}),
          }),
      },
      platform: descriptor.platform.os === 'Windows' ? 'Windows' : descriptor.platform.os === 'Darwin' ? 'Darwin' : 'Linux',
      zavorthPath: descriptor.zavorthPath,
      zavorthHome: descriptor.zavorthHome,
    };
    const expected = {
      ownershipId: descriptor.ownershipId,
      pid: descriptor.pid,
      spawnNonce: descriptor.spawnNonce,
      startedAt: descriptor.startedAt,
      creationTime: descriptor.creationTime,
      profile: profile.ssh.remoteProfile ?? '',
      zavorthPath: descriptor.zavorthPath,
      zavorthHome: descriptor.zavorthHome,
    };

    return runManagedSshUpdate({
      connectionId: profile.id,
      correlationId,
      scopes: [{ key: profile.id, profile: profile.ssh.remoteProfile ?? '' }],
      preflightRemote: async () => {
        await assertRemoteInstallUpdateClear(sshExec, descriptor.zavorthHome);
        await assertManagedUpdatePreflightClear(target, correlationId);
      },
      drainScope: async () => {
        await terminateOwnedDashboardForUpdate(sshExec, expected);
      },
      updateRemote: () => executeManagedRemoteUpdate(target, correlationId),
      awaitRestoreClearance: () => waitForManagedRemoteClearance(target, correlationId, { requireTerminal: true }),
      closeTransports: () => this.#teardownSshScope(profile.id),
      restoreScope: async () => {
        const restored = await this.#ensureSshBackend(profile, {});
        if (!restored.ok) {
          throw new Error(restored.error || 'SSH restore failed.');
        }
      },
      releaseGate,
    });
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
    await this.#sshCoordinator.cancelAndWait(profileId, async () => {
      await this.#teardownSshScope(profileId);
    });
    await Promise.all([
      this.#pool.stop(profilePoolKey(profileId, 'local')),
      this.#pool.stop(profilePoolKey(profileId, 'remote')),
    ]);
  }

  async dispose(): Promise<void> {
    this.#disposed = true;
    this.#sshCoordinator.shutdown();
    this.#keepalives.stopAll();
    for (const scope of [...this.#sshStates.keys()]) {
      await this.#teardownSshScope(scope).catch(() => undefined);
    }
    await this.#sshTeardowns.finish(this.#sshCoordinator.promises(), async () => undefined);
    await this.#pool.stopAll();
  }
}
