import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../../../../shared/config/index.js';
import { logger } from '../../../../logger.js';
import { spawnCommand, spawnNativeCommand } from '../../../../shared/runtime/core/CommandSpawn.js';
import { ZavorthPublicError, type PublicErrorDetail } from '../../../../contracts/public/errors.js';
import { SandboxPolicyService } from './SandboxPolicyService.js';
import { SandboxPortHuntingService } from './SandboxPortHuntingService.js';
import { DockerSandboxRuntime } from './DockerSandboxRuntime.js';
import {
  desktopSessionHandleSchema,
  desktopSessionOptionsSchema,
  type DesktopSessionHandle,
  type DesktopSessionOptions,
  type ISandboxRuntime,
  type SandboxRequest,
  type SandboxResult,
} from './ISandboxRuntime.js';

/**
 * Typed failure: the desktop session machinery (docker CLI / daemon) is
 * unavailable or a container operation failed. Never silently degraded.
 */
export class DesktopSessionUnavailableError extends ZavorthPublicError {
  public readonly agentId: string;

  public constructor(message: string, agentId: string, details?: PublicErrorDetail[]) {
    super(503, 'SANDBOX_DESKTOP_SESSION_UNAVAILABLE', message, details);
    this.name = 'DesktopSessionUnavailableError';
    this.agentId = agentId;
  }
}

/** Typed failure: the requested desktop session's TTL has elapsed and the session was destroyed. */
export class DesktopSessionExpiredError extends ZavorthPublicError {
  public readonly agentId: string;

  public constructor(message: string, agentId: string, details?: PublicErrorDetail[]) {
    super(410, 'SANDBOX_DESKTOP_SESSION_EXPIRED', message, details);
    this.name = 'DesktopSessionExpiredError';
    this.agentId = agentId;
  }
}

/** Result of a single docker CLI invocation, produced by the injectable command delegate. */
export interface DesktopDockerCommandResult {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Command delegate every docker interaction goes through. Injected by unit
 * tests so no test ever needs a real Docker daemon, Xvfb or VNC server.
 */
export type DesktopDockerCommandRunner = (
  command: string,
  args: readonly string[],
  timeoutMs: number,
) => Promise<DesktopDockerCommandResult>;

export interface DesktopSandboxRuntimeOptions {
  /** Injectable docker CLI seam (defaults to spawning the configured docker CLI). */
  commandRunner?: DesktopDockerCommandRunner;
  /**
   * Injectable host-port acquisition for the loopback VNC publish. Defaults
   * to the SandboxPortHuntingService — the SAME hunting service and port
   * allowlist serve() uses. One port policy, no parallel machinery.
   */
  exposePort?: () => Promise<number>;
  /** Shared port hunting service reused from serve(); injectable for tests. */
  portHuntingService?: SandboxPortHuntingService;
  /** Shared port policy reused from serve(); injectable for tests. */
  policyService?: SandboxPolicyService;
  /**
   * Base image shipping Xvfb + a VNC server. Zod-validated at construction;
   * see DesktopSandboxRuntime.DEFAULT_IMAGE_NAME for the documented default.
   */
  imageName?: string;
  /** Injectable clock for tests. */
  now?: () => number;
  /** Timeout for a single docker CLI invocation. */
  commandTimeoutMs?: number;
}

/** Introspection record for a live desktop session (mirrors SandboxServeProcess). */
export interface DesktopSessionRecord {
  readonly agentId: string;
  readonly containerId: string;
  readonly containerName: string;
  readonly display: string;
  readonly hostPort: number;
  readonly vncUrl: string;
  readonly ttlMs: number;
  readonly createdAt: string;
  readonly expiresAt: string;
}

interface DesktopSessionEntry {
  readonly agentId: string;
  readonly containerId: string;
  readonly containerName: string;
  readonly display: string;
  readonly hostPort: number;
  readonly vncUrl: string;
  readonly createdAt: string;
  ttlMs: number;
  expiresAt: number;
  ttlTimer: NodeJS.Timeout;
}

const desktopImageNameSchema = z.string().min(1, 'imageName must be a non-empty docker image reference');

/** Host publish port: integer, non-privileged — mirrors the SandboxPolicyService boundary. */
const desktopHostPortSchema = z.number().int().min(1025).max(65535);

/**
 * DesktopSandboxRuntime — the container-world implementation of the optional
 * `openDesktop()` capability on ISandboxRuntime.
 *
 * ONE machine system: it does not reimplement execution or port management.
 * One-shot `execute()` is delegated to the existing DockerSandboxRuntime, and
 * the VNC publish port is acquired through the same SandboxPortHuntingService
 * + SandboxPolicyService that serve() uses.
 *
 * Session model: one PERSISTENT container per agentId (not one-shot). The
 * same agentId reuses its live session with a refreshed TTL; a different
 * agentId gets a new isolated session. TTL expiry destroys the container via
 * both a timer and a check-on-access, so an injected (fake) clock works
 * without waiting for real time to pass.
 */
export class DesktopSandboxRuntime implements ISandboxRuntime {
  /**
   * Default base image for desktop sessions: `selenium/standalone-chrome` is
   * a well-known public Docker Hub image shipping Xvfb plus a VNC server
   * listening on container port 5900. This runtime NEVER builds custom
   * images — operators inject any Xvfb+VNC image via `imageName` (for
   * example `accetto/ubuntu-vnc-xfce` or a pinned internal mirror). The
   * only contract the image must honor: VNC reachable on
   * DesktopSandboxRuntime.CONTAINER_VNC_PORT.
   */
  public static readonly DEFAULT_IMAGE_NAME = 'selenium/standalone-chrome';

  /** VNC port INSIDE the container. As a HOST port 5900 is blocked by SandboxPolicyService, so host publishes hunt 4300-4399. */
  public static readonly CONTAINER_VNC_PORT = 5900;
  /** Loopback only — never 0.0.0.0, the same invariant serve() enforces. */
  public static readonly HOST = '127.0.0.1';
  /** Dedicated desktop publish range; 4000-4099 is studio, 4100-4299 is proxy. */
  public static readonly HOST_PORT_START = 4300;
  public static readonly HOST_PORT_END = 4399;
  /** Mirrors the 30-minute default TTL of serve(). */
  public static readonly DEFAULT_SESSION_TTL_MS = 30 * 60 * 1000;
  public static readonly DEFAULT_COMMAND_TIMEOUT_MS = 30_000;

  public readonly securityLevel = 'container' as const;

  private readonly commandRunner: DesktopDockerCommandRunner;
  private readonly exposePortImpl: (() => Promise<number>) | null;
  private readonly portHuntingService: SandboxPortHuntingService;
  private readonly policyService: SandboxPolicyService;
  private readonly imageName: string;
  private readonly now: () => number;
  private readonly commandTimeoutMs: number;
  private readonly dockerCliPath: string;
  /** Session registry: one live desktop session per agentId. */
  private readonly sessions = new Map<string, DesktopSessionEntry>();
  /** In-flight openDesktop operations, keyed by agentId, to serialize session creation. */
  private readonly opening = new Map<string, Promise<DesktopSessionHandle>>();
  private nextDisplayNumber = 1;
  private baseRuntime: ISandboxRuntime | null = null;

  public constructor(options: DesktopSandboxRuntimeOptions = {}) {
    this.commandRunner = options.commandRunner
      ?? ((command: string, args: readonly string[], timeoutMs: number) =>
        this.defaultCommandRunner(command, args, timeoutMs));
    this.exposePortImpl = options.exposePort ?? null;
    this.policyService = options.policyService ?? new SandboxPolicyService();
    this.portHuntingService = options.portHuntingService
      ?? new SandboxPortHuntingService(this.policyService);
    this.imageName = options.imageName !== undefined
      ? desktopImageNameSchema.parse(options.imageName)
      : DesktopSandboxRuntime.DEFAULT_IMAGE_NAME;
    this.now = options.now ?? (() => Date.now());
    this.commandTimeoutMs = options.commandTimeoutMs
      ?? DesktopSandboxRuntime.DEFAULT_COMMAND_TIMEOUT_MS;
    this.dockerCliPath = String(config.dockerCliPath || 'docker');
  }

  public async isAvailable(): Promise<boolean> {
    try {
      const result = await this.commandRunner(
        this.dockerCliPath,
        ['version', '--format', '{{.Server.Version}}'],
        this.commandTimeoutMs,
      );
      return result.exitCode === 0;
    } catch {
      return false;
    }
  }

  public async execute(request: SandboxRequest): Promise<SandboxResult> {
    // ONE machine system: one-shot execution is delegated to the existing
    // container runtime instead of being re-implemented here.
    return this.resolveBaseRuntime().execute(request);
  }

  /**
   * Opens (or reuses) the graphical desktop session owned by `agentId`.
   * - Live session for the same agentId → same container, TTL refreshed.
   * - Expired session for the same agentId → destroyed, fresh session created.
   * - Unknown agentId → new isolated session (own container, display, port).
   */
  public async openDesktop(options: DesktopSessionOptions): Promise<DesktopSessionHandle> {
    // Zod boundary: unknown or malformed fields reject fail-fast.
    const parsed = desktopSessionOptionsSchema.parse(options);
    const agentId = parsed.agentId;
    const ttlMs = parsed.ttlMs ?? DesktopSandboxRuntime.DEFAULT_SESSION_TTL_MS;

    const inFlight = this.opening.get(agentId);
    if (inFlight) {
      return inFlight;
    }

    const operation = this.openDesktopExclusive(agentId, ttlMs).finally(() => {
      this.opening.delete(agentId);
    });
    this.opening.set(agentId, operation);
    return operation;
  }

  /**
   * Introspection: the live session record for an agent, or null when none
   * exists. An expired session is destroyed on access and surfaced through
   * the typed DesktopSessionExpiredError — never silently as null.
   */
  public async getDesktopSession(agentId: string): Promise<DesktopSessionRecord | null> {
    const entry = this.sessions.get(agentId);
    if (!entry) {
      return null;
    }

    if (this.now() >= entry.expiresAt) {
      const expiredAtIso = new Date(entry.expiresAt).toISOString();
      const containerId = entry.containerId;
      await this.destroySession(agentId);
      throw new DesktopSessionExpiredError(
        `Desktop session for agent "${agentId}" expired at ${expiredAtIso} and was destroyed (container ${containerId}). Call openDesktop() to start a fresh session.`,
        agentId,
        [{ code: 'DESKTOP_SESSION_TTL_ELAPSED', message: `expired at ${expiredAtIso}`, target: containerId }],
      );
    }

    return this.toRecord(entry);
  }

  /** Explicit teardown of an agent's desktop session (mirrors stopServe). */
  public async closeDesktop(agentId: string): Promise<boolean> {
    const entry = this.sessions.get(agentId);
    if (!entry) {
      return false;
    }
    await this.destroySession(agentId);
    return true;
  }

  /** Active sessions, mirrors listActiveServers() on the contract. */
  public listActiveDesktopSessions(): readonly DesktopSessionRecord[] {
    return [...this.sessions.values()].map((entry) => this.toRecord(entry));
  }

  private async openDesktopExclusive(agentId: string, ttlMs: number): Promise<DesktopSessionHandle> {
    const existing = this.sessions.get(agentId);
    if (existing) {
      if (this.now() >= existing.expiresAt) {
        // Check-on-access: the TTL elapsed before the timer swept it —
        // destroy first, then hand out a brand-new isolated session.
        await this.destroySession(agentId);
      } else {
        return this.refreshSession(existing, ttlMs);
      }
    }

    return this.createSession(agentId, ttlMs);
  }

  private async createSession(agentId: string, ttlMs: number): Promise<DesktopSessionHandle> {
    const hostPort = await this.acquireHostPort(agentId);
    const containerName = this.buildContainerName(agentId);
    const display = `:${this.nextDisplayNumber}`;
    this.nextDisplayNumber += 1;

    // One PERSISTENT container per session (-d, no --rm): the desktop must
    // survive across calls until the TTL destroys it.
    const runArgs: readonly string[] = [
      'run',
      '-d',
      '--name', containerName,
      '-p', `${DesktopSandboxRuntime.HOST}:${hostPort}:${DesktopSandboxRuntime.CONTAINER_VNC_PORT}`,
      ...this.buildHardenedArgs(),
      this.imageName,
    ];

    let result: DesktopDockerCommandResult;
    try {
      result = await this.commandRunner(this.dockerCliPath, runArgs, this.commandTimeoutMs);
    } catch (error: unknown) {
      // Fail fast: no silent fallback to a degraded or unproxied session.
      throw new DesktopSessionUnavailableError(
        `Desktop session start for agent "${agentId}" failed: ${error instanceof Error ? error.message : String(error)}`,
        agentId,
        [{ code: 'DESKTOP_CONTAINER_START_FAILED', message: 'docker run threw', target: containerName }],
      );
    }

    const containerId = result.stdout.trim();
    if (result.exitCode !== 0 || !containerId) {
      throw new DesktopSessionUnavailableError(
        `Desktop session start for agent "${agentId}" failed (docker run exit code ${result.exitCode ?? 'null'}): ${this.formatCommandFailure(result)}`,
        agentId,
        [{ code: 'DESKTOP_CONTAINER_START_FAILED', message: this.formatCommandFailure(result), target: containerName }],
      );
    }

    const nowMs = this.now();
    const entry: DesktopSessionEntry = {
      agentId,
      containerId,
      containerName,
      display,
      hostPort,
      vncUrl: `vnc://${DesktopSandboxRuntime.HOST}:${hostPort}`,
      ttlMs,
      expiresAt: nowMs + ttlMs,
      createdAt: new Date(nowMs).toISOString(),
      ttlTimer: this.scheduleExpiry(agentId, ttlMs),
    };

    this.sessions.set(agentId, entry);
    logger.info(
      `[DesktopSandboxRuntime] Opened desktop session for agent "${agentId}": container ${containerId} at ${entry.vncUrl} (display ${display}, ttl ${ttlMs}ms).`,
    );

    return this.buildHandle(entry);
  }

  private refreshSession(entry: DesktopSessionEntry, ttlMs: number): DesktopSessionHandle {
    clearTimeout(entry.ttlTimer);
    entry.ttlMs = ttlMs;
    entry.expiresAt = this.now() + ttlMs;
    entry.ttlTimer = this.scheduleExpiry(entry.agentId, ttlMs);
    logger.info(
      `[DesktopSandboxRuntime] Reused desktop session for agent "${entry.agentId}" (container ${entry.containerId}); TTL refreshed to ${ttlMs}ms.`,
    );
    return this.buildHandle(entry);
  }

  /**
   * Destroys the agent's container. Idempotent. The registry entry is only
   * removed AFTER a confirmed teardown, so a failed `docker rm` stays
   * visible and is retried on the next access — never silently leaked.
   */
  private async destroySession(agentId: string): Promise<void> {
    const entry = this.sessions.get(agentId);
    if (!entry) {
      return;
    }

    let result: DesktopDockerCommandResult;
    try {
      result = await this.commandRunner(
        this.dockerCliPath,
        ['rm', '-f', entry.containerId],
        this.commandTimeoutMs,
      );
    } catch (error: unknown) {
      throw new DesktopSessionUnavailableError(
        `Desktop session teardown for agent "${agentId}" failed: ${error instanceof Error ? error.message : String(error)}`,
        agentId,
        [{ code: 'DESKTOP_CONTAINER_TEARDOWN_FAILED', message: 'docker rm -f threw', target: entry.containerId }],
      );
    }

    if (result.exitCode !== 0) {
      throw new DesktopSessionUnavailableError(
        `Desktop session teardown for agent "${agentId}" failed (docker rm exit code ${result.exitCode ?? 'null'}): ${this.formatCommandFailure(result)}. Container ${entry.containerId} may still be running.`,
        agentId,
        [{ code: 'DESKTOP_CONTAINER_TEARDOWN_FAILED', message: this.formatCommandFailure(result), target: entry.containerId }],
      );
    }

    clearTimeout(entry.ttlTimer);
    this.sessions.delete(agentId);
    logger.info(
      `[DesktopSandboxRuntime] Destroyed desktop session container ${entry.containerId} for agent "${agentId}".`,
    );
  }

  /** TTL timer callback: destroy when the authoritative clock says expired. */
  private async expireOnTimer(agentId: string): Promise<void> {
    const entry = this.sessions.get(agentId);
    if (!entry) {
      return;
    }

    if (this.now() < entry.expiresAt) {
      // Injected-clock skew: the authoritative clock still says the session
      // is live. Reschedule instead of destroying a live session.
      const remainingMs = Math.max(1, entry.expiresAt - this.now());
      entry.ttlTimer = this.scheduleExpiry(agentId, remainingMs);
      return;
    }

    try {
      await this.destroySession(agentId);
      logger.info(
        `[DesktopSandboxRuntime] Desktop session for agent "${agentId}" expired; container destroyed by TTL timer.`,
      );
    } catch (error: unknown) {
      // Timers must never crash the process. The registry entry is kept so
      // the teardown is retried on the next access. Log loudly, never silent.
      logger.warn('[DesktopSandboxRuntime] TTL timer failed to destroy expired desktop session', {
        agentId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private scheduleExpiry(agentId: string, ttlMs: number): NodeJS.Timeout {
    const timer = setTimeout(() => {
      void this.expireOnTimer(agentId);
    }, Math.max(1, ttlMs));
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    return timer;
  }

  private async acquireHostPort(agentId: string): Promise<number> {
    const port = this.exposePortImpl
      ? await this.exposePortImpl()
      : await this.portHuntingService.findAvailablePort({
          startPort: DesktopSandboxRuntime.HOST_PORT_START,
          endPort: DesktopSandboxRuntime.HOST_PORT_END,
          host: DesktopSandboxRuntime.HOST,
        });

    // Fail fast on a broken seam: the publish must be a valid, non-privileged
    // port accepted by the shared port policy — one policy for every path.
    const parsedPort = desktopHostPortSchema.parse(port);
    if (!this.policyService.isPortAllowed(parsedPort)) {
      throw new DesktopSessionUnavailableError(
        `Desktop session host port ${parsedPort} was rejected by the shared sandbox port policy.`,
        agentId,
        [{ code: 'DESKTOP_PORT_POLICY_REJECTED', message: `port ${parsedPort} is not allowed`, target: String(parsedPort) }],
      );
    }
    return parsedPort;
  }

  /**
   * Mirrors DockerSandboxRuntime.buildHardenedArgs() for the desktop world.
   * Two deliberate, documented deviations:
   *   - no `--network none`: a desktop session must publish its VNC port.
   *     The publish is loopback-only (127.0.0.1), preserving the serve()
   *     invariant — never 0.0.0.0.
   *   - no `--read-only` rootfs: Xvfb and the VNC server need writable X11
   *     runtime state (/tmp/.X11-unix); resource and capability caps still apply.
   */
  private buildHardenedArgs(): string[] {
    const args: string[] = [];

    if (config.dockerSandboxRuntime) {
      args.push('--runtime', config.dockerSandboxRuntime);
    }

    args.push('--memory', `${Math.max(256, config.dockerSandboxMemoryMb)}m`);
    args.push('--cpus', String(config.dockerSandboxCpuLimit));
    args.push('--pids-limit', String(Math.max(16, config.dockerSandboxPidsLimit)));

    if (config.dockerSandboxCapDropAll) {
      args.push('--cap-drop', 'ALL');
    }

    if (config.dockerSandboxNoNewPrivileges) {
      args.push('--security-opt', 'no-new-privileges');
    }

    return args;
  }

  /**
   * Zavorth-assigned X display identity per session (':1', ':2', ...), unique
   * and never reused within this runtime, so the registry and clients can
   * tell isolated desktops apart. The authoritative client endpoint is
   * always the loopback `vncUrl`.
   */
  private buildContainerName(agentId: string): string {
    // Mechanical formatting to the docker name grammar
    // ([a-zA-Z0-9][a-zA-Z0-9_.-]*) — not a security decision.
    const safeAgentId = agentId.replace(/[^a-zA-Z0-9_.-]/g, '-').slice(0, 48) || 'agent';
    return `zavorth-desktop-${safeAgentId}-${uuidv4().slice(0, 8)}`;
  }

  private buildHandle(entry: DesktopSessionEntry): DesktopSessionHandle {
    // Zod boundary on output: a handle that drifted from the contract fails loudly.
    return desktopSessionHandleSchema.parse({
      vncUrl: entry.vncUrl,
      display: entry.display,
      ttlMs: entry.ttlMs,
      agentId: entry.agentId,
    });
  }

  private toRecord(entry: DesktopSessionEntry): DesktopSessionRecord {
    return {
      agentId: entry.agentId,
      containerId: entry.containerId,
      containerName: entry.containerName,
      display: entry.display,
      hostPort: entry.hostPort,
      vncUrl: entry.vncUrl,
      ttlMs: entry.ttlMs,
      createdAt: entry.createdAt,
      expiresAt: new Date(entry.expiresAt).toISOString(),
    };
  }

  private formatCommandFailure(result: DesktopDockerCommandResult): string {
    return String(result.stderr || result.stdout || 'docker CLI produced no output').trim();
  }

  private resolveBaseRuntime(): ISandboxRuntime {
    // Lazily composed so merely constructing (or unit-testing) this runtime
    // never spawns the DockerSandboxRuntime's startup side effects.
    if (!this.baseRuntime) {
      this.baseRuntime = new DockerSandboxRuntime();
    }
    return this.baseRuntime;
  }

  private shouldUseWindowsShell(command: string): boolean {
    return process.platform === 'win32' && /\.(cmd|bat)$/i.test(String(command || ''));
  }

  /** Default docker CLI seam — same spawn pattern as DockerSandboxRuntime. */
  private defaultCommandRunner(
    command: string,
    args: readonly string[],
    timeoutMs: number,
  ): Promise<DesktopDockerCommandResult> {
    return new Promise<DesktopDockerCommandResult>((resolve) => {
      const child = this.shouldUseWindowsShell(command)
        ? spawnCommand(command, [...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
        : spawnNativeCommand(command, [...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });

      let stdout = '';
      let stderr = '';

      child.stdout?.on('data', (chunk: Buffer | string) => {
        stdout += chunk.toString();
      });
      child.stderr?.on('data', (chunk: Buffer | string) => {
        stderr += chunk.toString();
      });

      const timeout = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch (error: unknown) {
          logger.warn('[DesktopSandboxRuntime] Failed to kill timed-out docker command', {
            error: error instanceof Error ? error.message : String(error),
          });
        }
        resolve({
          exitCode: null,
          stdout,
          stderr: `${stderr}\n[DesktopSandboxRuntime] Timeout after ${timeoutMs}ms.`,
        });
      }, timeoutMs);

      child.on('close', (code) => {
        clearTimeout(timeout);
        resolve({ exitCode: code, stdout, stderr });
      });

      child.on('error', (error: Error) => {
        clearTimeout(timeout);
        resolve({
          exitCode: null,
          stdout,
          stderr: `${stderr}\n[DesktopSandboxRuntime] Failed to start docker CLI: ${error.message}`,
        });
      });
    });
  }
}
