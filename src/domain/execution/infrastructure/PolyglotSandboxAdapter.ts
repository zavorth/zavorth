import * as vm from 'node:vm';
import { spawn } from 'node:child_process';
import { logger } from '../../../logger.js';

export interface SandboxExecutionPolicy {
  timeoutMs: number;
  egressPolicy: 'deny-all' | 'allowlist' | 'inherited';
  allowedHosts?: string[];
}

export interface SandboxExecutionContext {
  workspaceId: string;
  env?: Record<string, string>;
  injectedGlobals?: Record<string, unknown>;
}

export interface SandboxExecutionResult {
  success: boolean;
  output?: unknown;
  error?: string;
  durationMs: number;
}

export interface ISandboxRunner {
  readonly languageId: string;
  execute(
    code: string,
    context: SandboxExecutionContext,
    policy: SandboxExecutionPolicy,
  ): Promise<SandboxExecutionResult>;
}

export class RunnerRegistry {
  private readonly runners = new Map<string, ISandboxRunner>();

  public registerRunner(runner: ISandboxRunner): void {
    this.runners.set(runner.languageId.toLowerCase(), runner);
  }

  public getRunner(languageId: string): ISandboxRunner | null {
    return this.runners.get(languageId.toLowerCase()) ?? null;
  }
}

export class NodeVmRunner implements ISandboxRunner {
  public readonly languageId: string;

  constructor(languageId = 'javascript') {
    this.languageId = languageId;
  }

  public async execute(
    code: string,
    context: SandboxExecutionContext,
    policy: SandboxExecutionPolicy,
  ): Promise<SandboxExecutionResult> {
    const startTime = Date.now();
    try {
      const logs: string[] = [];
      const fetchShim = this.createGovernedFetch(policy);

      const sandbox: Record<string, unknown> = {
        console: {
          log: (...args: unknown[]) => {
            logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
          },
          warn: (...args: unknown[]) => {
            logs.push(`[WARN] ${args.map((a) => String(a)).join(' ')}`);
          },
          error: (...args: unknown[]) => {
            logs.push(`[ERROR] ${args.map((a) => String(a)).join(' ')}`);
          },
        },
        fetch: fetchShim,
        JSON,
        Math,
        Date,
        Array,
        Object,
        String,
        Number,
        Boolean,
        RegExp,
        Map,
        Set,
        Promise,
        setTimeout,
        clearTimeout,
        ...(context.injectedGlobals || {}),
      };

      const vmContext = vm.createContext(sandbox, {
        codeGeneration: { strings: false, wasm: false },
      });

      const wrappedCode = `(async () => {\n${code}\n})()`;
      const script = new vm.Script(wrappedCode, {
        filename: `sandbox_${this.languageId}.js`,
      });

      const scriptExecution = script.runInContext(vmContext, {
        timeout: policy.timeoutMs > 0 ? policy.timeoutMs : undefined,
        displayErrors: true,
      });

      let timer: NodeJS.Timeout | null = null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        if (policy.timeoutMs > 0) {
          timer = setTimeout(() => {
            reject(new Error(`Execution timed out after ${policy.timeoutMs}ms.`));
          }, policy.timeoutMs);
          timer.unref();
        }
      });

      const output = await Promise.race([scriptExecution, timeoutPromise]).finally(() => {
        if (timer) {
          clearTimeout(timer);
        }
      });

      const durationMs = Date.now() - startTime;

      return {
        success: true,
        output: output !== undefined ? output : (logs.length > 0 ? logs.join('\n') : undefined),
        durationMs,
      };
    } catch (err: unknown) {
      const durationMs = Date.now() - startTime;
      const message = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: message,
        durationMs,
      };
    }
  }

  private createGovernedFetch(
    policy: SandboxExecutionPolicy,
  ): (url: string | URL, init?: unknown) => Promise<unknown> {
    if (policy.egressPolicy === 'deny-all') {
      return async (_url: string | URL): Promise<unknown> => {
        throw new Error('Network egress is blocked: egress policy is set to deny-all.');
      };
    }

    if (policy.egressPolicy === 'allowlist') {
      const allowedHosts = new Set(
        (policy.allowedHosts ?? []).map((h) => h.toLowerCase().trim()),
      );

      return async (url: string | URL, init?: unknown): Promise<unknown> => {
        let hostname = '';
        try {
          const parsed = typeof url === 'string' ? new URL(url) : url;
          hostname = parsed.hostname.toLowerCase();
        } catch {
          throw new Error(`Network egress blocked: invalid URL '${String(url)}'.`);
        }

        if (!allowedHosts.has(hostname)) {
          throw new Error(`Network egress to host '${hostname}' is blocked: host is not in the allowedHosts list.`);
        }

        if (typeof globalThis.fetch === 'function') {
          return await globalThis.fetch(url, init as RequestInit);
        }
        throw new Error('Global fetch is not available in the current environment.');
      };
    }

    return async (url: string | URL, init?: unknown): Promise<unknown> => {
      if (typeof globalThis.fetch === 'function') {
        return await globalThis.fetch(url, init as RequestInit);
      }
      throw new Error('Global fetch is not available in the current environment.');
    };
  }
}

export class PythonSandboxRunner implements ISandboxRunner {
  public readonly languageId = 'python';
  private readonly pythonBinary: string;

  constructor(pythonBinary = process.env.PYTHON_PATH || 'python') {
    this.pythonBinary = pythonBinary;
  }

  public async execute(
    code: string,
    context: SandboxExecutionContext,
    policy: SandboxExecutionPolicy,
  ): Promise<SandboxExecutionResult> {
    const startTime = Date.now();

    return new Promise<SandboxExecutionResult>((resolve) => {
      let resolved = false;
      let timer: NodeJS.Timeout | null = null;
      let proc: ReturnType<typeof spawn> | null = null;

      const safeResolve = (result: SandboxExecutionResult): void => {
        if (!resolved) {
          resolved = true;
          if (timer) {
            clearTimeout(timer);
          }
          if (proc) {
            proc.stdout?.destroy();
            proc.stderr?.destroy();
          }
          resolve(result);
        }
      };

      if (policy.timeoutMs > 0) {
        timer = setTimeout(() => {
          if (proc) {
            try {
              proc.kill();
            } catch (error) { logger.debug('Process may already have terminated', error); }
          }
          safeResolve({
            success: false,
            error: `Python execution timed out after ${policy.timeoutMs}ms.`,
            durationMs: Date.now() - startTime,
          });
        }, policy.timeoutMs);
        timer.unref();
      }

      let executionCode = code;
      if (policy.egressPolicy === 'deny-all') {
        executionCode = `
import socket
import { logger } from '../../../logger.js';
def _blocked(*args, **kwargs):
    raise PermissionError("Network egress blocked: deny-all policy active.")
socket.socket = _blocked
socket.create_connection = _blocked
socket.getaddrinfo = _blocked
` + code;
      }

      const env: Record<string, string> = {
        PYTHONIOENCODING: 'utf-8',
        PYTHONDONTWRITEBYTECODE: '1',
        ...(context.env ?? {}),
      };

      try {
        proc = spawn(this.pythonBinary, ['-c', executionCode], {
          env,
          windowsHide: true,
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        safeResolve({
          success: false,
          error: `Python runtime is not available in the current environment: ${message}`,
          durationMs: Date.now() - startTime,
        });
        return;
      }

      let stdout = '';
      let stderr = '';

      proc.stdout?.on('data', (chunk: Buffer | string) => {
        stdout += chunk.toString();
      });

      proc.stderr?.on('data', (chunk: Buffer | string) => {
        stderr += chunk.toString();
      });

      proc.on('error', (err: NodeJS.ErrnoException) => {
        const isNotFound = err.code === 'ENOENT';
        const errorDesc = isNotFound
          ? `Python runtime ('${this.pythonBinary}') was not found in PATH.`
          : `Failed to execute python process: ${err.message}`;
        safeResolve({
          success: false,
          error: errorDesc,
          durationMs: Date.now() - startTime,
        });
      });

      proc.on('close', (exitCode) => {
        const durationMs = Date.now() - startTime;
        if (exitCode === 0) {
          safeResolve({
            success: true,
            output: stdout.trim(),
            durationMs,
          });
        } else {
          safeResolve({
            success: false,
            error: stderr.trim() || `Python process exited with code ${exitCode}`,
            durationMs,
          });
        }
      });
    });
  }
}

export class PolyglotSandboxAdapter {
  private readonly registry: RunnerRegistry;

  constructor(registry?: RunnerRegistry) {
    if (registry) {
      this.registry = registry;
    } else {
      this.registry = new RunnerRegistry();
      this.registry.registerRunner(new NodeVmRunner('javascript'));
      this.registry.registerRunner(new NodeVmRunner('typescript'));
      this.registry.registerRunner(new NodeVmRunner('node'));
      this.registry.registerRunner(new PythonSandboxRunner());
    }
  }

  public getRegistry(): RunnerRegistry {
    return this.registry;
  }

  public async execute(
    languageId: string,
    code: string,
    context: SandboxExecutionContext,
    policy: SandboxExecutionPolicy,
  ): Promise<SandboxExecutionResult> {
    const runner = this.registry.getRunner(languageId);
    if (!runner) {
      return {
        success: false,
        error: `Unsupported language: '${languageId}'. No sandbox runner registered.`,
        durationMs: 0,
      };
    }
    return await runner.execute(code, context, policy);
  }
}
