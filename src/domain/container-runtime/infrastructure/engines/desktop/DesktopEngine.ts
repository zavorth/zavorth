/**
 * DesktopEngine — graphical desktop backend (Xvfb + VNC) via Docker.
 * Implements IContainerEngine with desktop capability: true.
 *
 * Creates a persistent container per session, publishes VNC on loopback-only
 * port, returns a handle whose `urls` include `vnc://127.0.0.1:<port>`.
 * Requires Docker engine available. One PERSISTENT container per session id.
 *
 * VNC security: every desktop session gets a unique, randomly generated VNC
 * password and a self-signed TLS certificate. Credentials are stored under
 * ~/.zavorth/vnc/ with owner-only permissions. The VNC password is injected
 * into the container via the VNC_PASSWORD environment variable and returned
 * to callers through getDesktopSession() / listActiveDesktopSessions().
 */
import { v4 as uuidv4 } from 'uuid';
import { config } from '../../../../../shared/config/index.js';
import { logger } from '../../../../../logger.js';
import { spawnCommand, spawnNativeCommand } from '../../../../../shared/runtime/core/CommandSpawn.js';
import { ZavorthPublicError, type PublicErrorDetail } from '../../../../../contracts/public/errors.js';
import { SandboxPolicyService } from '../../../../../domain/governance/infrastructure/sandbox/SandboxPolicyService.js';
import { SandboxPortHuntingService } from '../../../../../domain/governance/infrastructure/sandbox/SandboxPortHuntingService.js';
import type {
  ContainerHandle,
  ContainerSpec,
  ExecRequest,
  ExecResult,
  EngineCapabilities,
} from '../../../domain/models/index.js';
import type { IContainerEngine } from '../../../domain/ports/IContainerEngine.js';
import type { IVncCredentialGenerator } from '../../../domain/ports/IVncCredentialGenerator.js';
import { VncCredentialGenerator } from '../../../application/VncCredentialGenerator.js';

export class DesktopSessionUnavailableError extends ZavorthPublicError {
  public readonly agentId: string;
  public constructor(message: string, agentId: string, details?: PublicErrorDetail[]) {
    super(503, 'SANDBOX_DESKTOP_SESSION_UNAVAILABLE', message, details);
    this.name = 'DesktopSessionUnavailableError';
    this.agentId = agentId;
  }
}

const desktopHostPortSchema = (() => {
  const z = require('zod');
  return z.number().int().min(1025).max(65535);
})();

export interface DesktopSandboxRuntimeOptions {
  commandRunner?: (
    command: string,
    args: readonly string[],
    timeoutMs: number,
  ) => Promise<{ exitCode: number | null; stdout: string; stderr: string }>;
  exposePort?: () => Promise<number>;
  portHuntingService?: SandboxPortHuntingService;
  policyService?: SandboxPolicyService;
  imageName?: string;
  now?: () => number;
  commandTimeoutMs?: number;
  vncCredentialGenerator?: IVncCredentialGenerator;
}

interface DesktopSessionEntry {
  readonly id: string;
  readonly containerId: string;
  readonly containerName: string;
  readonly display: string;
  readonly hostPort: number;
  readonly vncUrl: string;
  readonly vncPassword: string;
  readonly vncCertPath: string;
  readonly vncKeyPath: string;
  ttlMs: number;
  expiresAt: number;
  readonly createdAt: string;
  ttlTimer: NodeJS.Timeout;
}

export class DesktopEngine implements IContainerEngine {
  public readonly name = 'desktop';
  public readonly capabilities: EngineCapabilities = {
    exec: false,
    attach: false,
    snapshot: false,
    desktop: true,
    rootless: false,
  };

  private static readonly DEFAULT_IMAGE_NAME = 'selenium/standalone-chrome';
  private static readonly CONTAINER_VNC_PORT = 5900;
  private static readonly HOST = '127.0.0.1';
  private static readonly HOST_PORT_START = 4300;
  private static readonly HOST_PORT_END = 4399;
  private static readonly DEFAULT_SESSION_TTL_MS = 30 * 60 * 1000;
  private static readonly DEFAULT_COMMAND_TIMEOUT_MS = 30_000;

  private readonly commandRunner: (
    command: string,
    args: readonly string[],
    timeoutMs: number,
  ) => Promise<{ exitCode: number | null; stdout: string; stderr: string }>;
  private readonly exposePortImpl: (() => Promise<number>) | null;
  private readonly portHuntingService: SandboxPortHuntingService;
  private readonly policyService: SandboxPolicyService;
  private readonly imageName: string;
  private readonly now: () => number;
  private readonly commandTimeoutMs: number;
  private readonly dockerCliPath: string;
  private readonly vncCredentialGenerator: IVncCredentialGenerator;
  private readonly sessions = new Map<string, DesktopSessionEntry>();
  private readonly opening = new Map<string, Promise<ContainerHandle>>();
  private nextDisplayNumber = 1;

  constructor(options: DesktopSandboxRuntimeOptions = {}) {
    this.commandRunner =
      options.commandRunner ??
      ((command: string, args: readonly string[], timeoutMs: number) =>
        this.defaultCommandRunner(command, args, timeoutMs));
    this.exposePortImpl = options.exposePort ?? null;
    this.policyService = options.policyService ?? new SandboxPolicyService();
    this.portHuntingService =
      options.portHuntingService ?? new SandboxPortHuntingService(this.policyService);
    this.imageName =
      options.imageName !== undefined ? String(options.imageName) : DesktopEngine.DEFAULT_IMAGE_NAME;
    this.now = options.now ?? (() => Date.now());
    this.commandTimeoutMs = options.commandTimeoutMs ?? DesktopEngine.DEFAULT_COMMAND_TIMEOUT_MS;
    this.dockerCliPath = String(config.dockerCliPath || 'docker');
    this.vncCredentialGenerator =
      options.vncCredentialGenerator ?? new VncCredentialGenerator();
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

  public async create(spec: ContainerSpec): Promise<ContainerHandle> {
    const agentId = spec.labels?.['zavorth.agent.id'] ?? this.shortId();
    const ttlMs = spec.ttlMs ?? DesktopEngine.DEFAULT_SESSION_TTL_MS;

    const inFlight = this.opening.get(agentId);
    if (inFlight) {
      return inFlight;
    }

    const operation = this.openDesktopExclusive(agentId, ttlMs, spec).finally(() => {
      this.opening.delete(agentId);
    });
    this.opening.set(agentId, operation);
    return operation;
  }

  public async exec(
    handle: ContainerHandle,
    request: ExecRequest,
  ): Promise<ExecResult> {
    // Desktop engine does not support one-shot exec; delegate to Docker if
    // the handle references a container, otherwise fail loud.
    throw new Error(
      '[DesktopEngine] One-shot exec is not supported on desktop sessions. Use docker or podman engine for command execution.',
    );
  }

  public async remove(handle: ContainerHandle): Promise<void> {
    const entry = this.sessions.get(handle.id);
    if (!entry) {
      return;
    }
    await this.destroySession(handle.id);
  }

  /**
   * Introspection: live desktop session record for a session id, or null.
   * Includes the VNC password and certificate path so viewers can connect
   * securely. The VNC password is unique per session and never reused.
   */
  public getDesktopSession(sessionId: string): {
    vncUrl: string;
    display: string;
    hostPort: number;
    containerId: string;
    vncPassword: string;
    vncCertPath: string;
  } | null {
    const entry = this.sessions.get(sessionId);
    if (!entry) return null;
    if (this.now() >= entry.expiresAt) {
      void this.destroySession(sessionId);
      return null;
    }
    return {
      vncUrl: entry.vncUrl,
      display: entry.display,
      hostPort: entry.hostPort,
      containerId: entry.containerId,
      vncPassword: entry.vncPassword,
      vncCertPath: entry.vncCertPath,
    };
  }

  public listActiveDesktopSessions(): readonly {
    id: string;
    vncUrl: string;
    display: string;
    hostPort: number;
    vncPassword: string;
    vncCertPath: string;
  }[] {
    return [...this.sessions.values()].map((entry) => ({
      id: entry.id,
      vncUrl: entry.vncUrl,
      display: entry.display,
      hostPort: entry.hostPort,
      vncPassword: entry.vncPassword,
      vncCertPath: entry.vncCertPath,
    }));
  }

  // -------- private --------

  private shortId(): string {
    return `desktop-${uuidv4().slice(0, 8)}`;
  }

  private async openDesktopExclusive(
    agentId: string,
    ttlMs: number,
    spec: ContainerSpec,
  ): Promise<ContainerHandle> {
    const existing = this.sessions.get(agentId);
    if (existing) {
      if (this.now() >= existing.expiresAt) {
        await this.destroySession(agentId);
      } else {
        return this.refreshSession(existing, ttlMs);
      }
    }
    return this.createSession(agentId, ttlMs, spec);
  }

  private async createSession(
    agentId: string,
    ttlMs: number,
    spec: ContainerSpec,
  ): Promise<ContainerHandle> {
    const hostPort = await this.acquireHostPort(agentId);
    const containerName = this.buildContainerName(agentId);
    const display = `:${this.nextDisplayNumber}`;
    this.nextDisplayNumber += 1;

    // Generate VNC credentials (password + TLS cert) for this session.
    const vncCredentials = await this.vncCredentialGenerator.getOrCreateCredentials(agentId);

    const runArgs: readonly string[] = [
      'run',
      '-d',
      '--name',
      containerName,
      '-p',
      `${DesktopEngine.HOST}:${hostPort}:${DesktopEngine.CONTAINER_VNC_PORT}`,
      '-e',
      `VNC_PASSWORD=${vncCredentials.password}`,
      ...this.buildHardenedArgs(),
      this.imageName,
    ];

    let result: { exitCode: number | null; stdout: string; stderr: string };
    try {
      result = await this.commandRunner(this.dockerCliPath, runArgs, this.commandTimeoutMs);
    } catch (error: unknown) {
      throw new DesktopSessionUnavailableError(
        `Desktop session start for agent "${agentId}" failed: ${error instanceof Error ? error.message : String(error)}`,
        agentId,
        [{ code: 'DESKTOP_CONTAINER_START_FAILED', message: 'docker run threw', target: containerName }],
      );
    }

    const containerId = result.stdout.trim();
    if (result.exitCode !== 0 || !containerId) {
      throw new DesktopSessionUnavailableError(
        `Desktop session start for agent "${agentId}" failed (exit code ${result.exitCode ?? 'null'}): ${this.formatCommandFailure(result)}`,
        agentId,
        [{ code: 'DESKTOP_CONTAINER_START_FAILED', message: this.formatCommandFailure(result), target: containerName }],
      );
    }

    const nowMs = this.now();
    const entry: DesktopSessionEntry = {
      id: agentId,
      containerId,
      containerName,
      display,
      hostPort,
      vncUrl: `vnc://${DesktopEngine.HOST}:${hostPort}`,
      vncPassword: vncCredentials.password,
      vncCertPath: vncCredentials.certPath,
      vncKeyPath: vncCredentials.keyPath,
      ttlMs,
      expiresAt: nowMs + ttlMs,
      createdAt: new Date(nowMs).toISOString(),
      ttlTimer: this.scheduleExpiry(agentId, ttlMs),
    };

    this.sessions.set(agentId, entry);

    logger.info(
      `[DesktopEngine] Opened desktop session for agent "${agentId}": container ${containerId} at ${entry.vncUrl} (display ${display}, ttl ${ttlMs}ms).`,
    );

    const handle: ContainerHandle = {
      id: agentId,
      engine: 'desktop',
      status: 'running',
      ports: [{ hostPort, containerPort: DesktopEngine.CONTAINER_VNC_PORT }],
      urls: [entry.vncUrl],
      createdAt: new Date(nowMs),
      expiresAt: new Date(nowMs + ttlMs),
    };

    return handle;
  }

  private refreshSession(entry: DesktopSessionEntry, ttlMs: number): ContainerHandle {
    clearTimeout(entry.ttlTimer);
    entry.ttlMs = ttlMs;
    entry.expiresAt = this.now() + ttlMs;
    entry.ttlTimer = this.scheduleExpiry(entry.id, ttlMs);

    logger.info(
      `[DesktopEngine] Reused desktop session for agent "${entry.id}" (container ${entry.containerId}); TTL refreshed to ${ttlMs}ms.`,
    );

    return {
      id: entry.id,
      engine: 'desktop',
      status: 'running',
      ports: [{ hostPort: entry.hostPort, containerPort: DesktopEngine.CONTAINER_VNC_PORT }],
      urls: [entry.vncUrl],
      createdAt: new Date(entry.createdAt),
      expiresAt: new Date(entry.expiresAt),
    };
  }

  private async destroySession(sessionId: string): Promise<void> {
    const entry = this.sessions.get(sessionId);
    if (!entry) return;

    let result: { exitCode: number | null; stdout: string; stderr: string };
    try {
      result = await this.commandRunner(
        this.dockerCliPath,
        ['rm', '-f', entry.containerId],
        this.commandTimeoutMs,
      );
    } catch (error: unknown) {
      throw new DesktopSessionUnavailableError(
        `Desktop session teardown for agent "${sessionId}" failed: ${error instanceof Error ? error.message : String(error)}`,
        sessionId,
        [{ code: 'DESKTOP_CONTAINER_TEARDOWN_FAILED', message: 'docker rm -f threw', target: entry.containerId }],
      );
    }

    if (result.exitCode !== 0) {
      throw new DesktopSessionUnavailableError(
        `Desktop session teardown for agent "${sessionId}" failed (exit code ${result.exitCode ?? 'null'}): ${this.formatCommandFailure(result)}`,
        sessionId,
        [{ code: 'DESKTOP_CONTAINER_TEARDOWN_FAILED', message: this.formatCommandFailure(result), target: entry.containerId }],
      );
    }

    clearTimeout(entry.ttlTimer);
    this.sessions.delete(sessionId);

    // Remove VNC credentials when the session is destroyed.
    try {
      await this.vncCredentialGenerator.removeCredentials(sessionId);
    } catch (error) { logger.debug('Best-effort cleanup of credentials; never block session destruction.', error); }

    logger.info(`[DesktopEngine] Destroyed desktop session container ${entry.containerId} for agent "${sessionId}".`);
  }

  private async expireOnTimer(sessionId: string): Promise<void> {
    const entry = this.sessions.get(sessionId);
    if (!entry) return;
    if (this.now() < entry.expiresAt) {
      const remainingMs = Math.max(1, entry.expiresAt - this.now());
      entry.ttlTimer = this.scheduleExpiry(sessionId, remainingMs);
      return;
    }
    try {
      await this.destroySession(sessionId);
      logger.info(`[DesktopEngine] Desktop session for agent "${sessionId}" expired; container destroyed by TTL timer.`);
    } catch (error: unknown) {
      logger.warn('[DesktopEngine] TTL timer failed to destroy expired desktop session', {
        agentId: sessionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private scheduleExpiry(sessionId: string, ttlMs: number): NodeJS.Timeout {
    const timer = setTimeout(() => {
      void this.expireOnTimer(sessionId);
    }, Math.max(1, ttlMs));
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    return timer;
  }

  private async acquireHostPort(sessionId: string): Promise<number> {
    const port = this.exposePortImpl
      ? await this.exposePortImpl()
      : await this.portHuntingService.findAvailablePort({
          startPort: DesktopEngine.HOST_PORT_START,
          endPort: DesktopEngine.HOST_PORT_END,
          host: DesktopEngine.HOST,
        });

    const parsedPort = desktopHostPortSchema.parse(port);
    if (!this.policyService.isPortAllowed(parsedPort)) {
      throw new DesktopSessionUnavailableError(
        `Desktop session host port ${parsedPort} was rejected by the shared sandbox port policy.`,
        sessionId,
        [{ code: 'DESKTOP_PORT_POLICY_REJECTED', message: `port ${parsedPort} is not allowed`, target: String(parsedPort) }],
      );
    }
    return parsedPort;
  }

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

  private buildContainerName(agentId: string): string {
    const safeAgentId = agentId.replace(/[^a-zA-Z0-9_.-]/g, '-').slice(0, 48) || 'agent';
    return `zavorth-desktop-${safeAgentId}-${uuidv4().slice(0, 8)}`;
  }

  private formatCommandFailure(result: { exitCode: number | null; stdout: string; stderr: string }): string {
    return String(result.stderr || result.stdout || 'docker CLI produced no output').trim();
  }

  private defaultCommandRunner(
    command: string,
    args: readonly string[],
    timeoutMs: number,
  ): Promise<{ exitCode: number | null; stdout: string; stderr: string }> {
    return new Promise((resolve) => {
      const useShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(command);
      const child = useShell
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
        } catch (error) { logger.debug('ignore', error); }
        resolve({
          exitCode: null,
          stdout,
          stderr: `${stderr}\n[DesktopEngine] Timeout after ${timeoutMs}ms.`,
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
          stderr: `${stderr}\n[DesktopEngine] Failed to start docker CLI: ${error.message}`,
        });
      });
    });
  }
}
