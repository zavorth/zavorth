import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import type { IsolationPlaneKind } from '../../../domain/execution/isolation/IsolationPlaneKind.js';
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

/** The last non-empty line of a captured stream — the tick's tail. */
function lastMeaningfulLine(text: string): string {
  const lines = text.split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index].trim();
    if (line) {
      return line;
    }
  }
  return '';
}

/** The concrete child-process launch an engine produces for one execution. */
export interface SpawnedEngineCommand {
  readonly command: string;
  readonly args?: readonly string[];
  readonly cwd?: string | null;
  readonly env?: Readonly<Record<string, string>> | null;
  readonly shell?: boolean;
}

/**
 * ChildProcessIsolationAdapterBase — the shared mechanics every
 * CLI-backed isolation engine inherits: capped output capture, the
 * activity-driven idle ladder (P7.b — the timer RESETS on every chunk, only
 * SILENCE escalates SIGTERM -> SIGKILL), an optional absolute wall-clock
 * ladder, live-children tracking for orphan-proof teardown, and the
 * deterministic receipt.
 *
 * Engines declare WHAT to launch (buildSpawn) and HOW to probe/clean up;
 * the base owns HOW it runs and dies. A new isolation technology is a new
 * subclass — never a core change.
 */
export abstract class ChildProcessIsolationAdapterBase implements IIsolationRuntimeAdapter {
  public abstract readonly kind: IsolationPlaneKind;
  protected readonly children = new Map<string, ChildProcess>();
  private readonly evidenceByHandle = new Map<string, PhysicalActivityEvidence>();

  public abstract isAvailable(): Promise<boolean>;
  public abstract prepare(spec: IsolationMountSpec): Promise<IsolationHandle>;
  /** The engine-specific launch for one execution (null = nothing runnable). */
  protected abstract buildSpawn(
    handle: IsolationHandle,
    invocation: IsolatedExecutionInput,
  ): SpawnedEngineCommand | null;
  /**
   * The idle-stall hook: the ladder fired because the process went
   * silent. The current black-box activity evidence travels with it.
   */
  protected abstract handleIdleStall(
    handle: IsolationHandle,
    idleTimeoutMs: number,
    evidence: PhysicalActivityEvidence,
  ): void;

  /**
   * The output-activity hook: fired for every physical chunk so the
   * delegation streaming plane can publish throttled ticks. Default is a
   * no-op — adapters opt in through their runtime ports.
   */
  protected onOutputChunk(
    _handle: IsolationHandle,
    _stream: 'stdout' | 'stderr',
    _chunkBytes: number,
    _tail: string,
  ): void {
    // no-op by default; streaming adapters override
  }

  /** Read black-box physical activity evidence for a live handle (if any). */
  public getActivityEvidence(handleId: string): PhysicalActivityEvidence | null {
    return this.evidenceByHandle.get(String(handleId || '').trim()) ?? null;
  }

  public async execute(
    handle: IsolationHandle,
    invocation: IsolatedExecutionInput,
  ): Promise<IsolatedExecutionReceipt> {
    const spawnSpec = this.buildSpawn(handle, invocation);
    if (!spawnSpec || !spawnSpec.command.trim()) {
      throw new Error(`[${this.kind}] execution produced no runnable command; fail-closed`);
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

      const child = this.launch(spawnSpec);
      this.children.set(handle.handleId, child);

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

      const escalateKill = () => {
        killEscalationTimer = setTimeout(() => {
          try {
            child.kill('SIGKILL');
          } catch (error) { logger.debug('already gone; the close event settles the receipt', error); }
        }, TIMEOUT_ESCALATION_GRACE_MS);
      };

      const armIdleTimer = () => {
        if (idleMs === null) {
          return;
        }
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          this.handleIdleStall(handle, idleMs, evidence);
          try {
            child.kill('SIGTERM');
          } catch {
            finish(null, 'SIGTERM');
            return;
          }
          escalateKill();
        }, idleMs);
      };

      const finish = (exitCode: number | null, terminatedBySignal: string | null) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(totalTimer);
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

      child.stdout?.on('data', (chunk: Buffer) => {
        const next = cap(stdout, chunk);
        stdout = next.text;
        stdoutCapped = next.capped;
        evidence = recordOutputChunk(evidence, chunk.length, Date.now());
        this.evidenceByHandle.set(handle.handleId, evidence);
        armIdleTimer();
        this.onOutputChunk(handle, 'stdout', chunk.length, lastMeaningfulLine(stdout));
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        const next = cap(stderr, chunk);
        stderr = next.text;
        stderrCapped = next.capped;
        evidence = recordOutputChunk(evidence, chunk.length, Date.now());
        this.evidenceByHandle.set(handle.handleId, evidence);
        armIdleTimer();
        this.onOutputChunk(handle, 'stderr', chunk.length, lastMeaningfulLine(stderr));
      });

      const totalCapMs = invocation.timeoutMs ?? null;
      const totalTimer =
        totalCapMs === null
          ? undefined
          : setTimeout(() => {
              try {
                child.kill('SIGTERM');
              } catch {
                finish(null, 'SIGTERM');
                return;
              }
              escalateKill();
            }, totalCapMs);

      armIdleTimer();

      if (invocation.stdin != null) {
        try {
          child.stdin?.write(invocation.stdin);
          child.stdin?.end();
        } catch (error) { logger.debug('child already gone; the error handler settles the receipt', error); }
      }
    });
  }

  /**
   * Shared teardown — every live child for this handle is killed (SIGTERM, or
   * SIGKILL when force) and awaited, bounded by a safety net so the teardown
   * promise NEVER hangs. Engines with external resources (containers,
   * volumes) override this and call super for the child part.
   */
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

  /** The launch seam: subclasses may redirect the spawn (hermetic tests, remote runners). */
  protected launch(spawnSpec: SpawnedEngineCommand): ChildProcess {
    return spawn(spawnSpec.command, [...(spawnSpec.args ?? [])], {
      cwd: spawnSpec.cwd ?? undefined,
      env: spawnSpec.env ? { ...spawnSpec.env } : process.env,
      shell: spawnSpec.shell === true,
      windowsHide: true,
    });
  }
}
