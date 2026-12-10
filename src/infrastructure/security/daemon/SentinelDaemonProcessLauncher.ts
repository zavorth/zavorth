import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SentinelIpcClient } from '../../../domain/security/sentinel/SentinelIpcClient.js';
import type { SentinelDaemonSupervisorPort } from '../../../domain/security/sentinel/SentinelHarnessComposition.js';
import { logger } from '../../../logger.js';

export type SentinelDaemonLaunchErrorCode =
  | 'spawn-failed'
  | 'handshake-timeout'
  | 'isolation-violation';

export class SentinelDaemonLaunchError extends Error {
  public constructor(
    public readonly code: SentinelDaemonLaunchErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SentinelDaemonLaunchError';
  }
}

export interface SentinelDaemonLauncherOptions {
  /** Absolute module path of the standalone host entrypoint (tests may override). */
  readonly hostModulePath?: string;
  /** Deadline for the stdout handshake of one spawn, in milliseconds. */
  readonly handshakeTimeoutMs?: number;
  /** How many times an unexpectedly exited daemon is respawned before giving up. */
  readonly respawnLimit?: number;
}

export interface SentinelDaemonHandshake {
  readonly socketPath: string;
  readonly authToken: string;
  readonly pid: number;
}

export type SentinelSupervisionEvent =
  | { readonly type: 'respawned'; readonly attempt: number; readonly handshake: SentinelDaemonHandshake }
  | { readonly type: 'respawn-exhausted'; readonly attempts: number; readonly lastError: string };

export interface SentinelDaemonProcessHandle {
  /** First-verified daemon snapshot: satisfies the supervisor binding port. */
  readonly socketPath: string;
  readonly authToken: string;
  readonly daemonPid: number;
  /** Live PID of the sentinel daemon process (refreshes after a respawn). */
  getDaemonPid(): number;
  /** Socket/pipe path of the live daemon (refreshes after a respawn). */
  getSocketPath(): string;
  /** Authentication token of the live daemon (refreshes after a respawn). */
  getAuthToken(): string;
  /** Connected, authenticated IPC client for the live daemon. */
  getClient(): SentinelIpcClient;
  /** Subscription for supervision events; returns an unsubscribe function. */
  onSupervisionEvent(listener: (event: SentinelSupervisionEvent) => void): () => void;
  /** Intentional teardown: kills the daemon tree and releases the socket. Never respawns. */
  stop(): Promise<void>;
}

type SupervisionState = {
  child: ChildProcess;
  handshake: SentinelDaemonHandshake;
  client: SentinelIpcClient;
};

function resolveTsxEntryPoint(): string {
  // Anchored at the repository root — the same cwd contract every other
  // process-spawning service in the repo already relies on.
  const candidate = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (!fs.existsSync(candidate)) {
    throw new SentinelDaemonLaunchError(
      'spawn-failed',
      `tsx CLI not found at ${candidate}; the supervisor must run from the repository root.`,
    );
  }
  return candidate;
}

function resolveHostModulePath(): string {
  return path.resolve(
    process.cwd(),
    'src',
    'infrastructure',
    'security',
    'daemon',
    'SentinelDaemonHost.ts',
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseHandshakeLine(line: string): SentinelDaemonHandshake | null {
  try {
    const parsed = JSON.parse(line) as Partial<SentinelDaemonHandshake> & { sentinelHandshake?: boolean };
    if (
      parsed.sentinelHandshake === true &&
      typeof parsed.socketPath === 'string' &&
      typeof parsed.authToken === 'string' &&
      typeof parsed.pid === 'number'
    ) {
      return {
        socketPath: parsed.socketPath,
        authToken: parsed.authToken,
        pid: parsed.pid,
      };
    }
  } catch (error) { logger.debug('Daemon logger line — not JSON.', error); }
  return null;
}

function onceExit(child: ChildProcess): Promise<boolean> {
  return new Promise((resolve) => {
    child.once('exit', () => resolve(true));
  });
}

/**
 * Out-of-process supervisor for the whole-agent Sentinel daemon (F13.1).
 *
 * Spawns the standalone host as a real operating-system process, consumes
 * the stdout credential handshake (never argv), and hard-fails unless the
 * daemon's PID differs from this process's PID — the physical memory
 * isolation this supervisor exists to guarantee. Unexpected exits are
 * supervised with bounded respawns; intentional stop() tears the whole
 * tree down (taskkill /T /F on Windows, SIGTERM -> SIGKILL elsewhere),
 * leaving zero zombie processes and zero orphan sockets.
 */
export class SentinelDaemonProcessLauncher implements SentinelDaemonSupervisorPort {
  private readonly hostModulePath: string;
  private readonly handshakeTimeoutMs: number;
  private readonly respawnLimit: number;

  private state: SupervisionState | null = null;
  private intentionalStop = false;
  private respawnAttempts = 0;
  private readonly supervisionListeners = new Set<(event: SentinelSupervisionEvent) => void>();
  private exitHandler: (() => void) | null = null;

  public constructor(options?: SentinelDaemonLauncherOptions) {
    this.hostModulePath = options?.hostModulePath ?? resolveHostModulePath();
    this.handshakeTimeoutMs = options?.handshakeTimeoutMs ?? 30_000;
    this.respawnLimit = options?.respawnLimit ?? 3;
  }

  /** Spawns, handshakes and verifies the isolated daemon. Fail-closed. */
  public async start(): Promise<SentinelDaemonProcessHandle> {
    if (this.state) {
      throw new SentinelDaemonLaunchError('spawn-failed', 'Launcher already supervises a daemon; call stop() first.');
    }
    this.intentionalStop = false;
    this.respawnAttempts = 0;
    this.state = await this.spawnAndVerify();
    this.watchUnexpectedExit();
    const snapshot = this.currentHandshake();
    return {
      socketPath: snapshot.socketPath,
      authToken: snapshot.authToken,
      daemonPid: snapshot.pid,
      getDaemonPid: () => this.currentHandshake().pid,
      getSocketPath: () => this.currentHandshake().socketPath,
      getAuthToken: () => this.currentHandshake().authToken,
      getClient: () => this.currentState().client,
      onSupervisionEvent: (listener) => {
        this.supervisionListeners.add(listener);
        return () => this.supervisionListeners.delete(listener);
      },
      stop: () => this.stop(),
    };
  }

  public async stop(): Promise<void> {
    this.intentionalStop = true;
    const state = this.state;
    this.state = null;
    if (!state) {
      return;
    }
    try {
      await state.client.disconnect();
    } catch (error) { logger.debug('Client teardown is best-effort; tree-kill is authoritative.', error); }
    await this.killTree(state.child);
    logger.info('[SentinelDaemonLauncher] Daemon stopped by request', { pid: state.handshake.pid });
  }

  private currentHandshake(): SentinelDaemonHandshake {
    return this.currentState().handshake;
  }

  private currentState(): SupervisionState {
    if (!this.state) {
      throw new SentinelDaemonLaunchError('spawn-failed', 'Sentinel daemon is not running.');
    }
    return this.state;
  }

  private async spawnAndVerify(): Promise<SupervisionState> {
    const child = spawn(process.execPath, [resolveTsxEntryPoint(), this.hostModulePath], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let earlyExit: string | null = null;
    child.once('error', (err) => {
      earlyExit = `host spawn error: ${err.message}`;
    });
    child.once('exit', (code) => {
      earlyExit = `host exited before handshake (code ${code})`;
    });

    const handshake = await this.readHandshake(child, () => earlyExit);
    const client = new SentinelIpcClient({
      socketPath: handshake.socketPath,
      authToken: handshake.authToken,
      timeoutMs: 5_000,
    });

    try {
      await client.connect();
      const pong = await client.ping();
      if (pong.pid !== handshake.pid) {
        throw new SentinelDaemonLaunchError(
          'isolation-violation',
          `Handshake PID ${handshake.pid} does not match the daemon ping PID ${pong.pid}.`,
        );
      }
      if (pong.pid === process.pid) {
        throw new SentinelDaemonLaunchError(
          'isolation-violation',
          `Sentinel daemon PID ${pong.pid} equals the agent PID; refusing to run the supervisor in-process.`,
        );
      }
    } catch (err) {
      await this.killTree(child);
      try {
        await client.disconnect();
      } catch (error) { logger.debug('Best-effort.', error); }
      if (err instanceof SentinelDaemonLaunchError) {
        throw err;
      }
      throw new SentinelDaemonLaunchError(
        'spawn-failed',
        `Sentinel daemon verification failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    logger.info('[SentinelDaemonLauncher] Isolated daemon verified', {
      pid: handshake.pid,
      socketPath: handshake.socketPath,
    });
    return { child, handshake, client };
  }

  private readHandshake(child: ChildProcess, earlyExit: () => string | null): Promise<SentinelDaemonHandshake> {
    return new Promise<SentinelDaemonHandshake>((resolve, reject) => {
      let buffer = '';
      let settled = false;
      const deadline = setTimeout(() => {
        if (settled) return;
        settled = true;
        void this.killTree(child);
        reject(new SentinelDaemonLaunchError('handshake-timeout', `No daemon handshake within ${this.handshakeTimeoutMs}ms.`));
      }, this.handshakeTimeoutMs);

      const finish = (err: unknown, handshake?: SentinelDaemonHandshake): void => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        if (err) {
          reject(err);
        } else {
          resolve(handshake as SentinelDaemonHandshake);
        }
      };

      child.stdout?.on('data', (chunk) => {
        if (settled) return;
        buffer += chunk.toString();
        let newline = buffer.indexOf('\n');
        while (newline !== -1 && !settled) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf('\n');
          if (!line) continue;
          const handshake = parseHandshakeLine(line);
          if (handshake) {
            finish(null, handshake);
            return;
          }
          // Non-handshake stdout lines (daemon logger output) are skipped;
          // the handshake deadline remains the fail-closed catch-all.
        }
      });

      child.stderr?.on('data', (chunk) => {
        logger.debug('[SentinelDaemonLauncher] host stderr', { chunk: chunk.toString().slice(0, 200) });
      });

      const exitProbe = setInterval(() => {
        const failure = earlyExit();
        if (failure && !settled) {
          finish(new SentinelDaemonLaunchError('spawn-failed', failure));
        }
        if (settled) {
          clearInterval(exitProbe);
        }
      }, 200);
      child.once('exit', () => {
        clearInterval(exitProbe);
        const failure = earlyExit();
        if (!settled) {
          finish(new SentinelDaemonLaunchError('spawn-failed', failure ?? 'host exited before handshake'));
        }
      });
    });
  }

  private watchUnexpectedExit(): void {
    const state = this.state;
    if (!state) return;
    this.exitHandler = () => {
      if (this.intentionalStop || !this.state) return;
      void this.handleUnexpectedExit();
    };
    state.child.once('exit', this.exitHandler);
  }

  private async handleUnexpectedExit(): Promise<void> {
    const previous = this.state;
    if (previous) {
      try {
        await previous.client.disconnect();
      } catch (error) { logger.debug('Best-effort.', error); }
    }
    if (this.respawnAttempts >= this.respawnLimit) {
      const lastError = `daemon exited unexpectedly ${this.respawnAttempts + 1} times; respawn limit exhausted.`;
      this.state = null;
      logger.error('[SentinelDaemonLauncher] Respawn limit exhausted', { lastError });
      this.emitSupervisionEvent({ type: 'respawn-exhausted', attempts: this.respawnAttempts, lastError });
      return;
    }
    this.respawnAttempts += 1;
    logger.warn('[SentinelDaemonLauncher] Daemon exited unexpectedly; respawning', {
      attempt: this.respawnAttempts,
    });
    await delay(1_000);
    if (this.intentionalStop) return;
    try {
      const next = await this.spawnAndVerify();
      this.state = next;
      this.watchUnexpectedExit();
      this.emitSupervisionEvent({ type: 'respawned', attempt: this.respawnAttempts, handshake: next.handshake });
    } catch (err) {
      this.state = null;
      const lastError = err instanceof Error ? err.message : String(err);
      logger.error('[SentinelDaemonLauncher] Respawn failed', { lastError });
      this.emitSupervisionEvent({ type: 'respawn-exhausted', attempts: this.respawnAttempts, lastError });
    }
  }

  private emitSupervisionEvent(event: SentinelSupervisionEvent): void {
    for (const listener of this.supervisionListeners) {
      listener(event);
    }
  }

  private async killTree(child: ChildProcess): Promise<void> {
    if (child.exitCode !== null || child.killed) {
      return;
    }
    if (child.pid) {
      if (process.platform === 'win32') {
        // Windows has no POSIX tree-signal semantics: taskkill /T /F is the
        // reliable whole-tree termination (validated in SandboxProcessRuntime).
        try {
          spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
        } catch (killErr) {
          logger.warn('[SentinelDaemonLauncher] taskkill failed', { killErr });
          child.kill('SIGKILL');
        }
        await Promise.race([onceExit(child), delay(3_000)]);
      } else {
        child.kill('SIGTERM');
        const exited = await Promise.race([onceExit(child), delay(3_000).then(() => false)]);
        if (!exited) {
          child.kill('SIGKILL');
          await Promise.race([onceExit(child), delay(2_000)]);
        }
      }
    }
  }
}
