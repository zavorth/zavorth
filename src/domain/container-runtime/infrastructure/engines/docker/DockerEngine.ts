/**
 * DockerEngine — container backend via Docker CLI.
 * Implements IContainerEngine. One-shot execution, container create/remove,
 * capability detection via `docker version`, graceful unavailability when
 * the daemon is absent. No silent fallbacks.
 */
import { logger } from '../../../../../logger.js';
import { config } from '../../../../../shared/config/index.js';
import { envEntry } from '../../../../../shared/config/processEnvironment.js';
import {
  execCommandSync,
  execNativeCommandSync,
  spawnCommand,
  spawnNativeCommand,
} from '../../../../../shared/runtime/core/CommandSpawn.js';
import type {
  ContainerHandle,
  ContainerSpec,
  ExecRequest,
  ExecResult,
  EngineCapabilities,
} from '../../../domain/models/index.js';
import type { IContainerEngine } from '../../../domain/ports/IContainerEngine.js';

type DockerSyncResult = {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: Error;
};

type DockerAsyncResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
};

function isMissingImageOutput(output: string): boolean {
  return /(?:no such image|not found|image does not exist)/i.test(String(output || ''));
}

function isMissingContainerOutput(output: string): boolean {
  return /(?:no such container|not found)/i.test(String(output || ''));
}

export class DockerEngine implements IContainerEngine {
  public readonly name = 'docker';
  public readonly capabilities: EngineCapabilities = {
    exec: true,
    attach: false,
    snapshot: false,
    desktop: false,
    rootless: false,
  };

  private readonly tempBasePath: string;
  private readonly imageReadyCache = new Set<string>();
  private static garbageCollected = false;

  constructor() {
    this.tempBasePath =
      process.platform === 'win32'
        ? 'C:\\temp\\zavorth_docker_jails'
        : '/tmp/zavorth_docker_jails';
    if (!DockerEngine.garbageCollected && envEntry('NODE_ENV') !== 'test') {
      DockerEngine.garbageCollected = true;
      setTimeout(() => {
        void this.cleanupOrphanedJails().catch((err: unknown) => {
          logger.debug('[DockerEngine] Initial cleanup warning', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }, 1000);
    }
  }

  public async isAvailable(): Promise<boolean> {
    try {
      const result = this.runSync(
        String(config.dockerCliPath || 'docker'),
        ['version', '--format', '{{.Server.Version}}'],
        10_000,
      );
      return result.status === 0;
    } catch {
      return false;
    }
  }

  public async create(spec: ContainerSpec): Promise<ContainerHandle> {
    const image = spec.image;
    const id = `docker-${this.shortId()}`;
    const args = this.buildRunArgs(spec, id);

    const result = await this.runAsync(
      String(config.dockerCliPath || 'docker'),
      args,
      spec.timeoutMsFromSpec ?? 30_000,
    );

    const containerId = await this.extractContainerId(result, id);

    const handle: ContainerHandle = {
      id,
      engine: 'docker',
      status: 'running',
      ports: this.extractPorts(spec),
      urls: this.extractUrls(spec),
      createdAt: new Date(),
      expiresAt: spec.ttlMs
        ? new Date(Date.now() + spec.ttlMs)
        : undefined,
    };

    logger.info('[DockerEngine] Created container', {
      id,
      image,
      containerId,
    });

    return handle;
  }

  public async exec(
    handle: ContainerHandle,
    request: ExecRequest,
  ): Promise<ExecResult> {
    const startedAt = Date.now();
    const cli = String(config.dockerCliPath || 'docker');
    const args = [
      'exec',
      '-i',
      handle.id,
      ...(request.workingDir ? ['-w', request.workingDir] : []),
      request.command,
      ...(request.args ?? []),
    ];

    const result = await this.runAsync(cli, args, request.timeoutMs ?? 30_000);

    return {
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      durationMs: Date.now() - startedAt,
    };
  }

  public async remove(handle: ContainerHandle): Promise<void> {
    const cli = String(config.dockerCliPath || 'docker');
    const result = this.runSync(cli, ['rm', '-f', handle.id], 15_000);
    if (result.status === 0) {
      return;
    }
    if (
      result.status !== null
      && (isMissingContainerOutput(result.stderr) || isMissingContainerOutput(result.stdout))
    ) {
      return;
    }
    const detail = result.stderr.trim()
      || result.stdout.trim()
      || result.error?.message
      || `exit ${result.status ?? 'unknown'}`;
    logger.warn('[DockerEngine] Container removal failed', {
      id: handle.id,
      status: result.status,
      stderr: detail,
    });
    throw new Error(`Docker could not remove container ${handle.id}: ${detail}`);
  }

  public async removeImage(image: string): Promise<void> {
    const normalizedImage = String(image || '').trim();
    if (!normalizedImage) {
      throw new Error('Docker image removal requires an explicit image reference.');
    }

    const cli = String(config.dockerCliPath || 'docker');
    const inspect = await this.runAsync(cli, ['image', 'inspect', normalizedImage], 15_000);
    if (inspect.exitCode !== 0) {
      if (isMissingImageOutput(inspect.stderr) || isMissingImageOutput(inspect.stdout)) {
        return;
      }
      throw new Error(
        `Docker could not inspect image ${normalizedImage}: ${inspect.stderr.trim() || 'unknown error'}`,
      );
    }

    const removal = await this.runAsync(cli, ['image', 'rm', '-f', normalizedImage], 30_000);
    if (removal.exitCode !== 0) {
      throw new Error(
        `Docker could not remove image ${normalizedImage}: ${removal.stderr.trim() || 'unknown error'}`,
      );
    }
  }

  // -------- private helpers --------

  private shortId(): string {
    return Math.random().toString(36).slice(2, 10);
  }

  private buildRunArgs(spec: ContainerSpec, id: string): readonly string[] {
    const args: string[] = ['run', '-d', '--name', id];

    // Network
    if (spec.network?.type === 'none') {
      args.push('--network', 'none');
    } else if (spec.network?.type === 'host') {
      args.push('--network', 'host');
    }
    for (const p of spec.network?.ports ?? []) {
      args.push('-p', `${p.host}:${p.containerPort}`);
    }

    // Volumes
    for (const v of spec.volumes ?? []) {
      const ro = v.readOnly ? ':ro' : '';
      args.push('-v', `${v.source}:${v.target}${ro}`);
    }

    // Resources
    if (spec.resources?.cpus) {
      args.push('--cpus', String(spec.resources.cpus));
    }
    if (spec.resources?.memory) {
      args.push('--memory', spec.resources.memory);
    }
    if (spec.resources?.pids) {
      args.push('--pids-limit', String(spec.resources.pids));
    }

    // Security
    if (spec.security?.capDropAll) {
      args.push('--cap-drop', 'ALL');
    }
    if (spec.security?.noNewPrivileges) {
      args.push('--security-opt', 'no-new-privileges');
    }
    if (spec.security?.readOnlyRootfs) {
      args.push('--read-only');
      args.push('--tmpfs', '/tmp:rw,noexec,nosuid,size=64m');
    }

    // Env
    for (const [k, v] of Object.entries(spec.env ?? {})) {
      args.push('-e', `${k}=${v}`);
    }

    // Labels
    for (const [k, v] of Object.entries(spec.labels ?? {})) {
      args.push('--label', `${k}=${v}`);
    }

    // User
    if (spec.user) {
      args.push('--user', spec.user);
    }

    // Working dir
    if (spec.workingDir) {
      args.push('-w', spec.workingDir);
    }

    args.push(spec.image);
    if (spec.command) {
      args.push(...spec.command);
    }
    if (spec.args) {
      args.push(...spec.args);
    }

    return args;
  }

  private runSync(
    command: string,
    args: readonly string[],
    timeoutMs: number,
  ): DockerSyncResult {
    const useShell =
      process.platform === 'win32' && /\.(cmd|bat)$/i.test(command);
    try {
      const output = useShell
        ? execCommandSync(command, args, {
            timeout: timeoutMs,
            windowsHide: true,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
          })
        : execNativeCommandSync(command, args, {
            timeout: timeoutMs,
            windowsHide: true,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
          });
      return { status: 0, stdout: String(output || ''), stderr: '' };
    } catch (error: unknown) {
      const execError = error as DockerSyncResult & { status?: number | null };
      return {
        status: typeof execError?.status === 'number' ? execError.status : null,
        stdout: String(execError?.stdout || ''),
        stderr: String(execError?.stderr || ''),
        error: error as Error,
      };
    }
  }

  private async runAsync(
    command: string,
    args: readonly string[],
    timeoutMs: number,
  ): Promise<DockerAsyncResult> {
    return new Promise((resolve) => {
      const useShell =
        process.platform === 'win32' && /\.(cmd|bat)$/i.test(command);
      const child = useShell
        ? spawnCommand(command, [...args], {
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
          })
        : spawnNativeCommand(command, [...args], {
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
          });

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
        } catch {
          // ignore
        }
        resolve({
          stdout,
          stderr: `${stderr}\n[DockerEngine] Timeout after ${timeoutMs}ms.`,
          exitCode: null,
        });
      }, timeoutMs);

      child.on('close', (code) => {
        clearTimeout(timeout);
        resolve({ stdout, stderr, exitCode: code });
      });

      child.on('error', (error: Error) => {
        clearTimeout(timeout);
        resolve({
          stdout,
          stderr: `${stderr}\n[DockerEngine] Failed to start: ${error.message}`,
          exitCode: -1,
        });
      });
    });
  }

  private async extractContainerId(
    result: DockerAsyncResult,
    fallbackId: string,
  ): Promise<string> {
    if (result.exitCode === 0 && result.stdout.trim()) {
      return result.stdout.trim();
    }
    return fallbackId;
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
      const host = p.host ?? '127.0.0.1';
      const hostPort = p.hostPort ?? p.containerPort;
      urls.push(`http://${host}:${hostPort}`);
    }
    return urls;
  }

  private async cleanupOrphanedJails(): Promise<number> {
    let cleaned = 0;
    try {
      let fs: typeof import('fs');
      let path: typeof import('path');
      try {
        fs = await import('fs');
        path = await import('path');
      } catch {
        return 0;
      }
      if (!fs.existsSync(this.tempBasePath)) {
        return 0;
      }
      const entries = fs.readdirSync(this.tempBasePath);
      const now = Date.now();
      const maxAgeMs = 5 * 60 * 1000;
      for (const entry of entries) {
        if (entry.startsWith('ctr_')) {
          const fullPath = path.join(this.tempBasePath, entry);
          try {
            const stats = fs.statSync(fullPath);
            if (now - stats.mtimeMs > maxAgeMs) {
              fs.rmSync(fullPath, { recursive: true, force: true });
              cleaned++;
            }
          } catch {
            // ignore individual cleanup failures
          }
        }
      }
    } catch {
      // ignore
    }
    return cleaned;
  }
}
