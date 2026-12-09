import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import type { ScheduledTask } from '../../../../../shared/infrastructure/storage/SchedulerRepository.js';
import type { ZavorthAutomationDeliveryService } from '../../../infrastructure/scheduler/ZavorthAutomationDeliveryService.js';
import type {
  SchedulerDispatchResult,
  SchedulerProofLedger,
  SchedulerRunCompletionInput,
  SchedulerRunRecorder,
  SchedulerTaskRuntimeDescriptor,
} from './SchedulerContracts.js';
import type {
  ZavorthScheduledTaskDeliveryStatus,
  ZavorthScheduledTaskRunRecord,
} from '../../../../../contracts/scheduler/ZavorthScheduledTaskContract.js';
import { logger } from '../../../../../logger.js';
import { tService } from '../../../../../i18n/services.js';
import { SystemPowerWakeLockService } from '../../../infrastructure/system/SystemPowerWakeLockService.js';
import { ScheduledRunDeliveryDispatcher } from '../../../infrastructure/scheduler/ScheduledRunDeliveryDispatcher.js';
import { extractErrorMessage } from './SchedulerComputation.js';
import { SchedulerRunTimeoutError } from './SchedulerErrors.js';
import { getHandoffStateSynthesizer } from './HandoffStateSynthesizerService.js';

/** The narrow slice of the delivery service the run paths actually use. */
export type SchedulerRunDelivery = Pick<ZavorthAutomationDeliveryService, 'deliver'>
  & Partial<Pick<ZavorthAutomationDeliveryService, 'recordSystemNotice'>>;

/**
 * Shared, mutable concurrency state. The engine owns one instance and hands
 * the same object to every run so slot accounting stays observable by drain().
 */
export type SchedulerRunSlots = {
  runningCount: number;
  runningTaskIds: Set<string>;
};

/**
 * Everything a run needs that lives outside this module. The engine passes its
 * own bound methods in, so no collaborator reaches back into SchedulerService.
 */
export type SchedulerRunExecutorPorts = {
  repo: {
    updateLastRun(taskId: string, patch: Record<string, unknown>): void;
    updateStatus(taskId: string, status: string, reason?: string | null): void;
  };
  runRecorder: SchedulerRunRecorder | null;
  deliveryService: SchedulerRunDelivery | null;
  proofLedger: SchedulerProofLedger | null;
  resolveDispatcher(task: ScheduledTask): ((command: string, userId: string, task?: ScheduledTask) => Promise<SchedulerDispatchResult | void>) | null;
  evaluateRunGate(task: ScheduledTask): { blocked: false } | { blocked: true; reason: string };
  appendBrakeReceipt(input: {
    runId: string | null;
    title: string;
    summary: string;
    status: 'ok' | 'failed';
    riskLevel: 'none' | 'low' | 'medium' | 'high' | 'critical';
    metadata?: Record<string, unknown>;
  }): void;
  describeTaskRuntime(task: ScheduledTask): SchedulerTaskRuntimeDescriptor;
  notifyChanged(): void;
};

/** Immutable facts every run needs, resolved by the engine before dispatch. */
export type SchedulerRunFacts = {
  now: Date;
  nextRun: string | null;
  currentRunCount: number;
  telegramChannel: string;
};

/**
 * Rejects with SchedulerRunTimeoutError when the promise outlives its budget.
 * The timer is unref'd so a pending timeout never holds the process open.
 */
export function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new SchedulerRunTimeoutError(timeoutMs));
    }, timeoutMs);
    timer.unref?.();
    promise
      .then(resolve)
      .catch(reject)
      .finally(() => {
        if (timer) {
          clearTimeout(timer);
        }
      });
  });
}

/**
 * Run-record delivery outcome. Dispatcher-owned channel replies count as
 * delivered; a delivery service envelope counts as delivered once the
 * summary exists; anything else is skipped.
 */
export function resolveDeliveryStatus(
  task: ScheduledTask,
  summary: string | null,
  deliveryService: SchedulerRunDelivery | null,
  telegramChannel: string,
): ZavorthScheduledTaskDeliveryStatus {
  const delivery = String(task.delivery || '').trim().toLowerCase();
  if (!delivery) {
    return 'skipped';
  }
  if (delivery === telegramChannel) {
    return 'delivered';
  }
  if (!deliveryService) {
    return 'skipped';
  }
  return summary === null ? 'skipped' : 'delivered';
}

/**
 * Performs the outbound webhook POST for webhook-configured tasks and
 * folds the outcome back into the run's delivery status. Non-webhook
 * deliveries keep the status resolved by the delivery machinery.
 */
export async function deliverRunWebhook(
  task: ScheduledTask,
  runRecord: Parameters<typeof ScheduledRunDeliveryDispatcher.dispatchWebhook>[0]
    & Partial<Pick<ZavorthScheduledTaskRunRecord, 'deliveryStatus'>>,
): Promise<ZavorthScheduledTaskDeliveryStatus> {
  const delivery = String(task.delivery || '').trim().toLowerCase();
  const webhookUrl = String(task.delivery_target || '').trim();
  if (delivery !== 'webhook' || !/^https?:\/\//i.test(webhookUrl)) {
    return runRecord.deliveryStatus ?? 'skipped';
  }
  const delivered = await ScheduledRunDeliveryDispatcher.dispatchWebhook(runRecord, webhookUrl);
  return delivered ? 'delivered' : 'failed';
}

function completeRecordedRun(
  runRecorder: SchedulerRunRecorder | null,
  runId: string | null,
  completion: SchedulerRunCompletionInput,
): void {
  if (!runId || !runRecorder) {
    return;
  }
  runRecorder.completeRun(runId, completion);
}

function beginRunSlots(slots: SchedulerRunSlots, task: ScheduledTask): void {
  slots.runningCount += 1;
  slots.runningTaskIds.add(task.id);
}

function endRunSlots(slots: SchedulerRunSlots, task: ScheduledTask): void {
  slots.runningCount = Math.max(0, slots.runningCount - 1);
  slots.runningTaskIds.delete(task.id);
}

function buildSuccessRunRecord(input: {
  runId: string | null;
  taskId: string;
  startedAtMs: number;
  completedAt: string;
  durationMs: number;
  sessionId: string | null;
  deliveryStatus: ZavorthScheduledTaskDeliveryStatus;
  output: string | null;
}): ZavorthScheduledTaskRunRecord {
  return {
    id: input.runId ?? `run_pending_${input.taskId}`,
    taskId: input.taskId,
    status: 'success',
    startedAt: new Date(input.startedAtMs).toISOString(),
    completedAt: input.completedAt,
    durationMs: input.durationMs,
    sessionId: input.sessionId,
    deliveryStatus: input.deliveryStatus,
    retryAttempt: 0,
    output: input.output,
    error: null,
  };
}

/**
 * Dispatches one task on the scheduled tick under its budget, then records the
 * outcome: delivery, last-run bookkeeping, and the failure breaker that
 * auto-pauses a task after consecutive failures.
 */
const execAsync = promisify(exec);

/**
 * Runs an optional lightweight pre-check command before invoking the LLM.
 * Returns `false` (skip LLM turn) if the command exits non-zero or produces empty stdout.
 */
export async function evaluateSchedulePreCheck(
  preCheckCommand: string | null | undefined,
  timeoutMs = 15_000,
): Promise<{ readonly shouldRun: boolean; readonly reason: string }> {
  const trimmed = typeof preCheckCommand === 'string' ? preCheckCommand.trim() : '';
  if (!trimmed) {
    return { shouldRun: true, reason: 'no_precheck' };
  }
  try {
    const { stdout } = await execAsync(trimmed, {
      timeout: Math.max(1_000, Math.min(60_000, timeoutMs)),
      windowsHide: true,
    });
    if (!stdout.trim()) {
      return { shouldRun: false, reason: 'precheck_empty_output' };
    }
    return { shouldRun: true, reason: 'precheck_passed' };
  } catch {
    return { shouldRun: false, reason: 'precheck_nonzero_exit' };
  }
}

export async function executeScheduledTickRun(
  ports: SchedulerRunExecutorPorts,
  slots: SchedulerRunSlots,
  task: ScheduledTask,
  facts: SchedulerRunFacts,
): Promise<void> {
  const runtime = ports.describeTaskRuntime(task);
  const preCheck = await evaluateSchedulePreCheck(runtime.guardrails.preCheckCommand);
  if (!preCheck.shouldRun) {
    return;
  }
  const dispatcher = ports.resolveDispatcher(task)!;
  const runId = ports.runRecorder?.recordRunStart({
    taskId: task.id,
    startedAt: facts.now.toISOString(),
  }) ?? null;
  const startedAtMs = Date.now();
  const wakeLock = SystemPowerWakeLockService.acquireLock(
    `Scheduled task: ${String(task.intent_text || task.command || task.id).slice(0, 80)}`,
  );
  beginRunSlots(slots, task);

  try {
    const result = await runWithTimeout(
      dispatcher(task.command, task.created_by || 'system', task),
      runtime.budget.maxRuntimeMs,
    );
    const summary = result && typeof result === 'object' ? result.summary : null;
    const sessionId = result && typeof result === 'object' ? (result.sessionId ?? null) : null;
    const output = String(summary || '').trim() || null;
    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - startedAtMs;
    let deliveryStatus = resolveDeliveryStatus(task, output, ports.deliveryService, facts.telegramChannel);
    if (task.delivery && task.delivery !== facts.telegramChannel && ports.deliveryService) {
      ports.deliveryService.deliver(task, summary);
    }
    deliveryStatus = await deliverRunWebhook(task, buildSuccessRunRecord({
      runId,
      taskId: task.id,
      startedAtMs,
      completedAt,
      durationMs,
      sessionId,
      deliveryStatus,
      output,
    }));
    completeRecordedRun(ports.runRecorder, runId, {
      status: 'success',
      completedAt,
      durationMs,
      sessionId,
      deliveryStatus,
      output,
      error: null,
    });
    const handoff = getHandoffStateSynthesizer().synthesize({
      taskId: task.id,
      command: task.command,
      lastOutput: output,
      lastStatus: 'completed',
      sessionId,
      activeMandate: task.intent_text || task.command,
    });
    ports.repo.updateLastRun(task.id, {
      handoffTransition: handoff.transitionSummary,
      lastRun: facts.now.toISOString(),
      nextRun: facts.nextRun,
      lastStatus: 'completed',
      lastError: null,
      lastResult: String(summary || '').trim() || null,
      runCount: facts.currentRunCount,
      failureCount: Number(task.failure_count || 0),
      lastFailureAt: null,
      consecutiveFailures: 0,
    });
  } catch (error: unknown) {
    const consecutiveFailures = Number(task.consecutive_failures || 0) + 1;
    const shouldAutoPause = consecutiveFailures >= runtime.guardrails.autoPauseAfterConsecutiveFailures;
    const runError = error instanceof Error ? error : new Error(String(error));
    const runStatus = error instanceof SchedulerRunTimeoutError ? 'timed_out' : 'failed';
    completeRecordedRun(ports.runRecorder, runId, {
      status: runStatus,
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAtMs,
      sessionId: null,
      deliveryStatus: 'skipped',
      output: null,
      error: runError.message,
    });
    ports.appendBrakeReceipt({
      runId,
      title: 'Scheduled run dead-lettered',
      summary: `Run for task ${task.id} ended ${runStatus}: ${runError.message}`,
      status: 'failed',
      riskLevel: 'low',
      metadata: { taskId: task.id, brake: 'dead-letter', runStatus, error: runError.message },
    });
    ports.repo.updateLastRun(task.id, {
      lastRun: facts.now.toISOString(),
      nextRun: facts.nextRun,
      lastStatus: 'failed',
      lastError: extractErrorMessage(error),
      lastResult: null,
      runCount: facts.currentRunCount,
      failureCount: Number(task.failure_count || 0) + 1,
      lastFailureAt: facts.now.toISOString(),
      consecutiveFailures,
    });
    if (shouldAutoPause) {
      const pausedReason = `auto-paused after ${runtime.guardrails.autoPauseAfterConsecutiveFailures} consecutive failures`;
      ports.repo.updateStatus(task.id, 'paused', pausedReason);
      ports.deliveryService?.recordSystemNotice?.({
        taskId: task.id,
        prompt: task.intent_text || task.command,
        summary: tService('scheduler_runtime.auto_paused', {
          reason: pausedReason,
          error: extractErrorMessage(error),
        }),
      });
      ports.appendBrakeReceipt({
        runId,
        title: 'Scheduled task auto-paused by the failure breaker',
        summary: `Task ${task.id} ${pausedReason}; last error: ${extractErrorMessage(error)}`,
        status: 'failed',
        riskLevel: 'medium',
        metadata: {
          taskId: task.id,
          brake: 'breaker',
          consecutiveFailures,
          threshold: runtime.guardrails.autoPauseAfterConsecutiveFailures,
        },
      });
    }
    logger.error(tService('scheduler_runtime.trigger_failed', { id: task.id }), error);
  } finally {
    SystemPowerWakeLockService.releaseLock(wakeLock.id);
    endRunSlots(slots, task);
  }
}

export type SchedulerManualTriggerOutcome = {
  ok: boolean;
  message: string;
  runId: string | null;
  sessionId: string | null;
  dryRun?: boolean;
};

/**
 * Dispatches one task on an operator-requested run. Same budget, timeout and
 * delivery rules as the tick, but the engine reports the outcome back to the
 * caller and never touches the failure breaker or last-run bookkeeping.
 */
export async function executeManualRun(
  ports: SchedulerRunExecutorPorts,
  slots: SchedulerRunSlots,
  task: ScheduledTask,
  telegramChannel: string,
): Promise<SchedulerManualTriggerOutcome> {
  const runtime = ports.describeTaskRuntime(task);
  const dispatcher = ports.resolveDispatcher(task)!;
  const runId = ports.runRecorder?.recordRunStart({
    taskId: task.id,
    startedAt: new Date().toISOString(),
  }) ?? null;
  const startedAtMs = Date.now();
  const wakeLock = SystemPowerWakeLockService.acquireLock(
    `Scheduled task: ${String(task.intent_text || task.command || task.id).slice(0, 80)}`,
  );
  beginRunSlots(slots, task);

  try {
    const result = await runWithTimeout(
      dispatcher(task.command, task.created_by || 'system', task),
      runtime.budget.maxRuntimeMs,
    );
    const summary = result && typeof result === 'object' ? result.summary : result;
    const sessionId = result && typeof result === 'object' ? (result.sessionId ?? null) : null;
    const output = String(summary || '').trim() || null;
    const message = output || 'Task executed successfully';
    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - startedAtMs;
    let deliveryStatus = resolveDeliveryStatus(task, output, ports.deliveryService, telegramChannel);
    deliveryStatus = await deliverRunWebhook(task, buildSuccessRunRecord({
      runId,
      taskId: task.id,
      startedAtMs,
      completedAt,
      durationMs,
      sessionId,
      deliveryStatus,
      output,
    }));
    completeRecordedRun(ports.runRecorder, runId, {
      status: 'success',
      completedAt,
      durationMs,
      sessionId,
      deliveryStatus,
      output,
      error: null,
    });
    ports.notifyChanged();
    return { ok: true, message, runId, sessionId };
  } catch (error: unknown) {
    const failureStatus = error instanceof SchedulerRunTimeoutError ? 'timed_out' : 'failed';
    const failureMessage = extractErrorMessage(error);
    completeRecordedRun(ports.runRecorder, runId, {
      status: failureStatus,
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAtMs,
      sessionId: null,
      deliveryStatus: 'skipped',
      output: null,
      error: failureMessage,
    });
    ports.appendBrakeReceipt({
      runId,
      title: 'Scheduled run dead-lettered',
      summary: `Manual run for task ${task.id} ended ${failureStatus}: ${failureMessage}`,
      status: 'failed',
      riskLevel: 'low',
      metadata: { taskId: task.id, brake: 'dead-letter', runStatus: failureStatus, error: failureMessage },
    });
    return { ok: false, message: failureMessage, runId, sessionId: null };
  } finally {
    SystemPowerWakeLockService.releaseLock(wakeLock.id);
    endRunSlots(slots, task);
  }
}

/**
 * Records the terminal evidence for a scheduled run the budget gate refused
 * before it could start, then pauses the task so an operator sees why nothing
 * moved.
 */
export function recordBlockedScheduledRun(
  ports: SchedulerRunExecutorPorts,
  task: ScheduledTask,
  facts: SchedulerRunFacts,
  reason: string,
): void {
  const blockedRunId = ports.runRecorder?.recordRunStart({
    taskId: task.id,
    startedAt: facts.now.toISOString(),
  }) ?? null;
  completeRecordedRun(ports.runRecorder, blockedRunId, {
    status: 'failed',
    completedAt: new Date().toISOString(),
    durationMs: null,
    sessionId: null,
    deliveryStatus: 'skipped',
    output: null,
    error: reason,
  });
  ports.repo.updateLastRun(task.id, {
    lastRun: facts.now.toISOString(),
    nextRun: facts.nextRun,
    lastStatus: 'failed',
    lastError: reason,
    lastResult: null,
    runCount: facts.currentRunCount,
    failureCount: Number(task.failure_count || 0) + 1,
    lastFailureAt: facts.now.toISOString(),
    consecutiveFailures: Number(task.consecutive_failures || 0),
  });
  ports.repo.updateStatus(task.id, 'paused', reason);
  ports.deliveryService?.recordSystemNotice?.({
    taskId: task.id,
    prompt: task.intent_text || task.command,
    summary: tService('scheduler_runtime.auto_paused', { reason, error: reason }),
  });
  ports.appendBrakeReceipt({
    runId: blockedRunId,
    title: 'Scheduled task blocked by the resource budget gate',
    summary: `Task ${task.id} paused: ${reason}`,
    status: 'failed',
    riskLevel: 'medium',
    metadata: { taskId: task.id, brake: 'budget-boundary' },
  });
}

/**
 * Records the terminal evidence for a manual run the budget gate refused. The
 * task keeps running: an operator asking once must not silently pause it.
 */
export function recordBlockedManualRun(
  ports: SchedulerRunExecutorPorts,
  task: ScheduledTask,
  reason: string,
): string | null {
  const blockedRunId = ports.runRecorder?.recordRunStart({
    taskId: task.id,
    startedAt: new Date().toISOString(),
  }) ?? null;
  completeRecordedRun(ports.runRecorder, blockedRunId, {
    status: 'failed',
    completedAt: new Date().toISOString(),
    durationMs: null,
    sessionId: null,
    deliveryStatus: 'skipped',
    output: null,
    error: reason,
  });
  ports.appendBrakeReceipt({
    runId: blockedRunId,
    title: 'Scheduled task blocked by the resource budget gate',
    summary: `Manual trigger for task ${task.id} refused: ${reason}`,
    status: 'failed',
    riskLevel: 'medium',
    metadata: { taskId: task.id, brake: 'budget-boundary' },
  });
  return blockedRunId;
}

/** Manual dispatches honor the same emergency brakes as scheduled ones. */
export function describeManualGuardrailBlock(
  task: ScheduledTask,
  guardrails: { killSwitchActive: boolean; killSwitchReason: string | null; frozenScopes: string[] },
  isTaskScopeFrozen: (task: ScheduledTask) => boolean,
  parseTaskScopeTags: (task: ScheduledTask) => string[],
): string | null {
  if (guardrails.killSwitchActive) {
    const reason = guardrails.killSwitchReason ? `: ${guardrails.killSwitchReason}` : '';
    return `Scheduler kill switch is active${reason}. Clear it before dispatching.`;
  }
  if (isTaskScopeFrozen(task)) {
    return `Task scope is frozen: ${parseTaskScopeTags(task).find(tag => guardrails.frozenScopes.includes(tag)) ?? ''}. Unfreeze the scope before dispatching.`;
  }
  return null;
}

export function hasPrefix(value: string, prefix: string): boolean {
  if (prefix.length > value.length) {
    return false;
  }
  for (let index = 0; index < prefix.length; index += 1) {
    if (value.charAt(index) !== prefix.charAt(index)) {
      return false;
    }
  }
  return true;
}