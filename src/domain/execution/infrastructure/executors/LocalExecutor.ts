import { execFileSync } from 'child_process';
import { v4 as uuidv4 } from 'uuid';
import { ExecutionRequest, ExecutionResult } from '../../../../contracts/ExecutionContract.js';
import { IExecutor } from '../../../../contracts/IExecutor.js';
import { Task } from '../../../../contracts/TaskContract.js';
import {
  spawnNativeCommand,
  spawnShellCommand,
} from '../../../../core/CommandSpawn.js';
import { DangerousCommandBlocker } from '../../../../security/DangerousCommandBlocker.js';
import { decideSecurityPolicy } from '../../../../security/SecurityPolicyBroker.js';
import {
  OperatorContinuityKernel,
  decisionFromBroker,
  digestOperatorPayload,
  resultFromToolOutcome,
  type OperatorContinuityDecision,
  type OperatorContinuityEnvelope,
} from '../../../../shared/runtime/operator/OperatorContinuityEnvelope.js';

import { WorkspaceResolver } from '../../../../security/WorkspaceResolver.js';
import { SandboxExecutionService } from '../../../../services/SandboxExecutionService.js';
import { linkAbortToKill } from '../../../../core/CommandSpawn.js';
import { asErrorLike } from '../../../../utils/errorLike';
import { defaultTierGuard, type TierGuardLike } from '../../../security/SecurityTierGuard.js';
import {
  ZavorthProcessKillswitch,
  type IProcessKillswitch,
} from '../killswitch/ZavorthProcessKillswitch.js';

type ShellRunner = (
  executionCommand: string,
  cwd: string,
  timeoutMs: number,
  originalCommand: string,
  signal?: AbortSignal | null,
) => Promise<{ stdout: string; stderr: string }>;

type StructuredCommandRunner = (
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  displayCommand: string,
  signal?: AbortSignal | null,
) => Promise<{ stdout: string; stderr: string }>;

function abortedError(): Error & { code?: string } {
  const error: Error & { code?: string } = new Error('Execution aborted by operator steering.');
  error.code = 'EXECUTION_ABORTED';
  return error;
}

type LocalExecutorOptions = {
  sandboxExecution?: SandboxExecutionService;
  shellRunner?: ShellRunner;
  commandRunner?: StructuredCommandRunner;
  continuityKernel?: OperatorContinuityKernel;
  tierGuard?: TierGuardLike;
  killswitch?: Pick<
    IProcessKillswitch,
    'registerProcess' | 'unregisterProcess' | 'terminateProcessTree'
  >;
};

export class LocalExecutor implements IExecutor {
  public readonly name = 'local';
  private readonly sandboxExecution: SandboxExecutionService;
  private readonly shellRunner: ShellRunner;
  private readonly commandRunner: StructuredCommandRunner;
  private readonly continuityKernel: OperatorContinuityKernel;
  private readonly tierGuard: TierGuardLike;
  private readonly killswitch: Pick<
    IProcessKillswitch,
    'registerProcess' | 'unregisterProcess' | 'terminateProcessTree'
  >;
  private lastContinuityEnvelope: OperatorContinuityEnvelope | null = null;

  constructor(options: LocalExecutorOptions = {}) {
    this.sandboxExecution = options.sandboxExecution || new SandboxExecutionService();
    this.shellRunner = options.shellRunner || this.runShellCommand.bind(this);
    this.commandRunner = options.commandRunner || this.runStructuredCommand.bind(this);
    this.continuityKernel = options.continuityKernel || new OperatorContinuityKernel();
    // Fail closed: without an injected, gateway-owned guard the executor starts
    // in workspace tier. Dry runs still work; host shells do not.
    this.tierGuard = options.tierGuard || defaultTierGuard;
    this.killswitch = options.killswitch || ZavorthProcessKillswitch.getInstance();
  }

  public getLastContinuityEnvelope(): OperatorContinuityEnvelope | null {
    return this.lastContinuityEnvelope;
  }

  public async executeDirect(
    task: Task,
    instructions: string[],
    workspace: string,
    dryRun = false,
  ): Promise<ExecutionResult> {
    const request: ExecutionRequest = {
      execution_id: uuidv4(),
      task_id: task.task_id,
      executor: 'local_executor',
      workspace,
      objective: task.normalized_message,
      instructions,
      allowed_paths: [],
      blocked_paths: [],
      allowed_commands: [],
      blocked_commands: [],
      timeout_seconds: 60,
      dry_run: dryRun,
      requires_backup: false,
      metadata: {},
    };

    return this.executeTask(request);
  }

  public async execute(request: ExecutionRequest): Promise<ExecutionResult> {
    return this.executeTask(request);
  }

  public async isAvailable(): Promise<boolean> {
    return true;
  }

  public async executeTask(request: ExecutionRequest): Promise<ExecutionResult> {
    const startTime = new Date();
    const primaryTarget = String(request.instructions[0] || request.objective || request.task_id || 'local').trim();
    const sealed = await this.continuityKernel.runMutation({
      request: {
        surface: 'execution-gateway',
        operation: request.dry_run ? 'local.execute.preview' : 'local.execute',
        target: primaryTarget.slice(0, 240) || 'local',
        actorId: String(request.metadata?.actorId || '').trim() || null,
        sourceSurface: String(request.metadata?.sourceSurface || 'local-executor').trim() || 'local-executor',
        argsDigest: digestOperatorPayload({
          instructionCount: request.instructions.length,
          dryRun: request.dry_run === true,
          workspace: request.workspace,
        }),
        metadata: {
          taskId: request.task_id,
          executor: request.executor,
          dryRun: request.dry_run === true,
        },
      },
      correlation: {
        taskId: request.task_id || null,
        runId: String(request.metadata?.runId || request.execution_id || '').trim() || null,
        sessionId: String(request.metadata?.sessionId || '').trim() || null,
        traceId: String(request.metadata?.traceId || '').trim() || null,
      },
      decide: () => this.decideLocalExecutionPolicy(request),
      execute: async () => this.runLocalExecutionBody(request, startTime),
      mapResult: (value) => resultFromToolOutcome({
        ok: value.success === true,
        status: request.dry_run ? 'observation'
          : value.success ? 'applied'
            : 'failed',
        summary: value.success
          ? (request.dry_run ? 'local executor dry-run recorded without host mutation.'
            : `local executor completed ${value.commands_executed.length} command(s).`)
          : (value.error_message || 'local executor failed.'),
        output: {
          commands: value.commands_executed.slice(0, 8),
          errorCode: value.error_code,
        },
        data: {
          taskId: value.task_id,
          success: value.success,
          commandCount: value.commands_executed.length,
        },
      }),
    });

    this.lastContinuityEnvelope = sealed.envelope;
    const publicView = this.continuityKernel.toPublicView(sealed.envelope);

    if (sealed.value) {
      return {
        ...sealed.value,
        metadata: {
          ...(sealed.value.metadata || {}),
          operatorContinuity: publicView,
        },
      };
    }

    const blocked: ExecutionResult = {
      execution_id: uuidv4(),
      task_id: request.task_id,
      executor: 'local_executor',
      success: false,
      started_at: startTime.toISOString(),
      finished_at: new Date().toISOString(),
      actions_executed: [],
      files_read: [],
      files_written: [],
      files_deleted: [],
      commands_executed: [],
      stdout: null,
      stderr: null,
      diff_summary: null,
      artifacts: [],
      rollback_available: false,
      error_code: String(sealed.envelope.decision?.rule || 'LOCAL_EXECUTOR_POLICY_BLOCKED'),
      error_message: sealed.envelope.result?.summary
        || sealed.envelope.decision?.reasons.join(' ')
        || 'local execution blocked by security policy.',
      metadata: {
        operatorContinuity: publicView,
      },
    };
    return blocked;
  }

  private decideLocalExecutionPolicy(request: ExecutionRequest): OperatorContinuityDecision {
    for (const cmd of request.instructions) {
      const safety = DangerousCommandBlocker.explain(cmd);
      if (!safety.safe && safety.reason === 'dangerous-pattern') {
        return decisionFromBroker(decideSecurityPolicy({
          surface: 'tool',
          operation: 'local.execute',
          target: safety.commandName || String(cmd || '').slice(0, 120) || 'local',
          workspace: request.workspace,
          blocked: true,
          risk: 'forbidden',
          rule: 'LOCAL_EXECUTOR_DANGEROUS_PATTERN',
          reasons: [
            `Command blocked by dangerous-pattern policy (${safety.reason}).`,
            String(cmd || '').slice(0, 200),
          ],
          metadata: {
            sourceSurface: 'local-executor',
            taskId: request.task_id,
          },
        }));
      }
    }

    const modeBlockReason = this.tierGuard.getRequestBlockReason(request);
    if (modeBlockReason) {
      return decisionFromBroker(decideSecurityPolicy({
        surface: 'tool',
        operation: 'local.execute',
        target: String(request.instructions[0] || request.objective || 'local').slice(0, 120),
        workspace: request.workspace,
        blocked: true,
        risk: 'forbidden',
        rule: 'MODE_INSUFFICIENT',
        reasons: [modeBlockReason],
        metadata: {
          sourceSurface: 'local-executor',
          taskId: request.task_id,
        },
      }));
    }

    return decisionFromBroker(decideSecurityPolicy({
      surface: 'tool',
      operation: request.dry_run ? 'local.execute.preview' : 'local.execute',
      target: String(request.instructions[0] || request.objective || 'local').slice(0, 120),
      workspace: request.workspace,
      sourceTrust: 'trusted-user',
      metadata: {
        sourceSurface: 'local-executor',
        taskId: request.task_id,
        dryRun: request.dry_run === true,
        instructionCount: request.instructions.length,
      },
      toolDecision: {
        action: 'allow',
        allowed: true,
        risk: request.dry_run ? 'safe' : 'review',
        toolName: 'local_executor',
        surface: 'native-tool',
        capabilities: ['shell', 'audit'],
        requiresConfirmation: false,
        reasons: [
          request.dry_run ? 'local executor dry-run is observation-only and sealed by operator continuity.'
            : 'local executor entry is sealed by operator continuity; allowlist and sandbox gates remain in the body.',
        ],
        rule: request.dry_run ? 'LOCAL_EXECUTOR_OBSERVATION' : 'LOCAL_EXECUTOR_CONTINUITY',
      },
      reasons: [
        request.dry_run ? 'local executor dry-run recorded by operator continuity kernel.'
          : 'local executor execution sealed by operator continuity kernel.',
      ],
    }));
  }

  private async runLocalExecutionBody(
    request: ExecutionRequest,
    startTime: Date,
  ): Promise<ExecutionResult> {
    const result: ExecutionResult = {
      execution_id: uuidv4(),
      task_id: request.task_id,
      executor: 'local_executor',
      success: true,
      started_at: startTime.toISOString(),
      finished_at: new Date().toISOString(),
      actions_executed: [],
      files_read: [],
      files_written: [],
      files_deleted: [],
      commands_executed: [],
      stdout: null,
      stderr: null,
      diff_summary: null,
      artifacts: [],
      rollback_available: false,
      error_code: null,
      error_message: null,
      metadata: {},
    };

    try {
      if (request.dry_run) {
        result.metadata.dry_run = true;
        result.finished_at = new Date().toISOString();
        return result;
      }

      // Revalidate immediately before any host process is created. The mode may
      // have changed between the continuity decision and the execution body.
      this.tierGuard.assertRequestAllowed(request);

      const resolvedCwd = WorkspaceResolver.validate(request.workspace);
      const sandboxTier = this.sandboxExecution.resolveSandboxTier(request);
      const shouldSandbox = sandboxTier !== null;
      const dockerAvailable = this.sandboxExecution.isDockerAvailable();
      const firecrackerAvailable = this.sandboxExecution.isFirecrackerAvailable();

      // MicroVM required but neither Firecracker nor Docker available → block
      if (sandboxTier?.tier === 'microvm' && !firecrackerAvailable) {
        const sandboxError: Error & { code?: string } = new Error(
          'Execution blocked: high-risk code requires MicroVM (Firecracker), ' +
          'but the maximum runtime is not available on this host.',
        );
        sandboxError.code = 'SANDBOX_REQUIRED_MICROVM_UNAVAILABLE';
        throw sandboxError;
      }

      // Container required but Docker unavailable
      const canFallbackWithoutDocker =
        shouldSandbox &&
        !dockerAvailable &&
        !firecrackerAvailable &&
        sandboxTier?.tier !== 'microvm' &&
        this.hostDiagnosticFallbackAllowed(request) &&
        request.instructions.every((command) => this.canBypassDockerForSafeCommand(command, request));
      if (shouldSandbox && !dockerAvailable && !firecrackerAvailable && !canFallbackWithoutDocker) {
        const sandboxError: Error & { code?: string } = new Error(
          'Docker sandbox is required, but Docker is not available on this host.',
        );
        sandboxError.code = 'SANDBOX_REQUIRED_DOCKER_UNAVAILABLE';
        throw sandboxError;
      }

      if (canFallbackWithoutDocker) {
        result.actions_executed.push(
          '[SANDBOX-FALLBACK] Docker unavailable; running safe diagnostic command on the local host.',
        );
        result.metadata = {
          ...(result.metadata || {}),
          sandbox_fallback: {
            mode: 'host_safe_command',
            reason: 'docker_unavailable',
          },
          sandbox_tier: sandboxTier?.tier || 'none',
        };
      }

      if (request.instructions.length > 0) {
        for (const cmd of request.instructions) {
          if (request.signal?.aborted) {
            result.success = false;
            result.error_code = 'EXECUTION_ABORTED';
            result.error_message = 'Execution aborted by operator steering before running the next command.';
            break;
          }
          DangerousCommandBlocker.validateOrThrow(cmd);
          const isMicrovm = sandboxTier?.tier === 'microvm' && firecrackerAvailable;
          const sandboxInvocation =
            shouldSandbox && !canFallbackWithoutDocker && !isMicrovm
              ? this.sandboxExecution.buildSandboxInvocation(cmd, resolvedCwd)
              : null;
          const executionCommand = isMicrovm ? `[MicroVM Firecracker] ${cmd}` : (sandboxInvocation?.displayCommand || cmd);
          result.commands_executed.push(executionCommand);

          let success = false;
          const retries = 0;
          const maxRetries = 1;

          while (retries <= maxRetries && !success) {
            try {
              const timeoutMs = request.timeout_seconds ? request.timeout_seconds * 1000 : 15_000;
              let stdout = '';
              let stderr = '';

              if (isMicrovm) {
                const fcResult = await this.sandboxExecution.executeCommandInMicrovm(
                  cmd,
                  timeoutMs,
                );
                stdout = fcResult.stdout;
                stderr = fcResult.stderr;
                if (fcResult.exitCode !== 0 && fcResult.exitCode !== null) {
                  throw new Error(`Command failed with code ${fcResult.exitCode}\n${stderr}`);
                }
              } else if (sandboxInvocation) {
                const res = request.signal
                  ? await this.commandRunner(
                    sandboxInvocation.command,
                    sandboxInvocation.args,
                    resolvedCwd,
                    timeoutMs,
                    sandboxInvocation.displayCommand,
                    request.signal,
                  )
                  : await this.commandRunner(
                    sandboxInvocation.command,
                    sandboxInvocation.args,
                    resolvedCwd,
                    timeoutMs,
                    sandboxInvocation.displayCommand,
                  );
                stdout = res.stdout;
                stderr = res.stderr;
              } else {
                const res = request.signal
                  ? await this.shellRunner(executionCommand, resolvedCwd, timeoutMs, cmd, request.signal)
                  : await this.shellRunner(executionCommand, resolvedCwd, timeoutMs, cmd);
                stdout = res.stdout;
                stderr = res.stderr;
              }

              result.stdout = (result.stdout || '') + stdout;
              result.stderr = (result.stderr || '') + stderr;
              result.actions_executed.push(`Ran shell: ${executionCommand}`);
              success = true;
            } catch (execErr: unknown) {
              const err = asErrorLike(execErr);

              const errMsg = execErr instanceof Error ? err.message : String(execErr || '');

              if ((execErr as { code?: unknown }).code === 'EXECUTION_ABORTED' || request.signal?.aborted) {
                result.success = false;
                result.stderr = (result.stderr || '') + errMsg;
                result.error_message = 'Execution aborted by operator steering.';
                result.error_code = 'EXECUTION_ABORTED';
                break;
              }

              const missingModuleMatchPy = errMsg.match(/ModuleNotFoundError: No module named '([^']+)'/);
              if (missingModuleMatchPy && retries < maxRetries && (cmd.startsWith('python') || cmd.startsWith('py '))) {
                const pkg = missingModuleMatchPy[1];
                result.actions_executed.push(
                  `[Dependency Orchestrator] Python: module '${pkg}' is missing. Auto-install was removed by zero-trust policy; generate an installation proposal for human approval.`,
                );
                result.success = false;
                result.stderr = (result.stderr || '') + errMsg;
                result.error_message = `Missing Python dependency requires approval: ${pkg}`;
                break;
              }

              const missingModuleMatchNode = errMsg.match(/Cannot find module '([^']+)'/);
              if (missingModuleMatchNode && retries < maxRetries && (cmd.startsWith('node ') || cmd.startsWith('npx '))) {
                const pkg = missingModuleMatchNode[1];
                if (!pkg.startsWith('.')) {
                  result.actions_executed.push(
                    `[Dependency Orchestrator] Node.js: package '${pkg}' is missing. Auto-install was removed by zero-trust policy; generate an installation proposal for human approval.`,
                  );
                  result.success = false;
                  result.stderr = (result.stderr || '') + errMsg;
                  result.error_message = `Missing Node dependency requires approval: ${pkg}`;
                  break;
                }
              }

              result.success = false;
              result.stderr = (result.stderr || '') + errMsg;
              result.error_message = `Shell error on command: ${cmd}`;
              break;
            }
          }

          if (!result.success) {
            break;
          }
        }
      }
    } catch (error: unknown) {const executionError = error as { message?: unknown; code?: unknown };
      result.success = false;
      result.error_message = String(executionError.message || error || 'Execution failed');
      result.error_code = String(executionError.code || 'EXECUTION_FAILED');
    }

    result.finished_at = new Date().toISOString();
    return result;
  }

  private canBypassDockerForSafeCommand(command: string, request: ExecutionRequest): boolean {
    const normalized = String(command || '').trim();
    if (!normalized) {
      return false;
    }

    if (request.metadata?.untrustedContent === true) {
      return false;
    }

    if (/&&|\|\||[|><`;\r\n]/.test(normalized) || /\$\(/.test(normalized)) {
      return false;
    }

    if (
      /\b(curl|wget|invoke-webrequest|npm\s+install|pnpm\s+install|yarn\s+add|pip(?:3)?\s+install|apt(?:-get)?\s+install|docker|choco|winget|scp|ssh|ftp|powershell|pwsh|reg|netsh)\b/i.test(
        normalized,
      )
    ) {
      return false;
    }

    return /^(dir\b|ls\b|pwd\b|cd\b|whoami\b|hostname\b|where\b|which\b|git\s+status\b|git\s+diff(?:\s+--stat)?\b|node\s+-v\b|npm\s+-v\b|pnpm\s+-v\b|yarn\s+-v\b|python(?:3)?\s+--version\b|py\s+-V\b)/i.test(
      normalized,
    );
  }

  private hostDiagnosticFallbackAllowed(request: ExecutionRequest): boolean {
    return (
      request.metadata?.allowHostDiagnosticFallback === true ||
      process.env.ZAVORTH_LOCAL_EXECUTOR_HOST_DIAGNOSTIC_BREAK_GLASS === 'true'
    );
  }

  private registerChildProcess(pid: number | undefined, command: string): number | null {
    if (!pid || pid <= 0) {
      return null;
    }
    try {
      this.killswitch.registerProcess(pid, command.slice(0, 240));
      return pid;
    } catch {
      // A protected/reused pid must never be tracked; the child still runs
      // under the executor's normal abort/timeout handling.
      return null;
    }
  }

  private unregisterChildProcess(pid: number | null): void {
    if (!pid) {
      return;
    }
    try {
      this.killswitch.unregisterProcess(pid);
    } catch {
      // best-effort bookkeeping
    }
  }

  private terminateRegisteredChild(pid: number | null): void {
    if (!pid) {
      return;
    }
    void this.killswitch.terminateProcessTree(pid, {
      gracefulTimeoutMs: 0,
      strategy: 'forceful',
    }).catch(() => {
      // The local signal/taskkill fallback already ran; this path is defense
      // in depth for descendants.
    });
  }

  private runShellCommand(
    executionCommand: string,
    cwd: string,
    timeoutMs: number,
    originalCommand: string,
    signal?: AbortSignal | null,
  ): Promise<{ stdout: string; stderr: string }> {
    if (signal?.aborted) {
      return Promise.reject(abortedError());
    }
    return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      const child = spawnShellCommand(executionCommand, {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      const registeredPid = this.registerChildProcess(child.pid, originalCommand);
      const unlinkAbort = linkAbortToKill(child, signal);

      let stdout = '';
      let stderr = '';

      child.stdout?.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr?.on('data', (chunk) => {
        stderr += chunk.toString();
      });

      const timer = setTimeout(() => {
        try {
          if (process.platform === 'win32' && child.pid) {
            execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
          } else {
            child.kill('SIGKILL');
          }
        } catch (error: unknown) {// ignore timeout kill errors
        }
        this.terminateRegisteredChild(registeredPid);
        reject(new Error(`Command timed out after ${timeoutMs}ms: ${originalCommand}`));
      }, timeoutMs);

      const onAbort = (): void => {
        this.terminateRegisteredChild(registeredPid);
        cleanup();
        reject(abortedError());
      };
      const cleanup = (): void => {
        clearTimeout(timer);
        unlinkAbort();
        this.unregisterChildProcess(registeredPid);
        signal?.removeEventListener('abort', onAbort);
      };
      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      child.on('error', (error) => {
        cleanup();
        reject(error);
      });

      child.on('close', (code) => {
        cleanup();
        if (signal?.aborted) {
          reject(abortedError());
          return;
        }
        if (code !== 0) {
          reject(new Error(`Command failed with code ${code}\n${stderr}`));
          return;
        }

        resolve({ stdout, stderr });
      });
    });
  }

  private runStructuredCommand(
    command: string,
    args: string[],
    cwd: string,
    timeoutMs: number,
    displayCommand: string,
    signal?: AbortSignal | null,
  ): Promise<{ stdout: string; stderr: string }> {
    if (signal?.aborted) {
      return Promise.reject(abortedError());
    }
    return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      const child = spawnNativeCommand(command, args, {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      const registeredPid = this.registerChildProcess(child.pid, displayCommand);
      const unlinkAbort = linkAbortToKill(child, signal);

      let stdout = '';
      let stderr = '';

      child.stdout?.on('data', (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr?.on('data', (chunk) => {
        stderr += chunk.toString();
      });

      const timer = setTimeout(() => {
        try {
          if (process.platform === 'win32' && child.pid) {
            execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
          } else {
            child.kill('SIGKILL');
          }
        } catch (error: unknown) {// ignore timeout kill errors
        }
        this.terminateRegisteredChild(registeredPid);
        reject(new Error(`Command timed out after ${timeoutMs}ms: ${displayCommand}`));
      }, timeoutMs);

      const onAbort = (): void => {
        this.terminateRegisteredChild(registeredPid);
        cleanup();
        reject(abortedError());
      };
      const cleanup = (): void => {
        clearTimeout(timer);
        unlinkAbort();
        this.unregisterChildProcess(registeredPid);
        signal?.removeEventListener('abort', onAbort);
      };
      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      child.on('error', (error) => {
        cleanup();
        reject(error);
      });

      child.on('close', (code) => {
        cleanup();
        if (signal?.aborted) {
          reject(abortedError());
          return;
        }
        if (code !== 0) {
          reject(new Error(`Command failed with code ${code}\n${stderr}`));
          return;
        }

        resolve({ stdout, stderr });
      });
    });
  }

}
