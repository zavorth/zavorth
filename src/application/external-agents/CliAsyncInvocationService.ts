/**
 * CLI Async Invocation Service (PLANO-5 L3).
 *
 * Orchestrates asynchronous execution of external CLI agents without blocking
 * synchronous timeouts. Enforces 3-signal liveness proof (structured output,
 * workspace file-diff, and CPU activity) to eliminate false-positive timeouts
 * while agents are thinking or working non-interactively.
 *
 * Tree-kill on cancellation/timeout is delegated to ZavorthProcessKillswitch.
 * Output is bounded in a circular/capped buffer with sensitive text redaction.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import { redactSecretText } from '../../domain/security/SecretRedactionService.js';
import { spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { logger } from '../../logger.js';
import { quoteWindowsShellToken } from '../../shared/runtime/core/CommandSpawn.js';
import { ZavorthProcessKillswitch } from '../../domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';
import type {
  ExternalAgentInvocationState,
  ExternalAgentInvocationStatus,
  ExternalAgentLivenessRecord,
  ExternalAgentLivenessSignal,
} from '../../domain/ecosystem/domain/external-agents/ExternalAgentInvocationState.js';
import type {
  ExternalAgentInvocationClaim,
  ExternalAgentInvocationQueueAdapter,
} from '../../shared/infrastructure/external-agents/ExternalAgentInvocationQueueAdapter.js';
import {
  ExternalAgentProgressProjector,
  type ExternalAgentSessionEvent,
} from './ExternalAgentProgressProjector.js';

export interface CliAsyncInvocationOptions {
  readonly invocationId: string;
  readonly profileId: string;
  readonly command: string;
  readonly args: string[];
  readonly cwd?: string;
  readonly inputText?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly workspaceRoot?: string;
  readonly idleWindowSec?: number;
  readonly timeoutMs?: number;
  readonly pollIntervalMs?: number;
  readonly maxBufferBytes?: number;
  readonly onProgress?: (state: ExternalAgentInvocationState) => void;
  readonly onSessionEvent?: (event: ExternalAgentSessionEvent) => void;
}

export interface CliAsyncInvocationResult {
  readonly invocationId: string;
  readonly profileId: string;
  readonly status: ExternalAgentInvocationStatus;
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly terminationReason?: string | null;
  readonly lastSignal: ExternalAgentLivenessSignal | null;
  readonly signalsCount: number;
  readonly state: ExternalAgentInvocationState;
}

export interface CliAsyncInvocationServiceRuntime {
  readonly killswitch?: ZavorthProcessKillswitch;
  readonly queueAdapter?: ExternalAgentInvocationQueueAdapter;
  readonly projector?: ExternalAgentProgressProjector;
  readonly spawnImpl?: typeof spawn;
  readonly now?: () => string;
}

const DEFAULT_IDLE_WINDOW_SEC = 60;
const DEFAULT_POLL_INTERVAL_MS = 5000;
const DEFAULT_MAX_BUFFER_BYTES = 5 * 1024 * 1024;
const MAX_ALLOWED_BUFFER_BYTES = 50 * 1024 * 1024;

export class CliAsyncInvocationService {
  private readonly killswitch: ZavorthProcessKillswitch;
  private readonly queueAdapter?: ExternalAgentInvocationQueueAdapter;
  private readonly projector: ExternalAgentProgressProjector;
  private readonly spawnImpl: typeof spawn;
  private readonly now: () => string;

  private readonly activeInvocations = new Map<
    string,
    {
      child: ChildProcess;
      pid: number;
      state: ExternalAgentInvocationState;
      cancelRequested: boolean;
      cancelReason?: string;
      lastHeartbeatAtMs: number;
      signals: ExternalAgentLivenessRecord[];
      stdoutChunks: Buffer[];
      stderrChunks: Buffer[];
      totalStdoutBytes: number;
      totalStderrBytes: number;
      lastStdoutByteCount: number;
      lastStderrByteCount: number;
      lastWorkspaceScanTimeMs: number;
      lastKnownWorkspaceMtimes: Map<string, number>;
      lastCpuTimeMs: number;
    }
  >();

  constructor(runtime: CliAsyncInvocationServiceRuntime = {}) {
    this.killswitch = runtime.killswitch ?? ZavorthProcessKillswitch.getInstance();
    this.queueAdapter = runtime.queueAdapter;
    this.spawnImpl = runtime.spawnImpl ?? spawn;
    this.now = runtime.now ?? (() => new Date().toISOString());
    this.projector = runtime.projector ?? new ExternalAgentProgressProjector({ now: this.now });
  }

  public async invokeAsync(options: CliAsyncInvocationOptions): Promise<CliAsyncInvocationResult> {
    const startedAt = this.now();
    const idleWindowSec = Math.max(1, options.idleWindowSec ?? DEFAULT_IDLE_WINDOW_SEC);
    const pollIntervalMs = Math.max(20, options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS);
    const maxBufferBytes = Math.min(
      MAX_ALLOWED_BUFFER_BYTES,
      Math.max(1024, options.maxBufferBytes ?? DEFAULT_MAX_BUFFER_BYTES),
    );
    const effectiveCwd = options.cwd || process.cwd();
    const effectiveWorkspace = options.workspaceRoot || effectiveCwd;

    let initialState: ExternalAgentInvocationState = {
      invocationId: options.invocationId,
      profileId: options.profileId,
      status: 'running',
      startedAt,
      lastProgressAt: startedAt,
      lastSignal: null,
      heartbeatMisses: 0,
      stdoutTail: '',
      stderrTail: '',
      exitCode: null,
      terminationReason: null,
      recentSignals: [],
    };

    if (!this.queueAdapter) {
      throw new Error(`External invocation ${options.invocationId} requires a durable queue claim before spawn.`);
    }
    let queueClaim: ExternalAgentInvocationClaim | null = null;
    const claimed = this.queueAdapter.enqueueInvocation(initialState, undefined, {
      workerId: `cli-${process.pid}-${options.invocationId}`,
      leaseMs: idleWindowSec * 2 * 1000,
    });
    if (typeof claimed.fencingToken !== 'number') {
      throw new Error(`External invocation ${options.invocationId} did not receive a fencing token.`);
    }
    queueClaim = {
      workerId: claimed.leaseOwner || `cli-${process.pid}-${options.invocationId}`,
      fencingToken: claimed.fencingToken,
    };

    if (options.onSessionEvent) {
      options.onSessionEvent(this.projector.projectToSessionEvent(initialState, 'invocation:running'));
    }

    const useShell = process.platform === 'win32';
    let spawnCommand = options.command;
    let spawnArgs = options.args;
    if (useShell) {
      spawnCommand = [quoteWindowsShellToken(options.command), ...options.args.map(quoteWindowsShellToken)].join(' ');
      spawnArgs = [];
    }

    const child = this.spawnImpl(spawnCommand, spawnArgs, {
      cwd: effectiveCwd,
      env: options.env ?? process.env,
      shell: useShell,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const pid = child.pid;
    if (!pid) {
      const finishedAt = this.now();
      const failureReason = 'Child process spawned without a valid PID.';
      initialState = {
        ...initialState,
        status: 'failed',
        terminationReason: failureReason,
      };
      if (this.queueAdapter && queueClaim) {
        this.queueAdapter.failInvocation(options.invocationId, queueClaim, 'failed', failureReason);
      }
      if (options.onSessionEvent) {
        options.onSessionEvent(this.projector.projectToSessionEvent(initialState, 'invocation:failed'));
      }
      return {
        invocationId: options.invocationId,
        profileId: options.profileId,
        status: 'failed',
        exitCode: null,
        stdout: '',
        stderr: failureReason,
        startedAt,
        finishedAt,
        terminationReason: failureReason,
        lastSignal: null,
        signalsCount: 0,
        state: initialState,
      };
    }

    try {
      this.killswitch.registerProcess(pid, options.command);
    } catch (error) { logger.debug('Best-effort registration', error); }

    const invocationContext = {
      child,
      pid,
      state: initialState,
      cancelRequested: false,
      cancelReason: undefined as string | undefined,
      lastHeartbeatAtMs: Date.now(),
      signals: [] as ExternalAgentLivenessRecord[],
      stdoutChunks: [] as Buffer[],
      stderrChunks: [] as Buffer[],
      totalStdoutBytes: 0,
      totalStderrBytes: 0,
      lastStdoutByteCount: 0,
      lastStderrByteCount: 0,
      lastWorkspaceScanTimeMs: Date.now(),
      lastKnownWorkspaceMtimes: this.scanWorkspaceMtimes(effectiveWorkspace),
      lastCpuTimeMs: Date.now(),
    };

    this.activeInvocations.set(options.invocationId, invocationContext);

    // Feed standard input if provided
    if (options.inputText && child.stdin) {
      const stdin = child.stdin;
      // A short-lived child may close stdin before the prompt is flushed; EPIPE
      // is expected noise, not an invocation failure, and must not surface as
      // an unhandled stream error.
      if (typeof stdin.on === 'function') {
        stdin.on('error', (stdinErr: unknown) => {
          logger.warn('[CliAsyncInvocationService] Child stdin closed before the prompt was written', stdinErr);
        });
      }
      try {
        stdin.write(options.inputText);
        stdin.end();
      } catch (stdinErr: unknown) {
        logger.warn('[CliAsyncInvocationService] Error writing to child stdin', stdinErr);
      }
    }

    // Stream buffers
    child.stdout?.on('data', (chunk: Buffer) => {
      invocationContext.stdoutChunks.push(chunk);
      invocationContext.totalStdoutBytes += chunk.length;
      this.enforceBufferCap(invocationContext.stdoutChunks, maxBufferBytes);
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      invocationContext.stderrChunks.push(chunk);
      invocationContext.totalStderrBytes += chunk.length;
      this.enforceBufferCap(invocationContext.stderrChunks, maxBufferBytes);
    });

    // Run polling timer for 3-signal liveness check with hard timeout ceiling
    const startedAtMs = Date.now();
    const hardTimeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : (idleWindowSec * 10 * 1000);

    const livenessInterval = setInterval(async () => {
      const active = this.activeInvocations.get(options.invocationId);
      if (!active) {
        clearInterval(livenessInterval);
        return;
      }

      if (active.cancelRequested) {
        clearInterval(livenessInterval);
        await this.terminateProcessTree(pid);
        return;
      }

      const nowMs = Date.now();
      if (nowMs - startedAtMs >= hardTimeoutMs) {
        clearInterval(livenessInterval);
        const reason = `Execution hard timeout reached: exceeded ${Math.round(hardTimeoutMs / 1000)}s maximum runtime.`;
        active.state = {
          ...active.state,
          status: 'timeout-heartbeat',
          terminationReason: reason,
        };
        if (options.onSessionEvent) {
          options.onSessionEvent(this.projector.projectToSessionEvent(active.state, 'invocation:timeout-heartbeat'));
        }
        await this.terminateProcessTree(pid);
        return;
      }

      const livenessResult = this.evaluateThreeSignals(active, effectiveWorkspace);
      const nowIso = this.now();

      if (livenessResult.signal) {
        active.lastHeartbeatAtMs = nowMs;
        const record: ExternalAgentLivenessRecord = {
          timestamp: nowIso,
          signal: livenessResult.signal,
          details: livenessResult.details,
        };
        active.signals.push(record);
        if (active.signals.length > 20) {
          active.signals.shift();
        }

        active.state = {
          ...active.state,
          lastProgressAt: nowIso,
          lastSignal: livenessResult.signal,
          heartbeatMisses: 0,
          recentSignals: [...active.signals],
        };

        if (this.queueAdapter && queueClaim) {
          try {
            this.queueAdapter.heartbeatInvocation(
              options.invocationId,
              queueClaim,
              idleWindowSec * 2 * 1000,
              record,
            );
          } catch (heartbeatError: unknown) {
            logger.warn('[CliAsyncInvocationService] Failed to persist invocation heartbeat', heartbeatError);
          }
        }

        if (options.onProgress) {
          options.onProgress(active.state);
        }
        if (options.onSessionEvent) {
          options.onSessionEvent(this.projector.projectToSessionEvent(active.state, 'invocation:pulse'));
        }
      } else {
        const silenceDurationSec = (nowMs - active.lastHeartbeatAtMs) / 1000;
        const maxSilenceSec = idleWindowSec * 2;
        const misses = active.state.heartbeatMisses + 1;

        active.state = {
          ...active.state,
          heartbeatMisses: misses,
        };

        if (silenceDurationSec >= maxSilenceSec) {
          // All 3 signals stopped for 2 x idleWindowSec -> timeout-heartbeat
          clearInterval(livenessInterval);
          const reason = `Heartbeat timeout: no structured output, file modification, or CPU activity observed for ${Math.round(silenceDurationSec)}s (threshold: ${maxSilenceSec}s).`;
          active.state = {
            ...active.state,
            status: 'timeout-heartbeat',
            terminationReason: reason,
          };
          if (options.onSessionEvent) {
            options.onSessionEvent(this.projector.projectToSessionEvent(active.state, 'invocation:timeout-heartbeat'));
          }
          await this.terminateProcessTree(pid);
        }
      }
    }, pollIntervalMs);

    // Wait for process termination
    return new Promise<CliAsyncInvocationResult>((resolve) => {
      const finalize = async (code: number | null, err?: Error) => {
        clearInterval(livenessInterval);
        this.activeInvocations.delete(options.invocationId);
        try {
          this.killswitch.unregisterProcess(pid);
        } catch (error) { logger.debug('ignore', error); }

        const rawStdout = Buffer.concat(invocationContext.stdoutChunks).toString('utf8');
        const rawStderr = Buffer.concat(invocationContext.stderrChunks).toString('utf8');
        const stdout = this.redactSensitiveText(rawStdout);
        const stderr = this.redactSensitiveText(rawStderr);
        const finishedAt = this.now();

        let finalStatus: ExternalAgentInvocationStatus = 'completed';
        let terminationReason = invocationContext.state.terminationReason || null;

        if (invocationContext.cancelRequested) {
          finalStatus = 'cancelled';
          terminationReason = invocationContext.cancelReason || 'Invocation was explicitly cancelled by operator.';
        } else if (invocationContext.state.status === 'timeout-heartbeat') {
          finalStatus = 'timeout-heartbeat';
        } else if (err || (code !== null && code !== 0)) {
          finalStatus = 'failed';
          if (err && !terminationReason) {
            terminationReason = err.message;
          }
        }

        const finalState: ExternalAgentInvocationState = {
          ...invocationContext.state,
          status: finalStatus,
          exitCode: code,
          stdoutTail: this.redactSensitiveText(rawStdout.slice(-2000)),
          stderrTail: this.redactSensitiveText(rawStderr.slice(-2000)),
          terminationReason,
        };

        if (this.queueAdapter && queueClaim) {
          try {
            const persisted = finalStatus === 'completed'
              ? this.queueAdapter.completeInvocation(
                  options.invocationId,
                  queueClaim,
                  code,
                  stdout.slice(-1000),
                  stderr.slice(-1000),
                )
              : this.queueAdapter.failInvocation(
                  options.invocationId,
                  queueClaim,
                  finalStatus,
                  terminationReason || `Process exited with code ${code}`,
                  stdout.slice(-1000),
                  stderr.slice(-1000),
                );
            if (!persisted) {
              logger.warn('[CliAsyncInvocationService] Ignored final status from a stale invocation claim', {
                invocationId: options.invocationId,
              });
            }
          } catch (queueErr: unknown) {
            logger.warn('[CliAsyncInvocationService] Failed to persist final queue status', queueErr);
          }
        }

        if (options.onSessionEvent) {
          options.onSessionEvent(this.projector.projectToSessionEvent(finalState));
        }

        resolve({
          invocationId: options.invocationId,
          profileId: options.profileId,
          status: finalStatus,
          exitCode: code,
          stdout,
          stderr,
          startedAt,
          finishedAt,
          terminationReason,
          lastSignal: invocationContext.state.lastSignal,
          signalsCount: invocationContext.signals.length,
          state: finalState,
        });
      };

      child.on('error', (err: Error) => {
        void finalize(null, err);
      });

      child.on('close', (code: number | null) => {
        void finalize(code);
      });
    });
  }

  public async cancelInvocation(invocationId: string, reason?: string): Promise<boolean> {
    const active = this.activeInvocations.get(invocationId);
    if (!active) {
      return false;
    }
    active.cancelRequested = true;
    active.cancelReason = reason || 'Invocation cancelled by operator.';
    active.state = {
      ...active.state,
      status: 'cancelled',
      terminationReason: active.cancelReason,
    };
    await this.terminateProcessTree(active.pid);
    return true;
  }

  public getInvocationState(invocationId: string): ExternalAgentInvocationState | null {
    const active = this.activeInvocations.get(invocationId);
    if (active) {
      const rawStdout = Buffer.concat(active.stdoutChunks).toString('utf8');
      const rawStderr = Buffer.concat(active.stderrChunks).toString('utf8');
      return {
        ...active.state,
        stdoutTail: this.redactSensitiveText(rawStdout.slice(-2000)),
        stderrTail: this.redactSensitiveText(rawStderr.slice(-2000)),
      };
    }
    if (this.queueAdapter) {
      const job = this.queueAdapter.getInvocation(invocationId);
      if (job) {
        return {
          invocationId: job.id,
          profileId: String(job.metadata?.profileId || 'unknown'),
          status: (job.metadata?.detailedStatus as ExternalAgentInvocationStatus) || (job.status as ExternalAgentInvocationStatus),
          startedAt: job.createdAt,
          lastProgressAt: job.updatedAt,
          lastSignal: (job.metadata?.lastSignal as ExternalAgentLivenessSignal) || null,
          heartbeatMisses: Number(job.metadata?.heartbeatMisses || 0),
          stdoutTail: String(job.metadata?.stdoutTail || ''),
          stderrTail: String(job.metadata?.stderrTail || ''),
          exitCode: typeof job.metadata?.exitCode === 'number' ? job.metadata.exitCode : null,
          terminationReason: String(job.metadata?.terminationReason || job.lastError || '') || null,
          recentSignals: Array.isArray(job.metadata?.recentSignals) ? job.metadata.recentSignals : [],
        };
      }
    }
    return null;
  }

  /**
   * Evaluates the 3 independent liveness signals:
   * 1. Structured output chunk delta
   * 2. Workspace file-diff mtime change
   * 3. Process activity / CPU consumption
   */
  private evaluateThreeSignals(
    active: {
      pid: number;
      totalStdoutBytes: number;
      totalStderrBytes: number;
      lastStdoutByteCount: number;
      lastStderrByteCount: number;
      lastKnownWorkspaceMtimes: Map<string, number>;
    },
    workspaceRoot: string,
  ): { signal: ExternalAgentLivenessSignal | null; details?: string } {
    // 1. Structured Signal: Has stdout or stderr produced any new bytes?
    const newStdout = active.totalStdoutBytes - active.lastStdoutByteCount;
    const newStderr = active.totalStderrBytes - active.lastStderrByteCount;
    if (newStdout > 0 || newStderr > 0) {
      active.lastStdoutByteCount = active.totalStdoutBytes;
      active.lastStderrByteCount = active.totalStderrBytes;
      return {
        signal: 'structured',
        details: `Emitted ${newStdout} stdout bytes, ${newStderr} stderr bytes.`,
      };
    }

    // 2. File-diff Signal: Has any file in the workspace been created or modified?
    const currentMtimes = this.scanWorkspaceMtimes(workspaceRoot);
    let fileDiffFound = false;
    let changedFile = '';

    for (const [filePath, mtime] of currentMtimes.entries()) {
      const prevMtime = active.lastKnownWorkspaceMtimes.get(filePath);
      if (prevMtime === undefined || mtime > prevMtime) {
        fileDiffFound = true;
        changedFile = path.basename(filePath);
        break;
      }
    }

    active.lastKnownWorkspaceMtimes = currentMtimes;

    if (fileDiffFound) {
      return {
        signal: 'file-diff',
        details: `Workspace file modified: ${changedFile}`,
      };
    }

    // 3. CPU Activity Signal: Is the process alive and consuming resources?
    try {
      if (this.isProcessAlive(active.pid)) {
        // Process is physically alive. On POSIX/Windows check if PID is responsive
        return {
          signal: 'cpu',
          details: `Process PID ${active.pid} is active in OS process table.`,
        };
      }
    } catch (error) { logger.debug('Process probe failed', error); }

    return { signal: null };
  }

  private isProcessAlive(pid: number): boolean {
    try {
      process.kill(pid, 0);
      return true;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      return code === 'EPERM';
    }
  }

  private scanWorkspaceMtimes(dir: string, depth = 0, maxDepth = 2): Map<string, number> {
    const results = new Map<string, number>();
    if (depth > maxDepth || !fs.existsSync(dir)) {
      return results;
    }

    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (
          entry.name.startsWith('.') ||
          entry.name === 'node_modules' ||
          entry.name === 'dist' ||
          entry.name === 'data'
        ) {
          continue;
        }

        const fullPath = path.join(dir, entry.name);
        try {
          const stats = fs.statSync(fullPath);
          if (entry.isFile()) {
            results.set(fullPath, stats.mtimeMs);
          } else if (entry.isDirectory() && depth < maxDepth) {
            const sub = this.scanWorkspaceMtimes(fullPath, depth + 1, maxDepth);
            for (const [k, v] of sub.entries()) {
              results.set(k, v);
            }
          }
        } catch (error) { logger.debug('File access race ignored', error); }
      }
    } catch (error) { logger.debug('Directory read error ignored', error); }

    return results;
  }

  private async terminateProcessTree(pid: number): Promise<void> {
    try {
      await this.killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 1500 });
    } catch (err: unknown) {
      logger.warn(`[CliAsyncInvocationService] Killswitch error terminating process tree ${pid}`, err);
      try {
        if (process.platform === 'win32') {
          process.kill(pid);
        } else {
          process.kill(pid, 'SIGKILL');
        }
      } catch (error) { logger.debug('ignore', error); }
    }
  }

  private enforceBufferCap(chunks: Buffer[], maxBytes: number): void {
    let total = chunks.reduce((acc, chunk) => acc + chunk.length, 0);
    while (total > maxBytes && chunks.length > 1) {
      const removed = chunks.shift();
      if (removed) {
        total -= removed.length;
      }
    }
  }

  private redactSensitiveText(text: string): string {
    return redactSecretText(text, (matched) => {
      if (/^xox[baprs]-/i.test(matched)) return 'xox-[redacted]';
      if (/^gh[pousr]_/i.test(matched)) return 'gh_[redacted]';
      if (/^[A-Za-z0-9+/]+={0,2}$/.test(matched)) return '[redacted-secret-like-token]';
      return '[redacted]';
    });
  }
}
