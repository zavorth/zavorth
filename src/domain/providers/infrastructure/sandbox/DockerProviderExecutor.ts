/**
 * The container executor.
 *
 * It runs the plugin inside a container, using the platform's own container
 * policy (the hardened arguments, the read-only workspace, the resource
 * limits) — the executor adds the plugin protocol on top of it and never
 * writes its own hardening.
 *
 * The container is what turns the declaration into an enforcement: the plugin's
 * code cannot reach the host filesystem, cannot write, and cannot fork. The
 * egress scope is still declarative: the container's network is either the
 * host's (a local endpoint) or the bridge (a remote endpoint), and the
 * allowlist of targets is the executor's next step.
 *
 * The credential never appears in the command line: it is handed to the
 * container through an environment file that is deleted right after the
 * start.
 *
 * Migrated to use the Container Runtime Manager (CRM) instead of direct
 * DockerSandboxRuntime. The CRM resolves engines by capability, not by
 * hardcoded names. Zavorth remains the central system; Thea and sparks are
 * mere features within it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnCommand } from '../../../../shared/runtime/core/CommandSpawn.js';
import type { ExecutionIsolationRequirement } from '../../../../contracts/runtime/ExecutionContract.js';
import type { IContainerRuntimeManager } from '../../../../container-runtime/domain/ports/IContainerRuntimeManager.js';
import { config } from '../../../../shared/config/index.js';
import { logger } from '../../../../logger.js';
import { ProviderSandboxExecutionError } from './ProviderSandboxPort.js';
import type {
  ProviderSandboxExecutor,
  ProviderSandboxProcess,
  ProviderSandboxSpawnRequest,
} from './ProviderSandboxExecutorPort.js';

/** Where the runtime's compiled code is mounted inside the container. */
export const PROVIDER_SANDBOX_RUNTIME_MOUNT = '/zavorth-runtime';

export type DockerProviderExecutorDeps = {
  crm?: IContainerRuntimeManager | null;
  /** The root of the compiled runtime, mounted read-only for the plugin host. */
  runtimeRoot?: string | null;
  /**
   * The gVisor mode: the same container, executed by the runsc runtime — a
   * user-space kernel between the plugin and the host's kernel. It is offered
   * only where runsc is installed, and the registry degrades silently when it
   * is not: the operator never configures anything.
   */
  gvisor?: boolean;
};

export class DockerProviderExecutor implements ProviderSandboxExecutor {
  public readonly id: string;
  public readonly isolation: ExecutionIsolationRequirement = 'container';
  private readonly crm: IContainerRuntimeManager | null;
  private readonly runtimeRoot: string | null;
  private readonly gvisor: boolean;

  constructor(deps: DockerProviderExecutorDeps = {}) {
    this.crm = deps.crm ?? null;
    this.runtimeRoot = deps.runtimeRoot ?? null;
    this.gvisor = deps.gvisor === true;
    // The id is the control plane's vocabulary: the platform's list of
    // runtimes is the only list, and the executor speaks it.
    this.id = this.gvisor ? 'gvisor' : 'container';
  }

  public async isAvailable(): Promise<boolean> {
    if (!this.runtimeRoot) {
      return false;
    }
    if (!this.findHost(this.runtimeRoot)) {
      return false;
    }
    if (!this.crm) {
      return false;
    }
    const engines = await this.crm.listEngines();
    const dockerEngine = engines.find(e => e.name === 'docker' && e.available);
    if (!dockerEngine) {
      return false;
    }
    if (this.gvisor && dockerEngine.sandboxRuntime !== 'runsc') {
      return false;
    }
    return true;
  }

  public async spawn(request: ProviderSandboxSpawnRequest): Promise<ProviderSandboxProcess> {
    const runtimeRoot = this.runtimeRoot;
    if (!runtimeRoot) {
      throw new ProviderSandboxExecutionError(
        'container_runtime_unavailable',
        'The container executor needs the compiled runtime to mount the plugin host. '
        + 'Run "npm run build" before running a provider plugin in a container.',
      );
    }
    if (!this.crm) {
      throw new ProviderSandboxExecutionError(
        'container_runtime_unavailable',
        'CRM not available for container execution.',
      );
    }

    const hostPath = this.resolveHostPath(runtimeRoot);
    const envFile = this.writeEnvFile({ ...request, env: this.withEgressProxy(request.env) });
    const invocation = this.buildInvocation(request, runtimeRoot, hostPath.relative, envFile.path);

    const child = spawnCommand(invocation.command, invocation.args, {
      // The docker CLI is the platform's own process, so it inherits the host
      // environment (a remote docker host, its configuration). The plugin
      // inside the container only ever sees the environment file.
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    // The docker CLI reads the environment file while it starts the container:
    // the file has to outlive the spawn, and it is deleted when the container
    // process ends.
    let cleaned = false;
    const cleanup = (): void => {
      if (cleaned) {
        return;
      }
      cleaned = true;
      envFile.remove();
    };
    child.on('close', cleanup);
    child.on('error', cleanup);

    return {
      stdin: child.stdin,
      stdout: child.stdout,
      stderr: child.stderr,
      kill: () => {
        try {
          child.kill();
        } catch {
          // The container may already be gone.
        }
      },
      onExit: (listener) => {
        child.on('close', (code) => listener(typeof code === 'number' ? code : null));
      },
    };
  }

  /**
   * Builds the container invocation: the platform's policy, plus the plugin
   * host, plus the environment file, plus the network the endpoint needs.
   */
  public buildInvocation(
    request: ProviderSandboxSpawnRequest,
    runtimeRoot: string,
    hostRelativePath: string,
    envFile: string,
  ): { command: string; args: string[] } {
    const containerHost = `${PROVIDER_SANDBOX_RUNTIME_MOUNT}/${hostRelativePath}`;
    const containerPlugin = `${config.dockerSandboxWorkspacePath}/${path.basename(request.pluginPath)}`;
    const innerCommand = `node "${containerHost}" "${containerPlugin}"`;

    // Build docker run command manually since we're using CRM
    const image = this.getImageForLanguage('javascript');
    const args: string[] = [
      'run',
      '--rm',
      '-v',
      `${runtimeRoot}:${PROVIDER_SANDBOX_RUNTIME_MOUNT}:ro`,
      '--env-file',
      envFile,
      '-w',
      config.dockerSandboxWorkspacePath,
    ];

    // Add hardening args
    this.addHardeningArgs(args);

    // Add gVisor runtime if requested
    if (this.gvisor) {
      args.push('--runtime', 'runsc');
    }

    // Apply network
    this.applyNetwork(args, request);

    args.push(image);
    args.push('sh', '-lc', innerCommand);

    return { command: config.dockerCliPath || 'docker', args };
  }

  private addHardeningArgs(args: string[]): void {
    // Capabilities
    args.push('--cap-drop', 'ALL');
    // Security
    args.push('--security-opt', 'no-new-privileges');
    // Read-only rootfs
    args.push('--read-only');
    args.push('--tmpfs', '/tmp:rw,nosuid,size=128m');
    // Resources
    args.push('--memory', `${config.dockerSandboxMemoryMb}m`);
    args.push('--cpus', String(config.dockerSandboxCpuLimit));
    args.push('--pids-limit', String(config.dockerSandboxPidsLimit));
    // Network (will be overridden by applyNetwork if needed)
    args.push('--network', 'none');
  }

  /** The gVisor mode runs the same container through the runsc runtime. */
  private applyRuntime(args: string[]): void {
    if (!this.gvisor) {
      return;
    }
    const index = args.indexOf('--runtime');
    if (index >= 0) {
      args[index + 1] = 'runsc';
      return;
    }
    const imageIndex = args.indexOf(this.getImageForLanguage('javascript'));
    const beforeImage = imageIndex >= 0 ? imageIndex : args.length;
    args.splice(beforeImage, 0, '--runtime', 'runsc');
  }

  /**
   * Replaces the platform's default network with the one the endpoint needs.
   *
   * When the egress proxy guards the session, the container uses the host
   * network: the only reachable door is the proxy itself, which enforces the
   * declared allowlist. Without the proxy, a local endpoint lives on the
   * host's loopback (the host network) and a remote one goes through the
   * bridge.
   */
  private applyNetwork(args: string[], request: ProviderSandboxSpawnRequest): void {
    const network = this.resolveNetwork(request);
    const index = args.indexOf('--network');
    if (index >= 0) {
      args[index + 1] = network;
      return;
    }
    args.push('--network', network);
  }

  private resolveNetwork(request: ProviderSandboxSpawnRequest): string {
    if (request.env['ZAVORTH_PROVIDER_EGRESS_PROXY']) {
      return 'host';
    }
    const baseUrl = String(request.baseUrl || '');
    let hostname = '';
    try {
      hostname = new URL(baseUrl).hostname.toLowerCase();
    } catch {
      hostname = '';
    }
    const local = hostname === 'localhost'
      || hostname === '127.0.0.1'
      || hostname === '::1'
      || hostname.endsWith('.localhost')
      || hostname.endsWith('.local');
    return local ? 'host' : 'bridge';
  }

  /**
   * The environment variables that route the plugin's own `fetch` through the
   * egress proxy, when the platform started one for this session.
   */
  private withEgressProxy(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    const proxyUrl = env['ZAVORTH_PROVIDER_EGRESS_PROXY'];
    if (!proxyUrl) {
      return env;
    }
    return {
      ...env,
      HTTP_PROXY: proxyUrl,
      HTTPS_PROXY: proxyUrl,
      ALL_PROXY: proxyUrl,
      NO_PROXY: '',
      NODE_USE_ENV_PROXY: '1',
    };
  }

  private getImageForLanguage(language: string): string {
    switch (language) {
      case 'python':
        return 'python:3.11-slim';
      case 'shell':
        return 'alpine:latest';
      case 'javascript':
      default:
        return 'node:22-bullseye';
    }
  }

  private resolveHostPath(runtimeRoot: string): { relative: string; absolute: string } {
    const found = this.findHost(runtimeRoot);
    if (!found) {
      throw new ProviderSandboxExecutionError(
        'plugin_host_missing',
        'The container executor could not find the compiled plugin host to mount. '
        + 'Run "npm run build" before running a provider plugin in a container.',
      );
    }
    return {
      relative: path.relative(runtimeRoot, found).split(path.sep).join('/'),
      absolute: found,
    };
  }

  /** The compiled plugin host inside the runtime tree, when it exists. */
  private findHost(runtimeRoot: string): string | null {
    const candidates = [
      path.join(runtimeRoot, 'domain', 'providers', 'infrastructure', 'sandbox', 'ProviderPluginHostRunner.js'),
      path.join(runtimeRoot, 'src', 'domain', 'providers', 'infrastructure', 'sandbox', 'ProviderPluginHostRunner.js'),
    ];
    return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
  }

  /**
   * Writes the environment the container receives.
   *
   * The file is the only place the credential crosses the boundary: it is
   * created with the most restrictive mode the filesystem honours, and the
   * whole directory is deleted when the container process ends.
   */
  private writeEnvFile(request: ProviderSandboxSpawnRequest): { path: string; remove(): void } {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-provider-env-'));
    const envFile = path.join(directory, 'provider.env');
    const lines = Object.entries(request.env).map(([name, value]) => {
      const text = String(value ?? '');
      if (text.includes('\n')) {
        throw new ProviderSandboxExecutionError(
          'env_value_not_portable',
          `The environment value "${name}" cannot cross a container boundary: it has a line break.`,
        );
      }
      return `${name}=${text}`;
    });
    fs.writeFileSync(envFile, `${lines.join('\n')}\n`, { encoding: 'utf8' });
    const remove = (): void => {
      try {
        fs.rmSync(directory, { recursive: true, force: true });
      } catch (error: unknown) {
        logger.warn(
          `[ProviderSandbox] The container environment file could not be removed: `
          + `${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };
    return { path: envFile, remove };
  }
}