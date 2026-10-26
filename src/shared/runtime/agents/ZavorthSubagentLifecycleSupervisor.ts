import { EventEmitter } from 'node:events';
import { exec, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import {
  createSubagentResultReceipt,
  type SubagentResultReceipt,
} from '../../../domain/execution/infrastructure/agent/subagents/SubagentResultReceipt.js';
import { createSubagentCapabilityScope } from '../../../domain/execution/infrastructure/agent/subagents/SubagentCapabilityScope.js';
import { createSubagentBudget } from '../../../domain/execution/infrastructure/agent/subagents/SubagentBudget.js';
import { createSubagentApprovalBoundary } from '../../../domain/execution/infrastructure/agent/subagents/SubagentApprovalBoundary.js';
import type { ZavorthProcessKillswitch } from '../../../domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';
import { logger } from '../../../logger.js';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

/**
 * Maximum number of recent heartbeat payloads retained per subagent record.
 * Older entries are dropped so long-running tasks cannot grow the array forever.
 */
const MAX_RETAINED_HEARTBEATS = 50;

/**
 * Safety bound for the inline parent-chain walk used during pid ownership
 * verification; prevents unbounded walks on corrupted OS parent chains.
 */
const MAX_PARENT_CHAIN_HOPS = 64;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Reports whether a pid is currently a live OS process.
 * EPERM means the process exists but this process lacks permission to signal it.
 */
function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: unknown) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Minimal killswitch contract required by the supervisor, with the optional
 * H5 ownership helpers. When the killswitch exposes `verifyOwnedPid`, the
 * supervisor defers pid ownership verification to it (ownership is anchored
 * to killswitch-registered roots ÔÇö subagent-supplied pids are never trusted);
 * otherwise it performs the same ownership check inline before ever deciding
 * to kill.
 */
export type SupervisedProcessKillswitch = Pick<ZavorthProcessKillswitch, 'terminateProcessTree'> & {
  readonly verifyOwnedPid?: (rootPid: number, candidatePid: number) => Promise<boolean>;
};

/**
 * Supervised execution status for a registered subagent.
 */
export type SubagentExecutionStatus =
  | 'REGISTERED'
  | 'RUNNING'
  | 'STALLED'
  | 'TIMED_OUT'
  | 'KILLED'
  | 'COMPLETED'
  | 'FAILED';

/**
 * Evidentiary partial progress rescued from a subagent that completed, timed out, stalled, or terminated.
 */
export interface RescuedPartialProgress {
  readonly subagentId: string;
  readonly parentId: string;
  readonly status: SubagentExecutionStatus;
  readonly durationMs: number;
  readonly toolCallsCount: number;
  readonly lastStep?: string;
  readonly failureReason?: string;
  readonly artifacts: string[];
  readonly observations: string[];
  readonly receipt: SubagentResultReceipt;
}

/**
 * Operational policy defining lifecycle bounds and thresholds for a subagent.
 */
export interface SubagentLifecyclePolicy {
  readonly subagentId: string;
  readonly parentId: string;
  readonly heartbeatIntervalMs: number;
  readonly silenceThresholdMs: number;
  readonly hardDeadlineMs: number;
  readonly maxMemoryBytes?: number;
  readonly allowedToolCalls?: number;
  readonly pid?: number;
  readonly metadata?: Record<string, unknown>;
}

/**
 * Payload submitted during a subagent heartbeat ping.
 */
export interface SubagentHeartbeatPayload {
  readonly subagentId: string;
  readonly currentStep?: string;
  readonly toolCallsCount: number;
  readonly memoryUsageBytes?: number;
  readonly timestamp: number;
  readonly pid?: number;
  readonly partialArtifacts?: string[];
  readonly partialObservations?: string[];
  readonly customMetadata?: Record<string, unknown>;
}

/**
 * Internal supervised record representing the live state of a subagent.
 */
export interface SubagentRecord {
  readonly policy: SubagentLifecyclePolicy;
  status: SubagentExecutionStatus;
  readonly registeredAt: number;
  startedAt: number | null;
  lastHeartbeatAt: number;
  completedAt: number | null;
  readonly abortController: AbortController;
  readonly heartbeats: SubagentHeartbeatPayload[];
  resultSummary?: string;
  failureReason?: string;
  rescuedProgress?: RescuedPartialProgress;
}

/**
 * Configuration options for ZavorthSubagentLifecycleSupervisor.
 */
export interface SupervisorOptions {
  readonly watchdogIntervalMs?: number;
  readonly autoStartWatchdog?: boolean;
  readonly killswitch?: SupervisedProcessKillswitch;
  readonly onTermination?: (subagentId: string, reason: string) => void | Promise<void>;
  readonly onStatusChange?: (
    subagentId: string,
    oldStatus: SubagentExecutionStatus,
    newStatus: SubagentExecutionStatus,
  ) => void;
}

/**
 * Core interface contract for subagent lifecycle supervision.
 */
export interface ISubagentLifecycleSupervisor {
  registerSubagent(policy: SubagentLifecyclePolicy): void;
  recordHeartbeat(payload: SubagentHeartbeatPayload): void;
  markCompleted(subagentId: string, resultSummary?: string): void;
  markFailed(subagentId: string, error: Error | string): void;
  unregisterSubagent(subagentId: string): void;
  getStatus(subagentId: string): SubagentExecutionStatus;
  checkLiveness(): { stalled: string[]; timedOut: string[] };
  terminateSubagent(subagentId: string, reason: string): Promise<boolean>;
  rescuePartialProgress(subagentId: string): RescuedPartialProgress;
  dispose(): void;
}

/**
 * ZavorthSubagentLifecycleSupervisor manages subagent lifecycles, periodic heartbeats,
 * silence detection, hard deadline enforcement, and graceful/forceful terminations.
 */
export class ZavorthSubagentLifecycleSupervisor
  extends EventEmitter
  implements ISubagentLifecycleSupervisor
{
  private readonly subagents = new Map<string, SubagentRecord>();
  private readonly watchdogIntervalMs: number;
  private readonly killswitch?: SupervisedProcessKillswitch;
  private readonly onTermination?: (subagentId: string, reason: string) => void | Promise<void>;
  private readonly onStatusChange?: (
    subagentId: string,
    oldStatus: SubagentExecutionStatus,
    newStatus: SubagentExecutionStatus,
  ) => void;
  private watchdogTimer: NodeJS.Timeout | null = null;
  private isDisposed = false;

  constructor(options: SupervisorOptions = {}) {
    super();
    this.watchdogIntervalMs = Math.max(10, options.watchdogIntervalMs ?? 1000);
    this.killswitch = options.killswitch;
    this.onTermination = options.onTermination;
    this.onStatusChange = options.onStatusChange;

    if (options.autoStartWatchdog !== false) {
      this.startWatchdog();
    }
  }

  /**
   * Registers a new subagent under lifecycle supervision.
   */
  public registerSubagent(policy: SubagentLifecyclePolicy): void {
    this.assertNotDisposed();

    if (!policy || !policy.subagentId || typeof policy.subagentId !== 'string') {
      throw new Error('Invalid subagent policy: subagentId is required.');
    }

    if (this.subagents.has(policy.subagentId)) {
      throw new Error(`Subagent with ID "${policy.subagentId}" is already registered.`);
    }

    const now = Date.now();
    const abortController = new AbortController();

    const record: SubagentRecord = {
      policy: { ...policy },
      status: 'REGISTERED',
      registeredAt: now,
      startedAt: null,
      lastHeartbeatAt: now,
      completedAt: null,
      abortController,
      heartbeats: [],
    };

    this.subagents.set(policy.subagentId, record);
    this.emit('registered', record);
  }

  /**
   * Explicitly transitions a registered subagent into the RUNNING state.
   */
  public startSubagent(subagentId: string): void {
    this.assertNotDisposed();
    const record = this.getRequiredSubagent(subagentId);

    if (record.status !== 'REGISTERED') {
      return;
    }

    const now = Date.now();
    record.startedAt = now;
    record.lastHeartbeatAt = now;
    this.updateStatus(record, 'RUNNING');
    this.emit('started', record);
  }

  /**
   * Records an incoming heartbeat payload from an active subagent.
   */
  public recordHeartbeat(payload: SubagentHeartbeatPayload): void {
    this.assertNotDisposed();

    if (!payload || !payload.subagentId) {
      throw new Error('Invalid heartbeat payload: subagentId is required.');
    }

    const record = this.subagents.get(payload.subagentId);
    if (!record) {
      throw new Error(`Cannot record heartbeat: subagent "${payload.subagentId}" is not registered.`);
    }

    // Ignore late heartbeats on terminal states
    if (this.isTerminalStatus(record.status)) {
      return;
    }

    const now = payload.timestamp || Date.now();
    record.lastHeartbeatAt = now;
    record.heartbeats.push({ ...payload });
    // Keep only the most recent heartbeats: the array must not grow forever
    // for long-running tasks (rescue reads the latest evidence anyway).
    if (record.heartbeats.length > MAX_RETAINED_HEARTBEATS) {
      record.heartbeats.splice(0, record.heartbeats.length - MAX_RETAINED_HEARTBEATS);
    }

    // Transition REGISTERED or STALLED subagents back to RUNNING
    if (record.status === 'REGISTERED') {
      record.startedAt = record.startedAt ?? now;
      this.updateStatus(record, 'RUNNING');
    } else if (record.status === 'STALLED') {
      this.updateStatus(record, 'RUNNING');
    }

    // Check resource threshold bounds if defined
    if (
      record.policy.allowedToolCalls !== undefined &&
      payload.toolCallsCount > record.policy.allowedToolCalls
    ) {
      this.markFailed(
        payload.subagentId,
        `Allowed tool calls exceeded: ${payload.toolCallsCount} > ${record.policy.allowedToolCalls}`,
      );
      return;
    }

    if (
      record.policy.maxMemoryBytes !== undefined &&
      payload.memoryUsageBytes !== undefined &&
      payload.memoryUsageBytes > record.policy.maxMemoryBytes
    ) {
      this.markFailed(
        payload.subagentId,
        `Memory limit exceeded: ${payload.memoryUsageBytes} > ${record.policy.maxMemoryBytes} bytes`,
      );
      return;
    }

    this.emit('heartbeat', record, payload);
  }

  /**
   * Marks a subagent as successfully completed.
   */
  public markCompleted(subagentId: string, resultSummary?: string): void {
    this.assertNotDisposed();
    const record = this.subagents.get(subagentId);
    if (!record) {
      logger.warn(`[SubagentSupervisor] cannot mark subagent "${subagentId}" completed: not registered.`);
      return;
    }
    if (this.isTerminalStatus(record.status)) {
      // Never silently flip a terminal receipt: the mismatch between the
      // supervisor's terminal status and the runner's completion claim is
      // surfaced loudly instead of misrepresenting success as failure.
      logger.warn(
        `[SubagentSupervisor] cannot mark subagent "${subagentId}" completed: already terminal (${record.status}); preserving terminal receipt.`,
      );
      return;
    }

    record.completedAt = Date.now();
    record.resultSummary = resultSummary;
    this.updateStatus(record, 'COMPLETED');
    this.emit('completed', record);
    this.rescuePartialProgress(subagentId);
  }

  /**
   * Marks a subagent as failed with an error description.
   */
  public markFailed(subagentId: string, error: Error | string): void {
    this.assertNotDisposed();
    const record = this.subagents.get(subagentId);
    if (!record) {
      logger.warn(`[SubagentSupervisor] cannot mark subagent "${subagentId}" failed: not registered.`);
      return;
    }
    if (this.isTerminalStatus(record.status)) {
      logger.warn(
        `[SubagentSupervisor] cannot mark subagent "${subagentId}" failed: already terminal (${record.status}); preserving terminal receipt.`,
      );
      return;
    }

    const message = error instanceof Error ? error.message : String(error);
    record.completedAt = Date.now();
    record.failureReason = message;
    record.abortController.abort(new Error(message));

    this.updateStatus(record, 'FAILED');
    this.emit('failed', record, error);
    void this.terminateSubagentProcess(record);
    this.rescuePartialProgress(subagentId);
  }

  /**
   * Removes a terminal subagent record from the live supervision registry.
   * Active (non-terminal) records are refused: destroying live supervision
   * state would silently stop tracking a task that is still executing.
   */
  public unregisterSubagent(subagentId: string): void {
    this.assertNotDisposed();
    const record = this.subagents.get(subagentId);
    if (!record) {
      logger.warn(`[SubagentSupervisor] cannot unregister subagent "${subagentId}": not registered.`);
      return;
    }
    if (!this.isTerminalStatus(record.status)) {
      logger.warn(
        `[SubagentSupervisor] cannot unregister subagent "${subagentId}": still active (${record.status}); terminate or complete it first.`,
      );
      return;
    }
    this.subagents.delete(subagentId);
  }

  /**
   * Retrieves the current execution status of a subagent.
   */
  public getStatus(subagentId: string): SubagentExecutionStatus {
    const record = this.subagents.get(subagentId);
    if (!record) {
      throw new Error(`Subagent with ID "${subagentId}" is not registered.`);
    }
    return record.status;
  }

  /**
   * Retrieves the complete supervisor record for a subagent.
   */
  public getSubagent(subagentId: string): SubagentRecord | undefined {
    const record = this.subagents.get(subagentId);
    if (!record) {
      return undefined;
    }
    return {
      ...record,
      heartbeats: [...record.heartbeats],
    };
  }

  /**
   * Retrieves the AbortSignal associated with a supervised subagent.
   */
  public getAbortSignal(subagentId: string): AbortSignal | undefined {
    return this.subagents.get(subagentId)?.abortController.signal;
  }

  /**
   * Lists all supervised subagents matching optional filters.
   */
  public listSubagents(filter?: {
    parentId?: string;
    status?: SubagentExecutionStatus;
  }): SubagentRecord[] {
    const result: SubagentRecord[] = [];
    for (const record of this.subagents.values()) {
      if (filter?.parentId && record.policy.parentId !== filter.parentId) {
        continue;
      }
      if (filter?.status && record.status !== filter.status) {
        continue;
      }
      result.push({
        ...record,
        heartbeats: [...record.heartbeats],
      });
    }
    return result;
  }

  /**
   * Evaluates active subagents for silence threshold expiration or hard deadline breaches.
   */
  public checkLiveness(): { stalled: string[]; timedOut: string[] } {
    const now = Date.now();
    const stalled: string[] = [];
    const timedOut: string[] = [];

    for (const record of this.subagents.values()) {
      if (this.isTerminalStatus(record.status)) {
        continue;
      }

      const referenceStartTime = record.startedAt ?? record.registeredAt;
      const totalElapsedMs = now - referenceStartTime;

      // 1. Hard deadline evaluation
      if (record.policy.hardDeadlineMs > 0 && totalElapsedMs >= record.policy.hardDeadlineMs) {
        timedOut.push(record.policy.subagentId);
        record.completedAt = now;
        record.failureReason = `Hard deadline exceeded (${totalElapsedMs}ms >= ${record.policy.hardDeadlineMs}ms)`;
        record.abortController.abort(new Error(record.failureReason));
        this.updateStatus(record, 'TIMED_OUT');
        this.emit('timed_out', record, record.failureReason);
        void this.terminateSubagentProcess(record);
        this.rescuePartialProgress(record.policy.subagentId);

        if (this.onTermination) {
          void Promise.resolve(this.onTermination(record.policy.subagentId, record.failureReason)).catch(
            (err: unknown) => {
              // Keep the watchdog loop alive, but never hide the handler failure.
              logger.warn(
                `[SubagentSupervisor] onTermination handler failed for subagent "${record.policy.subagentId}": ${errorMessage(err)}`,
              );
            },
          );
        }
        continue;
      }

      // 2. Silence threshold evaluation
      const silenceElapsedMs = now - record.lastHeartbeatAt;
      if (
        record.policy.silenceThresholdMs > 0 &&
        silenceElapsedMs >= record.policy.silenceThresholdMs
      ) {
        stalled.push(record.policy.subagentId);
        if (record.status !== 'STALLED') {
          this.updateStatus(record, 'STALLED');
          this.emit('stalled', record, silenceElapsedMs);
        }
      }
    }

    return { stalled, timedOut };
  }

  /**
   * Forces the termination of an active subagent.
   */
  public async terminateSubagent(subagentId: string, reason: string): Promise<boolean> {
    this.assertNotDisposed();
    const record = this.subagents.get(subagentId);
    if (!record) {
      return false;
    }

    if (this.isTerminalStatus(record.status)) {
      return false;
    }

    record.completedAt = Date.now();
    record.failureReason = reason;
    record.abortController.abort(new Error(reason));
    this.updateStatus(record, 'KILLED');
    this.emit('killed', record, reason);
    void this.terminateSubagentProcess(record);
    this.rescuePartialProgress(subagentId);

    if (this.onTermination) {
      try {
        await Promise.resolve(this.onTermination(subagentId, reason));
      } catch (err: unknown) {
        logger.warn(
          `[SubagentSupervisor] onTermination handler failed for subagent "${subagentId}": ${errorMessage(err)}`,
        );
        this.emitErrorIfListened(err);
      }
    }

    return true;
  }

  /**
   * Rescues partial progress and evidentiary receipts from a subagent.
   * Compiles collected artifacts, observations, step progress, and tool calls into
   * a canonical SubagentResultReceipt even if execution stalled or failed.
   */
  public rescuePartialProgress(subagentId: string): RescuedPartialProgress {
    const record = this.getRequiredSubagent(subagentId);

    const startTime = record.startedAt ?? record.registeredAt;
    const endTime = record.completedAt ?? Date.now();
    const durationMs = Math.max(0, endTime - startTime);

    let maxToolCalls = 0;
    let lastStep: string | undefined = undefined;
    const artifactsSet = new Set<string>();
    const observations: string[] = [];

    // Collect evidence from heartbeats
    for (const hb of record.heartbeats) {
      if (typeof hb.toolCallsCount === 'number' && hb.toolCallsCount > maxToolCalls) {
        maxToolCalls = hb.toolCallsCount;
      }
      if (hb.currentStep) {
        lastStep = hb.currentStep;
      }
      if (Array.isArray(hb.partialArtifacts)) {
        for (const artifact of hb.partialArtifacts) {
          const trimmed = String(artifact || '').trim();
          if (trimmed) {
            artifactsSet.add(trimmed);
          }
        }
      }
      if (Array.isArray(hb.partialObservations)) {
        for (const obs of hb.partialObservations) {
          const trimmed = String(obs || '').trim();
          if (trimmed) {
            observations.push(trimmed);
          }
        }
      }
    }

    // Include policy metadata artifacts if provided
    if (Array.isArray(record.policy.metadata?.artifacts)) {
      for (const item of record.policy.metadata.artifacts) {
        const trimmed = String(item || '').trim();
        if (trimmed) {
          artifactsSet.add(trimmed);
        }
      }
    }

    const artifacts = Array.from(artifactsSet).sort();
    const risks: string[] = [];
    if (record.failureReason) {
      risks.push(record.failureReason);
    }
    if (record.status === 'TIMED_OUT') {
      risks.push('hard-deadline-exceeded');
    } else if (record.status === 'STALLED') {
      risks.push('silence-threshold-stalled');
    } else if (record.status === 'KILLED') {
      risks.push('subagent-forcefully-killed');
    }

    let receiptStatus: 'planned' | 'completed' | 'blocked' | 'budget_exceeded' | 'failed' = 'planned';
    if (record.status === 'COMPLETED') {
      receiptStatus = 'completed';
    } else if (record.status === 'STALLED') {
      receiptStatus = 'blocked';
    } else if (record.status === 'TIMED_OUT' || record.status === 'KILLED' || record.status === 'FAILED') {
      receiptStatus = 'failed';
    }

    const scope = createSubagentCapabilityScope({
      roleId: record.policy.subagentId,
      mode: 'tool_limited',
      allowedTools: record.policy.allowedToolCalls ? ['supervised-tools'] : ['read-only'],
      allowedPaths: [],
      requiresApproval: false,
      metadata: {
        parentId: record.policy.parentId,
      },
    });

    const budget = createSubagentBudget({
      maxToolCalls: record.policy.allowedToolCalls ?? 0,
      maxWallClockMs: record.policy.hardDeadlineMs,
      policyTags: ['rescued-subagent-budget'],
    });

    const approvalBoundary = createSubagentApprovalBoundary({
      scope,
      budget,
      risk: record.status === 'COMPLETED' ? 'low' : 'attention',
      approvalReason: `Rescued execution from status ${record.status}`,
    });

    const summary = record.resultSummary ||
      `[Evidentiary Rescue] Subagent "${record.policy.subagentId}" reached status "${record.status}" after ${durationMs}ms with ${maxToolCalls} tool call(s) executed and ${artifacts.length} artifact(s) captured.${record.failureReason ? ` Reason: ${record.failureReason}` : ''}`;

    const receipt = createSubagentResultReceipt({
      id: `receipt:rescue:${record.policy.subagentId}`,
      roleId: record.policy.subagentId,
      status: receiptStatus,
      summary,
      scope,
      budget,
      approvalBoundary,
      artifacts,
      risks,
      policyTags: [
        'subagent-evidentiary-rescue',
        `lifecycle-status:${record.status.toLowerCase()}`,
      ],
      metadata: {
        subagentId: record.policy.subagentId,
        parentId: record.policy.parentId,
        durationMs,
        heartbeatsCount: record.heartbeats.length,
        lastStep: lastStep ?? null,
        toolCallsCount: maxToolCalls,
      },
    });

    const rescued: RescuedPartialProgress = {
      subagentId: record.policy.subagentId,
      parentId: record.policy.parentId,
      status: record.status,
      durationMs,
      toolCallsCount: maxToolCalls,
      ...(lastStep ? { lastStep } : {}),
      ...(record.failureReason ? { failureReason: record.failureReason } : {}),
      artifacts,
      observations,
      receipt,
    };

    record.rescuedProgress = rescued;
    this.emit('rescued', rescued);
    return rescued;
  }

  private resolveSubagentPid(record: SubagentRecord): number | undefined {
    if (typeof record.policy.pid === 'number' && record.policy.pid > 0) {
      return record.policy.pid;
    }
    for (let i = record.heartbeats.length - 1; i >= 0; i--) {
      const hb = record.heartbeats[i];
      if (typeof hb?.pid === 'number' && hb.pid > 0) {
        return hb.pid;
      }
    }
    const metaPid = record.policy.metadata?.pid;
    if (typeof metaPid === 'number' && metaPid > 0) {
      return metaPid;
    }
    return undefined;
  }

  /**
   * Terminates the OS process tree of a subagent ÔÇö but only after the recorded
   * pid has been verified as owned by this process. A pid that cannot be
   * verified (unreachable, unverifiable, or not descended from this process)
   * is NEVER killed: the refusal is warned loudly instead of silently skipped.
   */
  private async terminateSubagentProcess(record: SubagentRecord): Promise<void> {
    const pid = this.resolveSubagentPid(record);
    if (pid === undefined) {
      // In-process subagents (persona dispatches, swarm roles) have no OS pid;
      // there is nothing to terminate at the process level.
      return;
    }
    if (!this.killswitch) {
      logger.warn(
        `[SubagentSupervisor] cannot terminate pid ${pid} for subagent "${record.policy.subagentId}": no killswitch configured.`,
      );
      return;
    }

    const owned = await this.verifyPidOwnership(pid);
    if (owned !== true) {
      logger.warn(
        `[SubagentSupervisor] cannot verify ownership of pid ${pid}; refusing to kill (subagent "${record.policy.subagentId}").`,
      );
      return;
    }

    try {
      await this.killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 500 });
    } catch (err: unknown) {
      // A failed kill-purge must never be hidden.
      logger.warn(
        `[SubagentSupervisor] killswitch failed to terminate pid ${pid} for subagent "${record.policy.subagentId}": ${errorMessage(err)}`,
      );
    }
  }

  /**
   * Verifies that a recorded pid is owned by this process before any kill.
   * Prefers the killswitch's `verifyOwnedPid` helper (H5) when importable;
   * otherwise performs the same ownership check inline.
   */
  private async verifyPidOwnership(pid: number): Promise<boolean> {
    // Universal host-safety guard, before any delegation: never kill this
    // process or its own parent, no matter which source claimed the pid
    // (the killswitch enforces the same invariant ÔÇö this refuses earlier).
    if (pid === process.pid || pid === process.ppid) {
      return false;
    }
    const killswitchVerify = this.killswitch?.verifyOwnedPid;
    if (typeof killswitchVerify === 'function') {
      try {
        // H5: verifyOwnedPid(rootPid, candidatePid) anchors ownership to
        // killswitch-registered roots; a pid is ours to kill only when the
        // killswitch itself registered it (or it belongs to a tracked tree).
        return (await killswitchVerify(pid, pid)) === true;
      } catch (err: unknown) {
        logger.warn(
          `[SubagentSupervisor] killswitch verifyOwnedPid threw for pid ${pid}: ${errorMessage(err)}`,
        );
        return false;
      }
    }
    return this.walkOwnsPidInline(pid);
  }

  /**
   * Inline ownership check (H5 fallback for killswitches without
   * verifyOwnedPid): a recorded pid may only be killed when its parent chain
   * demonstrably descends from this process (the walk passes through
   * process.pid). Pids that are unreachable, unreadable, or foreign (the walk
   * reaches the OS root without passing through process.pid) are refused ÔÇö
   * remote pid claims never kill.
   */
  private async walkOwnsPidInline(pid: number): Promise<boolean> {
    if (!isPidAlive(pid)) {
      return false; // Unreachable pid: ownership cannot be verified.
    }

    let currentPid: number | undefined = pid;
    for (
      let hop = 0;
      hop < MAX_PARENT_CHAIN_HOPS && typeof currentPid === 'number' && currentPid > 1;
      hop++
    ) {
      if (currentPid === process.pid) {
        return true; // Owned: the pid descends from this process.
      }
      currentPid = await this.readParentPid(currentPid);
    }
    // Reached the OS root (or an unverifiable hop) without passing through
    // this process: the pid is not ours to kill.
    return false;
  }

  private async readParentPid(pid: number): Promise<number | undefined> {
    if (process.platform === 'win32') {
      return this.readWindowsParentPid(pid);
    }
    return this.readUnixParentPid(pid);
  }

  private async readUnixParentPid(pid: number): Promise<number | undefined> {
    try {
      const status = await readFile(`/proc/${pid}/status`, 'utf8');
      const match = /^PPid:\s+(\d+)$/m.exec(status);
      if (match?.[1]) {
        const parsed = Number(match[1]);
        return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
      }
      return undefined;
    } catch {
      // /proc is unavailable (e.g. macOS): fall back to ps before giving up.
      try {
        const { stdout } = await execFileAsync('ps', ['-o', 'ppid=', '-p', String(pid)]);
        const parsed = Number(stdout.trim());
        return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
      } catch (err: unknown) {
        logger.warn(`[SubagentSupervisor] parent lookup failed for pid ${pid}: ${errorMessage(err)}`);
        return undefined;
      }
    }
  }

  private async readWindowsParentPid(pid: number): Promise<number | undefined> {
    try {
      const { stdout } = await execAsync(`wmic process where processid=${pid} get parentprocessid /format:csv`, {
        windowsHide: true,
      });
      const lines = stdout.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const csvTail = lines[lines.length - 1]?.split(',').pop();
      const parsed = Number(csvTail);
      return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
    } catch {
      // WMIC is deprecated/absent on modern Windows: fall back to PowerShell.
      try {
        const { stdout } = await execAsync(
          `powershell -NoProfile -Command "(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').ParentProcessId"`,
          { windowsHide: true },
        );
        const parsed = Number(stdout.trim());
        return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
      } catch (err: unknown) {
        logger.warn(`[SubagentSupervisor] parent lookup failed for pid ${pid}: ${errorMessage(err)}`);
        return undefined;
      }
    }
  }

  /**
   * Starts the background watchdog timer.
   */
  public startWatchdog(): void {
    if (this.watchdogTimer !== null || this.isDisposed) {
      return;
    }

    this.watchdogTimer = setInterval(() => {
      try {
        this.checkLiveness();
      } catch (err: unknown) {
        logger.warn(`[SubagentSupervisor] watchdog liveness check failed: ${errorMessage(err)}`);
        this.emitErrorIfListened(err);
      }
    }, this.watchdogIntervalMs);

    if (typeof this.watchdogTimer.unref === 'function') {
      this.watchdogTimer.unref();
    }
  }

  /**
   * Stops the background watchdog timer.
   */
  public stopWatchdog(): void {
    if (this.watchdogTimer !== null) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  /**
   * Checks whether the watchdog timer is currently active.
   */
  public isWatchdogRunning(): boolean {
    return this.watchdogTimer !== null;
  }

  /**
   * Disposes the supervisor, cancels all active subagents, and clears timers.
   */
  public dispose(): void {
    if (this.isDisposed) {
      return;
    }

    this.isDisposed = true;
    this.stopWatchdog();

    for (const record of this.subagents.values()) {
      if (!this.isTerminalStatus(record.status)) {
        record.abortController.abort(new Error('Supervisor disposed.'));
        record.status = 'KILLED';
        record.completedAt = Date.now();
        record.failureReason = 'Supervisor disposed.';
      }
    }

    this.removeAllListeners();
  }

  private updateStatus(record: SubagentRecord, newStatus: SubagentExecutionStatus): void {
    const oldStatus = record.status;
    if (oldStatus === newStatus) {
      return;
    }

    record.status = newStatus;
    this.emit('status_change', record.policy.subagentId, oldStatus, newStatus);

    if (this.onStatusChange) {
      try {
        this.onStatusChange(record.policy.subagentId, oldStatus, newStatus);
      } catch (err: unknown) {
        // Keep supervision alive, but never hide the observer failure.
        logger.warn(
          `[SubagentSupervisor] onStatusChange handler failed for subagent "${record.policy.subagentId}": ${errorMessage(err)}`,
        );
      }
    }
  }

  /**
   * Emits an 'error' event only when someone actually listens. Node's
   * EventEmitter throws on unlistened 'error' emissions; supervision failures
   * are already recorded through logger.warn, so a missing subscriber must
   * never crash the host process.
   */
  private emitErrorIfListened(err: unknown): void {
    if (this.listenerCount('error') > 0) {
      this.emit('error', err);
    }
  }

  private isTerminalStatus(status: SubagentExecutionStatus): boolean {
    return (
      status === 'COMPLETED' ||
      status === 'FAILED' ||
      status === 'TIMED_OUT' ||
      status === 'KILLED'
    );
  }

  private getRequiredSubagent(subagentId: string): SubagentRecord {
    const record = this.subagents.get(subagentId);
    if (!record) {
      throw new Error(`Subagent with ID "${subagentId}" is not registered.`);
    }
    return record;
  }

  private assertNotDisposed(): void {
    if (this.isDisposed) {
      throw new Error('ZavorthSubagentLifecycleSupervisor has been disposed.');
    }
  }
}
