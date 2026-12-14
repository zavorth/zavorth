/**
 * RemoteSshEngine — remote execution backend via SSH.
 * Implements IContainerEngine. Executes commands on a remote host through
 * SSH, useful for offloading sandbox workloads to another machine.
 * No local container creation; "create" establishes an SSH session placeholder.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { logger } from '../../../../../logger.js';
import {
  buildSafeRemoteCommand,
  validateSshTarget,
} from '../../../../execution/infrastructure/environment/RemoteEnvironmentUtils.js';

const execFileAsync = promisify(execFile);
import { spawnCommand } from '../../../../../shared/runtime/core/CommandSpawn.js';
import type {
  ContainerHandle,
  ContainerSpec,
  ExecRequest,
  ExecResult,
  EngineCapabilities,
} from '../../../domain/models/index.js';
import type { IContainerEngine } from '../../../domain/ports/IContainerEngine.js';
import {
  quotePosixArg,
  SshRemoteCapabilityProvider,
  type IWorkspaceFsProvider,
  type ISubprocessProvider,
  type ISandboxProvider,
} from './RemoteCapabilitySeams.js';

export interface RemoteSshEngineOptions {
  readonly host: string;
  readonly port?: number;
  readonly user: string;
  readonly keyPath?: string;
  readonly password?: string;
  readonly connectTimeoutMs?: number;
}

export class RemoteSshEngine implements IContainerEngine {
  public readonly name = 'remote-ssh';
  public readonly capabilities: EngineCapabilities = {
    exec: true,
    attach: false,
    snapshot: false,
    desktop: false,
    rootless: true,
  };

  private readonly options: Required<RemoteSshEngineOptions>;
  private readonly sessions = new Map<string, { host: string; user: string; connectedAt: Date }>();

  constructor(options: RemoteSshEngineOptions) {
    this.options = {
      host: options.host,
      port: options.port ?? 22,
      user: options.user,
      keyPath: options.keyPath ?? '',
      password: options.password ?? '',
      connectTimeoutMs: options.connectTimeoutMs ?? 10_000,
    };
  }

  public async isAvailable(): Promise<boolean> {
    // SSH is available if the ssh client binary exists on the host
    try {
      const { execFileSync } = await import('child_process');
      execFileSync('ssh', ['-V'], { stdio: 'pipe', timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }

  public async create(spec: ContainerSpec): Promise<ContainerHandle> {
    const id = `remote-ssh-${Math.random().toString(36).slice(2, 10)}`;

    // Verify SSH reachability before registering a "session"
    const reachable = await this.probeSsh();
    if (!reachable) {
      throw new Error(
        `[RemoteSshEngine] Cannot reach ${this.options.user}@${this.options.host}:${this.options.port}. SSH unavailable.`,
      );
    }

    this.sessions.set(id, {
      host: this.options.host,
      user: this.options.user,
      connectedAt: new Date(),
    });

    const handle: ContainerHandle = {
      id,
      engine: 'remote-ssh',
      status: 'running',
      ports: this.extractPorts(spec),
      urls: this.extractUrls(spec),
      createdAt: new Date(),
      expiresAt: spec.ttlMs
        ? new Date(Date.now() + spec.ttlMs)
        : undefined,
    };

    logger.info('[RemoteSshEngine] Created SSH session', {
      id,
      host: this.options.host,
      user: this.options.user,
    });

    return handle;
  }

  public async exec(
    handle: ContainerHandle,
    request: ExecRequest,
  ): Promise<ExecResult> {
    const session = this.sessions.get(handle.id);
    if (!session) {
      return {
        stdout: '',
        stderr: `[RemoteSshEngine] Session ${handle.id} not found.`,
        exitCode: -1,
        durationMs: 0,
      };
    }

    const startedAt = Date.now();
    const sshArgs = this.buildSshArgs();
    const remoteCommand = buildSafeRemoteCommand(request.command, request.args ?? []);

    try {
      const { stdout, stderr } = await execFileAsync('ssh', [...sshArgs, remoteCommand], {
        encoding: 'utf8',
        timeout: request.timeoutMs ?? 30_000,
        env: this.buildSshEnv(),
      });

      return {
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
        exitCode: 0,
        durationMs: Date.now() - startedAt,
      };
    } catch (error: unknown) {
      const execError = error as { stdout?: string | Buffer; stderr?: string | Buffer; code?: number | string | null };
      const stdout = execError.stdout ? String(execError.stdout) : '';
      const stderr = execError.stderr ? String(execError.stderr) : String(error);
      const exitCode = typeof execError.code === 'number' ? execError.code : -1;

      logger.error('[RemoteSshEngine] Remote exec failed', {
        id: handle.id,
        host: session.host,
        error: stderr,
      });

      return {
        stdout,
        stderr,
        exitCode,
        durationMs: Date.now() - startedAt,
      };
    }
  }

  public async remove(handle: ContainerHandle): Promise<void> {
    this.sessions.delete(handle.id);
    logger.info('[RemoteSshEngine] Removed SSH session', { id: handle.id });
  }

  public listSessions(): readonly { id: string; host: string; user: string; connectedAt: Date }[] {
    return Array.from(this.sessions.entries()).map(([id, s]) => ({ id, ...s }));
  }

  // -------- private --------

  private buildSshArgs(): string[] {
    const validated = validateSshTarget({
      user: this.options.user,
      host: this.options.host,
      port: this.options.port,
    });
    const args: string[] = [];
    args.push('-p', String(validated.port));
    args.push('-o', 'StrictHostKeyChecking=accept-new');
    args.push('-o', 'BatchMode=yes');
    args.push('-o', 'ConnectTimeout=' + Math.max(1, Math.floor(this.options.connectTimeoutMs / 1000)));
    if (this.options.keyPath) {
      args.push('-i', this.options.keyPath);
    }
    args.push(`${validated.user}@${validated.host}`);
    return args;
  }

  private buildSshEnv(): NodeJS.ProcessEnv {
    return { ...process.env };
  }

  private async probeSsh(): Promise<boolean> {
    try {
      const { execFileSync } = await import('child_process');
      execFileSync(
        'ssh',
        [...this.buildSshArgs(), 'true'],
        {
          encoding: 'utf8',
          stdio: 'pipe',
          timeout: this.options.connectTimeoutMs,
        },
      );
      return true;
    } catch {
      return false;
    }
  }

  private extractPorts(spec: ContainerSpec): readonly { hostPort: number; containerPort: number }[] {
    return (
      spec.network?.ports?.map((p) => ({
        hostPort: p.hostPort ?? p.containerPort,
        containerPort: p.containerPort,
      })) ?? []
    );
  }

  private extractUrls(spec: ContainerSpec): readonly string[] {
    const urls: string[] = [];
    for (const p of spec.network?.ports ?? []) {
      const host = p.host ?? this.options.host;
      const hostPort = p.hostPort ?? p.containerPort;
      urls.push(`http://${host}:${hostPort}`);
    }
    return urls;
  }

  /**
   * Returns unified remote workspace capability seams (`fs`, `subprocess`, `sandbox`)
   * backed by this SSH engine so existing tools run transparently over SSH.
   */
  public createCapabilityProviders(remoteWorkspaceRoot = '.'): {
    readonly fs: IWorkspaceFsProvider;
    readonly subprocess: ISubprocessProvider;
    readonly sandbox: ISandboxProvider;
  } {
    const provider = new SshRemoteCapabilityProvider(async (remoteCommand, timeoutMs) => {
      const { execFile } = await import('node:child_process');
      const { promisify } = await import('node:util');
      const execFileAsync = promisify(execFile);
      const command =
        remoteWorkspaceRoot && remoteWorkspaceRoot !== '.'
          ? `cd ${quotePosixArg(remoteWorkspaceRoot)} && ${remoteCommand}`
          : remoteCommand;
      try {
        const res = await execFileAsync('ssh', [...this.buildSshArgs(), command], {
          encoding: 'utf8',
          timeout: timeoutMs ?? this.options.connectTimeoutMs,
          env: this.buildSshEnv(),
        });
        return { stdout: res.stdout ?? '', stderr: res.stderr ?? '', exitCode: 0 };
      } catch (error: unknown) {
        const execError = error as { stdout?: string | Buffer; stderr?: string | Buffer; status?: number | null };
        return {
          stdout: execError.stdout ? String(execError.stdout) : '',
          stderr: execError.stderr ? String(execError.stderr) : String(error),
          exitCode: typeof execError.status === 'number' ? execError.status : -1,
        };
      }
    });
    return {
      fs: provider.fs,
      subprocess: provider.subprocess,
      sandbox: provider,
    };
  }
}
