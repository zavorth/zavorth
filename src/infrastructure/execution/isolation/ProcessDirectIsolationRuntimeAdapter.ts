import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import type {
  IIsolationRuntimeAdapter,
  IsolatedExecutionInput,
  IsolationHandle,
} from '../../../domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from '../../../domain/execution/isolation/IsolationMountSpec.js';
import {
  ISOLATION_OUTPUT_CAP_CHARS,
  type IsolatedExecutionReceipt,
} from '../../../domain/execution/isolation/IsolatedExecutionReceipt.js';
import {
  createActivityEvidence,
  recordOutputChunk,
  type PhysicalActivityEvidence,
} from '../../../domain/execution/budget/PhysicalActivityProbe.js';
import { logger } from '../../../logger.js';

const TIMEOUT_ESCALATION_GRACE_MS = 1_000;
const TEARDOWN_SAFETY_NET_MS = 10_000;

let handleSequence = 0;

/**
 * ProcessDirectIsolationRuntimeAdapter (Phase P1.d) — the local-first
 * runtime. 'process-direct' runs directly on the host with no additional
 * sandbox boundary: prepare is logical (instant), execution is a real
 * child process with capped output capture, a SIGTERM -> SIGKILL timeout
 * ladder, and live child tracking so a manager teardown (graceful or
 * forced) never leaves a runaway process behind. cpuTimeMs and
 * memoryPeakBytes are null here — they are not portably measurable for a
 * plain child process; the receipt stays honest.
 */
export interface ProcessDirectIsolationRuntime {
  readonly now?: () => Date;
  /** Invoked when the activity-driven idle ladder fires. */
  readonly onStall?: (detail: {
    readonly handleId: string;
    readonly idleTimeoutMs: number;
    readonly evidence?: PhysicalActivityEvidence;
  }) => void;
}

export class ProcessDirectIsolationRuntimeAdapter implements IIsolationRuntimeAdapter {
  public readonly kind = 'process-direct' as const;

  private readonly now: () => Date;
  private readonly onStall: ProcessDirectIsolationRuntime['onStall'];
  private readonly children = new Map<string, ChildProcess>();
  private readonly evidenceByHandle = new Map<string, PhysicalActivityEvidence>();

  constructor(runtime: ProcessDirectIsolationRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
    this.onStall = runtime.onStall;
  }

  public async isAvailable(): Promise<boolean> {
    return true;
  }

  public async prepare(spec: IsolationMountSpec): Promise<IsolationHandle> {
    const preparedAt = this.now().toISOString();
    const sequence = (handleSequence += 1);
    const digest = createHash('sha256')
      .update(`${spec.requiredKind}::${preparedAt}::${sequence}::${spec.workspaceRoot ?? ''}`)
      .digest('hex')
      .slice(0, 12);
    return {
      handleId: `iso-process-direct-${preparedAt.replace(/[:.]/g, '-')}-${digest}`,
      kind: this.kind,
      preparedAt,
      metadata: {
        networkMode: spec.networkMode,
        workspaceRoot: spec.workspaceRoot ?? '',
        boundary: 'none (local-first direct execution)',
      },
    };
  }

  public async execute(handle: IsolationHandle, invocation: IsolatedExecutionInput): Promise<IsolatedExecutionReceipt> {
    const command = String(invocation.command || '').trim();
    if (!command) {
      throw new Error('process-direct execution requires a command');
    }
    const startedAt = Date.now();

    return await new Promise<IsolatedExecutionReceipt>((resolve) => {
      let stdout = '';
      let stderr = '';
      let stdoutCapped = false;
      let stderrCapped = false;
      let settled = false;
      let killEscalationTimer: ReturnType<typeof setTimeout> | undefined;
      let idleTimer: ReturnType<typeof setTimeout> | undefined;
      const idleMs = invocation.idleTimeoutMs ?? null;
      let evidence = createActivityEvidence();
      this.evidenceByHandle.set(handle.handleId, evidence);

      const child = spawn(command, [...(invocation.args ?? [])], {
        cwd: invocation.cwd ?? undefined,
        env: invocation.env ? { ...invocation.env } : process.env,
        shell: false,
        windowsHide: true,
      });
      this.children.set(handle.handleId, child);

      // Activity-driven stall ladder: the timer RESETS on
      // every output chunk — only SILENCE escalates to the hard kill. A
      // process that keeps producing output runs until it concludes.
      const armIdleTimer = () => {
        if (idleMs === null) {
          return;
        }
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          this.onStall?.({ handleId: handle.handleId, idleTimeoutMs: idleMs, evidence });
          try {
            child.kill('SIGTERM');
          } catch {
            finish(null, 'SIGTERM');
            return;
          }
          killEscalationTimer = setTimeout(() => {
            try {
              child.kill('SIGKILL');
            } catch (error) { logger.debug('already gone; the close event settles the receipt', error); }
          }, TIMEOUT_ESCALATION_GRACE_MS);
        }, idleMs);
      };
      armIdleTimer();

      const cap = (current: string, chunk: Buffer): { text: string; capped: boolean } => {
        if (current.length >= ISOLATION_OUTPUT_CAP_CHARS) {
          return { text: current, capped: true };
        }
        const merged = current + chunk.toString('utf8');
        if (merged.length > ISOLATION_OUTPUT_CAP_CHARS) {
          return { text: `${merged.slice(0, ISOLATION_OUTPUT_CAP_CHARS)}…(truncated)`, capped: true };
        }
        return { text: merged, capped: false };
      };

      child.stdout?.on('data', (chunk: Buffer) => {
        const next = cap(stdout, chunk);
        stdout = next.text;
        stdoutCapped = next.capped;
        evidence = recordOutputChunk(evidence, chunk.length, this.now().getTime());
        this.evidenceByHandle.set(handle.handleId, evidence);
        armIdleTimer();
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        const next = cap(stderr, chunk);
        stderr = next.text;
        stderrCapped = next.capped;
        evidence = recordOutputChunk(evidence, chunk.length, this.now().getTime());
        this.evidenceByHandle.set(handle.handleId, evidence);
        armIdleTimer();
      });

      const finish = (exitCode: number | null, terminatedBySignal: string | null) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeoutTimer);
        clearTimeout(killEscalationTimer);
        clearTimeout(idleTimer);
        this.children.delete(handle.handleId);
        this.evidenceByHandle.delete(handle.handleId);
        if (stdoutCapped && !stdout.endsWith('…(truncated)')) {
          stdout = `${stdout.slice(0, ISOLATION_OUTPUT_CAP_CHARS)}…(truncated)`;
        }
        if (stderrCapped && !stderr.endsWith('…(truncated)')) {
          stderr = `${stderr.slice(0, ISOLATION_OUTPUT_CAP_CHARS)}…(truncated)`;
        }
        resolve({
          exitCode,
          durationMs: Math.max(0, Date.now() - startedAt),
          cpuTimeMs: null,
          memoryPeakBytes: null,
          stdoutCapped: stdout,
          stderrCapped: stderr,
          sha256Artifacts: [],
          terminatedBySignal,
        });
      };

      child.once('close', (code, signal) => finish(code, signal ? String(signal) : null));
      child.once('error', (error: unknown) => {
        stderr = `${stderr}\nspawn failed: ${error instanceof Error ? error.message : String(error)}`.trim();
        finish(null, null);
      });

      const totalCapMs = invocation.timeoutMs ?? null;
      const timeoutTimer =
        totalCapMs === null
          ? undefined
          : setTimeout(() => {
              try {
                child.kill('SIGTERM');
              } catch {
                finish(null, 'SIGTERM');
                return;
              }
              killEscalationTimer = setTimeout(() => {
                try {
                  child.kill('SIGKILL');
                } catch (error) { logger.debug('already gone; the close event settles the receipt', error); }
              }, TIMEOUT_ESCALATION_GRACE_MS);
            }, totalCapMs);

      if (invocation.stdin != null) {
        try {
          child.stdin?.write(invocation.stdin);
          child.stdin?.end();
        } catch (error) { logger.debug('child already gone; error handler settles the receipt', error); }
      }
    });
  }

  public async teardown(handle: IsolationHandle, force?: boolean): Promise<void> {
    const child = this.children.get(handle.handleId);
    if (!child) {
      return;
    }
    return await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(safetyTimer);
        this.children.delete(handle.handleId);
        this.evidenceByHandle.delete(handle.handleId);
        resolve();
      };
      child.once('close', done);
      const safetyTimer = setTimeout(done, TEARDOWN_SAFETY_NET_MS);
      try {
        child.kill(force === true ? 'SIGKILL' : 'SIGTERM');
      } catch {
        done();
      }
    });
  }

  /** Read black-box physical activity evidence for a live handle (if any). */
  public getActivityEvidence(handleId: string): PhysicalActivityEvidence | null {
    return this.evidenceByHandle.get(String(handleId || '').trim()) ?? null;
  }
}
