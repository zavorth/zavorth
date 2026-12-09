import type { ScheduledTask } from '../../../../../shared/infrastructure/storage/SchedulerRepository.js';
import type { ZavorthScheduledTaskDeliveryStatus, ZavorthScheduledTaskRunRecord } from '../../../../../contracts/scheduler/ZavorthScheduledTaskContract.js';
import { CHANNEL_IDS } from '../../../../channels/catalog/ChannelIdentifiers.js';

export type SchedulerDispatchResult = {
  summary?: string | null;
  deliveredVia?: string[] | null;
  runId?: string | null;
  sessionId?: string | null;
};

/**
 * Raised when a dispatched task exceeds its budget maxRuntimeMs. Terminal run
 * records distinguish a budget timeout from an ordinary failure.
 */

export type SchedulerRunStartInput = {
  taskId: string;
  startedAt: string;
  retryAttempt?: number;
};

/** Durable emergency controls the engine consults before every dispatch. */
export type SchedulerGuardrailState = {
  killSwitchActive: boolean;
  killSwitchReason: string | null;
  frozenScopes: string[];
};

export type SchedulerGuardrailStore = {
  load(): SchedulerGuardrailState;
  save(state: SchedulerGuardrailState & { updatedAt: string }): void;
};

/** Risk classes a task may declare; consumed by the budget gate. */
export const TASK_RISK_LEVELS: ReadonlySet<string> = new Set(['low', 'medium', 'high', 'critical']);

export function parseTaskScopeTags(task: ScheduledTask): string[] {
  const raw = String(task.scope_tags || '').trim();
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.map(tag => String(tag).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export function serializeTaskScopeTags(tags: readonly string[]): string {
  const cleaned = [...new Set(tags.map(tag => String(tag).trim()).filter(Boolean))];
  return cleaned.length > 0 ? JSON.stringify(cleaned) : '';
}

/** Keeps the stored risk class inside the gate's vocabulary; empty stays empty (derived at gate time). */
export function normalizeTaskRiskLevel(riskLevel?: string | null): string | null {
  const normalized = String(riskLevel || '').trim().toLowerCase();
  return TASK_RISK_LEVELS.has(normalized) ? normalized : null;
}

export type SchedulerRunCompletionInput = {
  status: 'success' | 'failed' | 'cancelled' | 'timed_out';
  completedAt: string;
  durationMs: number | null;
  sessionId: string | null;
  deliveryStatus: ZavorthScheduledTaskDeliveryStatus;
  output: string | null;
  error: string | null;
};

/**
 * Persistence port for per-execution run evidence. Implemented by the storage
 * layer and injected by the composition root; tests may omit it to exercise
 * scheduling behavior without a database.
 */
export type SchedulerRunRecorder = {
  recordRunStart(input: SchedulerRunStartInput): string;
  completeRun(runId: string, completion: SchedulerRunCompletionInput): void;
};

export type SchedulerTickListener = (now: Date) => Promise<void> | void;

/** Delivery channel owned by the dispatcher itself: it replies in-chat. */
export const TELEGRAM_DELIVERY_CHANNEL = CHANNEL_IDS.telegram;

/** Logical workspace every scheduled dispatch spends from. Shared by the
 *  engine's budget gate and by replay leases so a granted lease is visible to
 *  the gate that honors it. */
export const SCHEDULER_BUDGET_WORKSPACE = 'scheduled-tasks';

/** Conceptual tool the engine dispatches through on every scheduled run. */
export const SCHEDULER_DISPATCH_TOOL = 'scheduled_task_dispatch';

/**
 * Entry gate every scheduled run passes before dispatch. Backed in production
 * by the shared ResourceBudgetCoordinatorService - posture, leases, and the
 * daily risk budget all speak here, so scheduled work eats the same allowance
 * as interactive work instead of a private budget system.
 */
export type SchedulerBudgetGate = {
  evaluateResourceAccess(input: {
    subjectId: string;
    workspaceId: string;
    toolName: string;
    riskLevel?: string;
    dimension?: string;
    amount?: number;
    operatorApproved?: boolean;
    currentTimeIso?: string;
  }): {
    allowed: boolean;
    requiresApproval: boolean;
    reason: string;
    receiptId: string;
  };
};

/**
 * Receipt sink for the engine's brakes. Every brake (dry-run preview, budget
 * block, breaker pause, dead-letter) lands in the one proof ledger.
 */
export type SchedulerProofLedger = {
  append(input: {
    runId: string | null;
    kind: string;
    surface: string;
    title: string;
    summary: string;
    status: 'ok' | 'failed' | 'pending' | 'info';
    riskLevel: 'none' | 'low' | 'medium' | 'high' | 'critical';
    approvalId: string | null;
    artifacts: Array<{ id: string; type: string; label?: string }>;
    source: string;
    metadata?: Record<string, unknown>;
  }): { id: string };
};

export type SchedulerTaskBudget = {
  maxRuntimeMs: number;
  maxMemoryMb: number;
  retries: number;
  backoffMs: number;
  maxConcurrentRuns: number;
  maxPerTaskConcurrentRuns: number;
  maintenanceWindows: Array<{
    label: string;
    start: string;
    end: string;
    timezone: 'local';
    heavyTasksOnly: boolean;
  }>;
};

export type SchedulerTaskGuardrails = {
  autoPauseAfterConsecutiveFailures: number;
  idempotencyKeySeed: string;
  outboxTtlMs: number;
  outboxMaxBytes: number;
  pauseCreatesInboxNotice: boolean;
  preCheckCommand?: string | null;
  governedScheduledTask?: SchedulerGovernedScheduledTaskMetadata | null;
};

export type SchedulerTaskRuntimeDescriptor = {
  budget: SchedulerTaskBudget;
  guardrails: SchedulerTaskGuardrails;
  autoPause: {
    threshold: number;
    consecutiveFailures: number;
    paused: boolean;
    pausedReason: string | null;
    lastFailureAt: string | null;
  };
};

export type SchedulerGovernedScheduledTaskMetadata = {
  contractVersion: string;
  stage: 'checkpoint-3-persisted-scheduled-task-registration';
  registryStatus: string;
  approvalId: string | null;
  approvalExpiresAt: string | null;
  approvalVerificationReason: string;
  approvedScopeHash: string;
  approvedScope: {
    intent: string;
    command: string;
    workspace: string;
    surface: string;
    createdBy: string;
    allowedTools: string[];
  };
  approvedBudget: {
    maxRuntimeMs: number;
    maxTokens: number;
    maxToolCalls: number;
    maxNetworkRequests: number;
    maxCommands: number;
    maxMutations: number;
    maxRetries: number;
  };
  renewalPolicy: string;
  receipts: Array<{
    id: string;
    kind: string;
    status: string;
  }>;
  persistedAt: string;
  executionGatewayRequired: true;
  noDirectToolDispatch: true;
};

export type CommandDispatcher = (
  command: string,
  userId: string,
  task?: ScheduledTask,
) => Promise<SchedulerDispatchResult | void>;

export type ScheduleTaskOptions = {
  intentText?: string | null;
  delivery?: ScheduledTask['delivery'];
  deliveryTarget?: string | null;
  budget?: Partial<SchedulerTaskBudget> | null;
  guardrails?: Partial<SchedulerTaskGuardrails> | null;
  governedScheduledTask?: SchedulerGovernedScheduledTaskMetadata | null;
  /** Explicit risk class consumed by the dispatch gate; envelope still rules high/critical. */
  riskLevel?: string | null;
  /** Scope tags a scope freeze can brake as a group. */
  scopeTags?: readonly string[] | null;
};

export type ScheduleParserResult = {
  kind: 'interval' | 'calendar_day' | 'calendar_week' | 'cron';
  normalized: string;
  label: string;
  cron?: string;
};
