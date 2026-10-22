/**
 * The supervised process executor.
 *
 * It runs the plugin as a child process of the runtime. The isolation it
 * provides is `none`: the process shares the host's user, filesystem and
 * network. It is the fallback every other executor degrades to, and the one
 * that always works.
 *
 * The protocol host lives in the platform, so the artifact stays the very
 * module the in-process mode loads.
 */

import fs from 'node:fs';
import path from 'node:path';
import { killChildProcess, spawnCommand } from '../../../../shared/runtime/core/CommandSpawn.js';
import type { ExecutionIsolationRequirement } from '../../../../contracts/runtime/ExecutionContract.js';
import type {
  ProviderSandboxExecutor,
  ProviderSandboxProcess,
  ProviderSandboxSpawnRequest,
} from './ProviderSandboxExecutorPort.js';

/**
 * Resolves the plugin host entry point.
 *
 * The compiled host ships with the application; a source checkout runs the
 * TypeScript host through tsx. When neither is available the executor fails
 * loudly: running the plugin in this process would give it the runtime's
 * authority, which is exactly what the executor exists to prevent.
 */
export function resolvePluginHost(): { hostPath: string; execArgs: string[] } {
  const compiledHost = path.join(__dirname, 'ProviderPluginHostRunner.js');
  if (fs.existsSync(compiledHost)) {
    return { hostPath: compiledHost, execArgs: [] };
  }
  const sourceHost = path.join(__dirname, 'ProviderPluginHostRunner.ts');
  if (fs.existsSync(sourceHost)) {
    // tsx in its CommonJS mode: the workspace compiles to CommonJS, and the
    // ESM loader cannot read the named exports of a CommonJS module.
    return { hostPath: sourceHost, execArgs: ['--import', 'tsx'] };
  }
  throw new Error(
    'The provider plugin host is missing. Build the application or install tsx to run a plugin in an isolated process.',
  );
}

export class SupervisedProcessProviderExecutor implements ProviderSandboxExecutor {
  public readonly id = 'supervised-process';
  public readonly isolation: ExecutionIsolationRequirement = 'none';

  public async isAvailable(): Promise<boolean> {
    return true;
  }

  public async spawn(request: ProviderSandboxSpawnRequest): Promise<ProviderSandboxProcess> {
    const host = resolvePluginHost();
    const child = spawnCommand(
      process.execPath,
      [...host.execArgs, host.hostPath, request.pluginPath],
      {
        // The egress proxy is the only door the plugin is given: the
        // environment points its own `fetch` at it, so the plugin reaches
        // only what it declared.
        env: this.withEgressProxy(request),
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    return {
      stdin: child.stdin,
      stdout: child.stdout,
      stderr: child.stderr,
      kill: () => killChildProcess(child),
      onExit: (listener) => {
        child.on('close', (code) => listener(typeof code === 'number' ? code : null));
      },
    };
  }

  /**
   * The environment variables that route the plugin's own `fetch` through the
   * egress proxy, when the platform started one for this session.
   */
  private withEgressProxy(request: ProviderSandboxSpawnRequest): NodeJS.ProcessEnv {
    const proxyUrl = request.env['ZAVORTH_PROVIDER_EGRESS_PROXY'];
    if (!proxyUrl) {
      return request.env;
    }
    return {
      ...request.env,
      HTTP_PROXY: proxyUrl,
      HTTPS_PROXY: proxyUrl,
      ALL_PROXY: proxyUrl,
      NO_PROXY: '',
      NODE_USE_ENV_PROXY: '1',
    };
  }
}
