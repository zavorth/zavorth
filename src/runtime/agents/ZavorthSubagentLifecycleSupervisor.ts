import { EventEmitter } from 'node:events';
import {
  createSubagentResultReceipt,
  type SubagentResultReceipt,
} from '../agent/subagents/SubagentResultReceipt.js';
import { createSubagentCapabilityScope } from '../agent/subagents/SubagentCapabilityScope.js';
import { createSubagentBudget } from '../agent/subagents/SubagentBudget.js';
import { createSubagentApprovalBoundary } from '../agent/subagents/SubagentApprovalBoundary.js';
import type { ZavorthProcessKillswitch } from '../../execution/ZavorthProcessKillswitch.js';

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
  readonly killswitch?: ZavorthProcessKillswitch;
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
  private readonly killswitch?: ZavorthProcessKillswitch;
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
    if (!record || this.isTerminalStatus(record.status)) {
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
    if (!record || this.isTerminalStatus(record.status)) {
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
            () => {
              // Swallow handler error to preserve watchdog continuity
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
        this.emit('error', err);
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

  private async terminateSubagentProcess(record: SubagentRecord): Promise<void> {
    const pid = this.resolveSubagentPid(record);
    if (pid && this.killswitch) {
      try {
        await this.killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 500 });
      } catch {
        // Best-effort process tree termination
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
        this.emit('error', err);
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
      } catch {
        // Suppress callback exception to avoid crashing supervisor
      }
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
