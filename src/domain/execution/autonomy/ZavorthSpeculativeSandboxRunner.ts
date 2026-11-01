/**
 * ZavorthSpeculativeSandboxRunner — executa validação de sandbox especulativa
 * via CRM em vez de chamar Docker CLI diretamente.
 *
 * Migrado para usar o Container Runtime Manager (CRM) em vez de instanciar
 * DockerSandboxRuntime diretamente. O CRM resolve engines por capability,
 * mantendo o Zavorth como sistema central.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { redactSecretValue } from '../../../domain/security/SecretRedactionService.js';
import { config } from '../../../shared/config/index.js';
import { linkAbortToKill, spawnCommand } from '../../../shared/runtime/core/CommandSpawn.js';
import type { IContainerRuntimeManager } from '../../../domain/container-runtime/domain/ports/IContainerRuntimeManager.js';
import type {
  ZavorthSpeculativeValidationResult,
  ZavorthSpeculativeCommandRunnerInput,
  ZavorthSpeculativeDockerValidationRunnerInput,
  ZavorthSpeculativeSandboxBackendReceipt,
  ZavorthSpeculativeSandboxIsolation,
  ParsedSpeculativeValidationCommand,
  ZavorthSpeculativeCommandRunner,
  ZavorthSpeculativeDockerValidationRunner,
} from './ZavorthSpeculativeAutonomyService.js';
import { normalizeSandboxIsolation } from './ZavorthSpeculativeAutonomyService.js';
import { asErrorLike } from '../../../utils/errorLike.js';

const MAX_VALIDATION_COMMANDS = 3;
const MAX_STDIO_CHARS = 12000;

function normalizeText(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function looksLikeSecret(value: string): boolean {
  return /\b(?:\.env|id_rsa|credentials\.json|secrets.*\.json|token|secret|password|api[_-]?key|sk-[a-z0-9_-]{12,})\b/i.test(value);
}

function clampText(value: unknown, maxChars = MAX_STDIO_CHARS): string {
  const text = String(value ?? '');
  return text.length <= maxChars ? text : text.slice(0, maxChars - 20) + '\n[truncated]';
}

function redactSecretValueHelper(value: unknown, maxChars = MAX_STDIO_CHARS): string {
  return clampText(redactSecretValue(value), maxChars);
}

function redactValidationResult(result: ZavorthSpeculativeValidationResult): ZavorthSpeculativeValidationResult {
  return {
    ...result,
    command: redactSensitiveText(result.command, 1200),
    stdout: redactSensitiveText(result.stdout),
    stderr: redactSensitiveText(result.stderr),
  };
}

function redactSensitiveText(value: unknown, maxChars = MAX_STDIO_CHARS): string {
  return clampText(redactSecretValue(value), maxChars);
}

function skippedValidation(reason: string): ZavorthSpeculativeValidationResult {
  return {
    command: 'skipped',
    status: 'skipped',
    exitCode: null,
    stdout: '',
    stderr: reason,
    durationMs: 0,
  };
}

function abortedValidation(command: string, startedAt: number): ZavorthSpeculativeValidationResult {
  return {
    command: redactSensitiveText(command, 1200),
    status: 'failed',
    exitCode: null,
    stdout: '',
    stderr: 'Validation aborted by operator steering.',
    durationMs: Date.now() - startedAt,
    aborted: true,
  };
}

export async function runValidationCommands(input: {
    originalWorkspace: string;
    sandboxWorkspace: string;
    commands: string[];
    sandboxBackend: ZavorthSpeculativeSandboxBackendReceipt;
    timeoutMs: number;
    commandRunner: ZavorthSpeculativeCommandRunner;
    dockerRunner: ZavorthSpeculativeDockerValidationRunner;
    signal?: AbortSignal | null;
    shouldCancel?: () => boolean;
  }): Promise<ZavorthSpeculativeValidationResult[]> {
    if (input.commands.length === 0) {
      return [skippedValidation('No validation command was detected for this workspace.')];
    }
    const results: ZavorthSpeculativeValidationResult[] = [];
    for (const command of input.commands.slice(0, MAX_VALIDATION_COMMANDS)) {
      if (input.signal?.aborted || input.shouldCancel?.() === true) {
        results.push(abortedValidation(command, Date.now()));
        break;
      }
      const parsed = parseSpeculativeValidationCommand(command);
      if (!parsed) {
        results.push({
          command: redactSensitiveText(command, 1200),
          status: 'blocked',
          exitCode: 126,
          stdout: '',
          stderr: 'Validation command blocked because it contains advanced shell syntax or a command outside the allowlist.',
          durationMs: 0,
        });
        continue;
      }
      if (input.sandboxBackend.validationExecution === 'blocked') {
        results.push({
          command: redactSensitiveText(command, 1200),
          status: 'blocked',
          exitCode: 126,
          stdout: '',
          stderr: input.sandboxBackend.detail,
          durationMs: 0,
        });
        continue;
      }

      const result = input.sandboxBackend.validationExecution === 'container' && input.dockerRunner
        ? await input.dockerRunner({
            command,
            originalCommand: command,
            args: buildSpeculativeDockerValidationArgs({
              image: input.sandboxBackend.docker?.image || config.dockerSandboxJavascriptImage,
              parsed,
              sandboxWorkspace: input.sandboxWorkspace,
            }),
            timeoutMs: input.timeoutMs,
            signal: input.signal,
          })
        : input.sandboxBackend.validationExecution === 'container'
        ? await runContainerValidationCommand({
            command,
            parsed,
            sandboxWorkspace: input.sandboxWorkspace,
            sandboxBackend: input.sandboxBackend,
            timeoutMs: input.timeoutMs,
            crm: input.sandboxBackend.crm,
            signal: input.signal,
          })
        : await input.commandRunner({
            command,
            cwd: input.sandboxWorkspace,
            timeoutMs: input.timeoutMs,
            env: buildValidationEnv(input.originalWorkspace),
            signal: input.signal,
          });
      results.push(redactValidationResult(result));
    }
    return results;
}

export function buildValidationEnv(originalWorkspace: string): NodeJS.ProcessEnv {
    const nodeBin = path.join(originalWorkspace, 'node_modules', '.bin');
    const nodePath = path.join(originalWorkspace, 'node_modules');
    return {
      ...process.env,
      CI: 'true',
      NODE_PATH: [nodePath, process.env.NODE_PATH].filter(Boolean).join(path.delimiter),
      PATH: [nodeBin, process.env.PATH].filter(Boolean).join(path.delimiter),
    };
}

function getEngineStatusFromCRM(crm: IContainerRuntimeManager | null, engineName: string): { canRun: boolean; daemonReachable: boolean; imagePresent: boolean; sandboxRuntime: string; detail: string; image: string } | null {
    if (!crm) return null;
    try {
      const engines = crm.listEnginesSync ? crm.listEnginesSync() : [];
      const engine = engines.find((e) => e.name === engineName);
      if (!engine) return null;
      // An engine is "available" if it has exec capability and is registered
      const available = engine.capabilities.exec === true;
      return {
        canRun: available,
        daemonReachable: available,
        imagePresent: available,
        sandboxRuntime: 'runc',
        detail: available ? `${engineName} engine available via CRM.` : `${engineName} engine not available via CRM.`,
        image: engineName === 'docker' ? 'node:22-bullseye' : 'firecracker-kernel',
      };
    } catch {
      return null;
    }
  }

  function dockerStatusUsable(status: { canRun: boolean; daemonReachable: boolean; imagePresent: boolean; sandboxRuntime: string; detail: string; image: string } | null): status is { canRun: true; daemonReachable: true; imagePresent: boolean; sandboxRuntime: string; detail: string; image: string } {
    return Boolean(status?.canRun && status?.daemonReachable);
  }

export function resolveSandboxBackend(input: {
    requested: ZavorthSpeculativeSandboxIsolation;
    validationMode: 'auto' | 'provided' | 'skip';
    crm: IContainerRuntimeManager | null;
  }): ZavorthSpeculativeSandboxBackendReceipt {
    const requested = normalizeSandboxIsolation(input.requested);
    if (input.validationMode === 'skip') {
      return {
        ...buildLocalSandboxReceipt(requested, 'Validation was explicitly skipped; no backend executed commands.'),
        validationExecution: 'skipped',
      };
    }

    if (requested === 'local-copy') {
      return buildLocalSandboxReceipt(requested, 'The speculative sandbox uses a governed temporary local copy.');
    }

    if (requested === 'microvm') {
      return {
        kind: 'microvm',
        requested,
        validationExecution: 'blocked',
        runtime: 'FirecrackerWorkspaceBackend',
        hardened: true,
        detail: 'A microVM was requested, but the Firecracker speculative workspace backend is not available on this host yet. Use container or local-copy.',
        fallbackFrom: null,
        crm: null,
        docker: null,
      };
    }

    const dockerEngineStatus = getEngineStatusFromCRM(input.crm, 'docker');
    if (dockerStatusUsable(dockerEngineStatus)) {
      const des = dockerEngineStatus; // narrowed
      return {
        kind: 'container',
        requested,
        validationExecution: 'container',
        runtime: 'DockerSpeculativeSandboxBackend',
        hardened: true,
        detail: `Speculative validation will run in a hardened Docker container (${des.sandboxRuntime || 'runc'}), without network access, with a temporary workspace mounted rw.`,
        fallbackFrom: null,
        crm: input.crm,
        docker: {
          image: des.image,
          sandboxRuntime: des.sandboxRuntime || 'runc',
          daemonReachable: des.daemonReachable,
          canRun: des.canRun,
          network: 'none',
          readOnlyRootfs: config.dockerSandboxReadOnly,
        },
      };
    }

    if (requested === 'container' || config.dockerSandboxRequired) {
      return {
        kind: 'container',
        requested,
        validationExecution: 'blocked',
        runtime: 'DockerSpeculativeSandboxBackend',
        hardened: true,
        detail: dockerEngineStatus?.detail || 'Docker is unavailable for required speculative validation.',
        fallbackFrom: null,
        crm: input.crm,
        docker: dockerEngineStatus
          ? {
            image: dockerEngineStatus.image,
            sandboxRuntime: dockerEngineStatus.sandboxRuntime || 'runc',
            daemonReachable: dockerEngineStatus.daemonReachable,
            canRun: dockerEngineStatus.canRun,
            network: 'none',
            readOnlyRootfs: config.dockerSandboxReadOnly,
          }
          : null,
      };
    }

    return {
      ...buildLocalSandboxReceipt(requested, `Docker is unavailable for auto mode; falling back to a governed local copy. ${dockerEngineStatus?.detail || ''}`.trim()),
      fallbackFrom: 'container',
      crm: input.crm,
      docker: null,
    };
  }

export function buildLocalSandboxReceipt(
    requested: ZavorthSpeculativeSandboxIsolation,
    detail: string,
  ): ZavorthSpeculativeSandboxBackendReceipt {
    return {
      kind: 'local-copy',
      requested,
      validationExecution: 'host',
      runtime: 'LocalCopySpeculativeSandboxBackend',
      hardened: false,
      detail,
      fallbackFrom: null,
      crm: null,
      docker: null,
    };
  }

export async function runContainerValidationCommand(input: {
    command: string;
    parsed: ParsedSpeculativeValidationCommand;
    sandboxWorkspace: string;
    sandboxBackend: ZavorthSpeculativeSandboxBackendReceipt;
    timeoutMs: number;
    crm: IContainerRuntimeManager | null;
    signal?: AbortSignal | null;
  }): Promise<ZavorthSpeculativeValidationResult> {
    if (!input.crm) {
      return {
        command: redactSensitiveText(input.command, 1200),
        status: 'failed',
        exitCode: null,
        stdout: '',
        stderr: 'CRM not available for container execution.',
        durationMs: 0,
      };
    }

    const startedAt = Date.now();

    try {
      const handle = await input.crm.create({
        image: input.sandboxBackend.docker?.image || config.dockerSandboxJavascriptImage,
        command: ['sh', '-lc', input.command],
        args: input.parsed.args,
        env: {
          CI: 'true',
          NODE_ENV: 'production',
        },
        workingDir: input.sandboxWorkspace,
        network: { type: 'none' },
        resources: {
          cpus: 1,
          memory: '256m',
          pids: 64,
        },
        security: {
          capDropAll: true,
          noNewPrivileges: true,
          readOnlyRootfs: true,
        },
        ttlMs: input.timeoutMs,
      });

      const result = await input.crm.exec(handle, {
        command: input.parsed.executable,
        args: input.parsed.args,
        timeoutMs: input.timeoutMs,
      });

      await input.crm.remove(handle).catch(() => undefined);

      return {
        command: redactSensitiveText(input.command, 1200),
        status: result.exitCode === 0 ? 'passed' : 'failed',
        exitCode: result.exitCode,
        stdout: redactSensitiveText(result.stdout),
        stderr: redactSensitiveText(result.stderr),
        durationMs: result.durationMs,
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      return {
        command: redactSensitiveText(input.command, 1200),
        status: 'failed',
        exitCode: null,
        stdout: '',
        stderr: redactSensitiveText(err.message),
        durationMs: Date.now() - startedAt,
      };
    }
  }

export function canUseDockerForSpeculativeValidation(status: { canRun?: boolean; daemonReachable?: boolean; autoPullEnabled?: boolean } | null): boolean {
    return Boolean(status?.canRun && status?.daemonReachable && (status?.canRun || status?.autoPullEnabled));
  }

export function safeDockerStatus(crm: IContainerRuntimeManager | null): { canRun: boolean; daemonReachable: boolean; imagePresent: boolean; detail: string } | null {
    if (!crm) {
      return null;
    }
    try {
      const engines = crm.listEnginesSync ? crm.listEnginesSync() : [];
      const dockerEngine = engines.find((e) => e.name === 'docker');
      if (!dockerEngine) {
        return {
          canRun: false,
          daemonReachable: false,
          imagePresent: false,
          detail: 'Docker engine not registered in CRM.',
        };
      }
      const available = dockerEngine.capabilities.exec === true;
      return {
        canRun: available,
        daemonReachable: available,
        imagePresent: available,
        detail: available ? 'Docker engine available via CRM.' : 'Docker engine not available via CRM.',
      };
    } catch (error: unknown) {
      return null;
    }
  }

export function defaultCommandRunner(
  input: ZavorthSpeculativeCommandRunnerInput,
): Promise<ZavorthSpeculativeValidationResult> {
  const startedAt = Date.now();
  const parsed = parseSpeculativeValidationCommand(input.command);
  if (!parsed) {
    return Promise.resolve({
      command: redactSensitiveText(input.command, 1200),
      status: 'blocked',
      exitCode: 126,
      stdout: '',
      stderr: 'Validation command blocked before spawn.',
      durationMs: 0,
    });
  }
  if (input.signal?.aborted) {
    return Promise.resolve(abortedValidation(input.command, startedAt));
  }
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    const child = spawn(resolveExecutableForPlatform(parsed.executable), parsed.args, {
      cwd: input.cwd,
      env: input.env || process.env,
      shell: false,
      windowsHide: true,
    });
    const unlinkAbort = linkAbortToKill(child, input.signal);
    const finish = (result: ZavorthSpeculativeValidationResult): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      unlinkAbort();
      resolve(result);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, input.timeoutMs);
    child?.stdout?.on('data', (chunk) => {
      stdout = clampText(`${stdout}${String(chunk)}`);
    });
    child?.stderr?.on('data', (chunk) => {
      stderr = clampText(`${stderr}${String(chunk)}`);
    });
    child?.on('error', (error) => {
      if (input.signal?.aborted) {
        finish(abortedValidation(input.command, startedAt));
        return;
      }
      finish({
        command: redactSensitiveText(input.command, 1200),
        status: 'failed',
        exitCode: 1,
        stdout: redactSensitiveText(stdout),
        stderr: redactSensitiveText(error.message || stderr),
        durationMs: Date.now() - startedAt,
        timedOut,
      });
    });
    child?.on('close', (code) => {
      if (input.signal?.aborted) {
        finish(abortedValidation(input.command, startedAt));
        return;
      }
      finish({
        command: redactSensitiveText(input.command, 1200),
        status: code === 0 && !timedOut ? 'passed' : 'failed',
        exitCode: typeof code === 'number' ? code : timedOut ? 124 : null,
        stdout: redactSensitiveText(stdout),
        stderr: timedOut ? redactSensitiveText(`${stderr}\nValidation timed out.`) : redactSensitiveText(stderr),
        durationMs: Date.now() - startedAt,
        timedOut,
      });
    });
  });
}

export function defaultDockerValidationRunner(
  input: ZavorthSpeculativeDockerValidationRunnerInput,
): Promise<ZavorthSpeculativeValidationResult> {
  const startedAt = Date.now();
  if (input.signal?.aborted) {
    return Promise.resolve(abortedValidation(input.originalCommand, startedAt));
  }
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    let child: ReturnType<typeof spawnCommand> | null = null;
    let unlinkAbort: () => void = () => undefined;

    const finish = (result: ZavorthSpeculativeValidationResult): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      unlinkAbort();
      resolve(redactValidationResult(result));
    };

    const timer = setTimeout(() => {
      timedOut = true;
      child?.kill('SIGTERM');
    }, input.timeoutMs);

    try {
      child = spawnCommand(input.command, input.args, {
        env: process.env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      unlinkAbort = linkAbortToKill(child, input.signal);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      finish({
        command: input.originalCommand,
        status: 'failed',
        exitCode: 1,
        stdout: '',
        stderr: error instanceof Error ? err.message : String(error),
        durationMs: Date.now() - startedAt,
        timedOut,
      });
      return;
    }

    child.stdout?.on('data', (chunk) => {
      stdout = clampText(`${stdout}${String(chunk)}`);
    });
    child.stderr?.on('data', (chunk) => {
      stderr = clampText(`${stderr}${String(chunk)}`);
    });
    child.on('error', (error) => {
      if (input.signal?.aborted) {
        finish(abortedValidation(input.originalCommand, startedAt));
        return;
      }
      finish({
        command: input.originalCommand,
        status: 'failed',
        exitCode: 1,
        stdout,
        stderr: error.message || stderr,
        durationMs: Date.now() - startedAt,
        timedOut,
      });
    });
    child.on('close', (code) => {
      if (input.signal?.aborted) {
        finish(abortedValidation(input.originalCommand, startedAt));
        return;
      }
      finish({
        command: input.originalCommand,
        status: code === 0 && !timedOut ? 'passed' : 'failed',
        exitCode: typeof code === 'number' ? code : timedOut ? 124 : null,
        stdout,
        stderr: timedOut ? `${stderr}\nDocker validation timed out.` : stderr,
        durationMs: Date.now() - startedAt,
        timedOut,
      });
    });
  });
}

export function isAllowedValidationCommand(command: string): boolean {
  return parseSpeculativeValidationCommand(command) !== null;
}

export function parseSpeculativeValidationCommand(command: string): ParsedSpeculativeValidationCommand | null {
  const normalized = normalizeText(command);
  if (!normalized || /[\r\n]/.test(normalized)) {
    return null;
  }
  if (/[;&|`<>]/.test(normalized)) {
    return null;
  }
  if (/\b(?:rm|del|erase|format|shutdown|curl|wget|powershell|cmd|bash|sh)\b/i.test(normalized)) {
    return null;
  }
  const tokens = splitValidationCommand(normalized);
  if (!tokens || tokens.length === 0) {
    return null;
  }
  const executable = tokens[0].toLowerCase();
  if (!new Set(['npm', 'npx', 'yarn', 'pnpm', 'node', 'tsc', 'jest', 'vitest']).has(executable)) {
    return null;
  }
  if (tokens.slice(1).some((token) => /^--?(?:token|secret|password|passwd|api[_-]?key|credential)(?:=|$)/i.test(token))) {
    return null;
  }
  if (tokens.some((token) => looksLikeSecret(token))) {
    return null;
  }
  return {
    executable,
    args: tokens.slice(1),
  };
}

export function splitValidationCommand(command: string): string[] | null {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (const char of command) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (quote === '"' && char === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += char;
  }

  if (quote || escaped) {
    return null;
  }
  if (current) {
    tokens.push(current);
  }
  return tokens;
}

export function resolveExecutableForPlatform(executable: string): string {
  if (process.platform !== 'win32') {
    return executable;
  }
  if (['npm', 'npx', 'yarn', 'pnpm', 'tsc', 'jest', 'vitest'].includes(executable.toLowerCase())) {
    return `${executable}.cmd`;
  }
  return executable;
}

export function buildSpeculativeDockerValidationArgs(input: {
  image: string;
  parsed: ParsedSpeculativeValidationCommand;
  sandboxWorkspace: string;
}): string[] {
  const containerWorkspace = config.dockerSandboxWorkspacePath || '/workspace';
  return [
    'run',
    '--rm',
    ...buildSpeculativeDockerHardeningArgs(),
    '-v',
    `${normalizeDockerHostMountPath(input.sandboxWorkspace)}:${containerWorkspace}:rw`,
    '-w',
    containerWorkspace,
    '-e',
    'CI=true',
    '-e',
    'NO_UPDATE_NOTIFIER=1',
    '-e',
    'NPM_CONFIG_FUND=false',
    '-e',
    'NPM_CONFIG_AUDIT=false',
    '-e',
    'NPM_CONFIG_CACHE=/tmp/npm-cache',
    '-e',
    'HOME=/tmp',
    input.image,
    input.parsed.executable,
    ...input.parsed.args,
  ];
}

export function buildDockerValidationArgs(input: {
  image: string;
  parsed: ParsedSpeculativeValidationCommand;
  sandboxWorkspace: string;
}): string[] {
  return buildSpeculativeDockerValidationArgs(input);
}

export function buildSpeculativeDockerHardeningArgs(): string[] {
  const args: string[] = [];
  if (config.dockerSandboxRuntime) {
    args.push('--runtime', config.dockerSandboxRuntime);
  }
  args.push('--network', 'none');
  args.push('--memory', `${Math.max(256, config.dockerSandboxMemoryMb)}m`);
  args.push('--cpus', String(config.dockerSandboxCpuLimit));
  args.push('--pids-limit', String(Math.max(16, config.dockerSandboxPidsLimit)));
  if (config.dockerSandboxCapDropAll) {
    args.push('--cap-drop', 'ALL');
  }
  if (config.dockerSandboxNoNewPrivileges) {
    args.push('--security-opt', 'no-new-privileges');
  }
  if (config.dockerSandboxReadOnly) {
    args.push('--read-only');
    args.push('--tmpfs', '/tmp:rw,nosuid,size=128m');
  }
  return args;
}

export function normalizeDockerHostMountPath(hostPath: string): string {
  const normalized = path.resolve(hostPath).replace(/\\/g, '/');
  if (!String(config.dockerCliPath || '').toLowerCase().includes('docker-wsl-zavorth.cmd')) {
    return normalized;
  }
  const match = normalized.match(/^([a-zA-Z]):\/(.*)$/);
  if (!match) {
    return normalized;
  }
  return `/mnt/${match[1].toLowerCase()}/${match[2]}`;
}
