import { createHash } from 'crypto';
import { logger } from '../logger.js';
import { tService } from '../i18n/services.js';
import { v4 as uuidv4 } from 'uuid';
import type {
  ZavorthScheduledTaskDeliveryStatus,
  ZavorthScheduledTaskRunRecord,
} from '../contracts/scheduler/ZavorthScheduledTaskContract.js';
import { SchedulerRepository, type ScheduledTask } from '../storage/SchedulerRepository.js';
import type { ZavorthAutomationDeliveryService } from './ZavorthAutomationDeliveryService.js';
import { RuntimeProfileService } from './RuntimeProfileService.js';
import { SystemPowerWakeLockService } from './system/SystemPowerWakeLockService.js';
import { ScheduledRunDeliveryDispatcher } from './ScheduledRunDeliveryDispatcher.js';
import {
  nextRunFromNaturalSchedule,
  parseNaturalSchedule,
  parseNaturalScheduleAsync,
} from './scheduling/NaturalScheduleParser.js';
import { isScheduleResolutionError } from './scheduling/ScheduleResolutionError.js';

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
export class SchedulerRunTimeoutError extends Error {
  public readonly budgetMs: number;

  constructor(budgetMs: number) {
    super(`Automation run exceeded budget maxRuntimeMs=${budgetMs}.`);
    this.name = 'SchedulerRunTimeoutError';
    this.budgetMs = budgetMs;
  }
}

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
const TASK_RISK_LEVELS: ReadonlySet<string> = new Set(['low', 'medium', 'high', 'critical']);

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

type SchedulerTickListener = (now: Date) => Promise<void> | void;

/** Delivery channel owned by the dispatcher itself: it replies in-chat. */
export const TELEGRAM_DELIVERY_CHANNEL = 'telegram';

/** Logical workspace every scheduled dispatch spends from. Shared by the
 *  engine's budget gate and by replay leases so a granted lease is visible to
 *  the gate that honors it. */
export const SCHEDULER_BUDGET_WORKSPACE = 'scheduled-tasks';

/** Conceptual tool the engine dispatches through on every scheduled run. */
export const SCHEDULER_DISPATCH_TOOL = 'scheduled_task_dispatch';

/**
 * Entry gate every scheduled run passes before dispatch. Backed in production
 * by the shared ResourceBudgetCoordinatorService — posture, leases, and the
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

/**
 * SchedulerService recurring task runner.
 * Natural-language schedule understanding belongs to the LLM resolver.
 * Persisted schedules use the canonical JSON schedule contract.
 */
export class SchedulerService {
  private timer: NodeJS.Timeout | null = null;
  private dispatcher: CommandDispatcher | null = null;
  private readonly deliveryService: (
    Pick<ZavorthAutomationDeliveryService, 'deliver'>
    & Partial<Pick<ZavorthAutomationDeliveryService, 'recordSystemNotice'>>
  ) | null;
  private readonly runRecorder: SchedulerRunRecorder | null;
  private readonly tickListeners: SchedulerTickListener[] = [];
  private readonly runtimeProfile: Pick<RuntimeProfileService, 'getProfile' | 'supportsRecurringAutomation'>;
  private readonly maxConcurrentRuns: number;
  private readonly maxTaskRuntimeMs: number;
  private readonly maxTaskMemoryMb: number;
  private readonly maxRetries: number;
  private readonly backoffMs: number;
  private readonly staggerMs: number;
  private readonly budgetGate: SchedulerBudgetGate | null;
  private readonly proofLedger: SchedulerProofLedger | null;
  private readonly guardrailStore: SchedulerGuardrailStore | null;
  private guardrails: SchedulerGuardrailState | null;
  private draining: boolean;
  private readonly changeListeners: Array<() => void> = [];
  private lastTickAt: string | null = null;
  private readonly deliveryDispatchers = new Map<string, CommandDispatcher>();
  private runningCount = 0;
  private readonly runningTaskIds = new Set<string>();

  constructor(
    private repo: SchedulerRepository,
    runtime: {
      deliveryService?: (
        Pick<ZavorthAutomationDeliveryService, 'deliver'>
        & Partial<Pick<ZavorthAutomationDeliveryService, 'recordSystemNotice'>>
      ) | null;
      runtimeProfileService?: Pick<RuntimeProfileService, 'getProfile' | 'supportsRecurringAutomation'>;
      maxConcurrentRuns?: number;
      maxTaskRuntimeMs?: number;
      maxTaskMemoryMb?: number;
      maxRetries?: number;
      backoffMs?: number;
      runRecorder?: SchedulerRunRecorder | null;
      staggerMs?: number;
      budgetGate?: SchedulerBudgetGate | null;
      proofLedger?: SchedulerProofLedger | null;
      guardrailStore?: SchedulerGuardrailStore | null;
    } = {},
  ) {
    this.deliveryService = runtime.deliveryService || null;
    this.runRecorder = runtime.runRecorder || null;
    this.budgetGate = runtime.budgetGate || null;
    this.proofLedger = runtime.proofLedger || null;
    this.guardrailStore = runtime.guardrailStore || null;
    this.runtimeProfile = runtime.runtimeProfileService || new RuntimeProfileService();
    const profile = this.runtimeProfile.getProfile();
    this.maxConcurrentRuns = Math.max(1, Math.min(runtime.maxConcurrentRuns || (profile === 'full' ? 2 : 1), 2));
    this.maxTaskRuntimeMs = Math.max(5_000, Math.min(runtime.maxTaskRuntimeMs || 10 * 60 * 1000, 60 * 60 * 1000));
    this.maxTaskMemoryMb = Math.max(64, Math.min(runtime.maxTaskMemoryMb || 256, 4096));
    this.maxRetries = Math.max(0, Math.min(runtime.maxRetries || 2, 5));
    this.backoffMs = Math.max(1_000, Math.min(runtime.backoffMs || 30 * 1000, 10 * 60 * 1000));
    this.staggerMs = Math.max(0, Math.min(runtime.staggerMs ?? 15_000, 5 * 60 * 1000));
    this.guardrails = null;
    this.draining = false;
  }

  /**
   * Starts the single scheduler tick. A null dispatcher starts the tick in
   * listener-only mode: registered tick listeners run, but no task is
   * dispatched (the recurring-automation profile gate still owns live
   * dispatch). A dispatcher plus a non-recurring profile keeps the legacy
   * preview behavior: dispatcher retained, no tick loop.
   */
  public start(dispatcher: CommandDispatcher | null): void {
    this.dispatcher = dispatcher;

    if (dispatcher && !this.runtimeProfile.supportsRecurringAutomation()) {
      logger.info('SchedulerService in preview mode: core profile does not start recurring dispatch.');
      return;
    }

    if (this.timer) {
      clearInterval(this.timer);
    }

    this.timer = setInterval(() => {
      void this.tick();
    }, 30000);
    this.timer.unref?.();
    logger.info('SchedulerService tick started.');
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.draining = false;
  }

  /**
   * Registers a channel-owned dispatcher for tasks with that delivery (the
   * channel replies in its own chat). Falls back to the shared dispatcher for
   * every other delivery. One engine still owns the tick — channels register
   * a dispatch path, never a second ticking instance. Returns a disposer.
   */
  public registerDeliveryDispatcher(delivery: string, dispatcher: CommandDispatcher): () => void {
    const key = String(delivery || '').trim().toLowerCase();
    if (!key) {
      throw new Error('A delivery channel name is required to register a dispatcher.');
    }
    this.deliveryDispatchers.set(key, dispatcher);
    return () => {
      this.deliveryDispatchers.delete(key);
    };
  }

  /** True while the engine's own tick loop is running. */
  public isTicking(): boolean {
    return this.timer !== null;
  }

  /**
   * Registers a listener invoked after every task mutation (create, update,
   * pause, resume, remove, trigger). This is the engine's change signal: the
   * composition wires it to whatever notification infrastructure exists, so
   * surfaces refetch the instant state moves instead of waiting for a poll.
   * Returns a disposer so lifecycle owners can unregister cleanly.
   */
  public registerChangeListener(listener: () => void): () => void {
    this.changeListeners.push(listener);
    return () => {
      const index = this.changeListeners.indexOf(listener);
      if (index >= 0) {
        this.changeListeners.splice(index, 1);
      }
    };
  }

  private notifyChanged(): void {
    for (const listener of this.changeListeners) {
      try {
        listener();
      } catch (error: unknown) {
        logger.warn('[SchedulerService] change listener failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /** ISO timestamp of the last tick observed by this engine instance. */
  public getLastTickAt(): string | null {
    return this.lastTickAt;
  }

  private resolveTaskDispatcher(task: ScheduledTask): CommandDispatcher | null {
    const channel = String(task.delivery || '').trim().toLowerCase();
    return (channel && this.deliveryDispatchers.get(channel)) || this.dispatcher;
  }

  /**
   * Registers a listener invoked once per tick before task dispatch. This is
   * the single extension point for cron-like consumers (persona routines,
   * goal loops, future planes) â€” one tick loop per process, never a parallel
   * engine. A failing listener is logged and never breaks the tick.
   * Returns a disposer so lifecycle owners can unregister cleanly.
   */
  public registerTickListener(listener: SchedulerTickListener): () => void {
    this.tickListeners.push(listener);
    return () => {
      const index = this.tickListeners.indexOf(listener);
      if (index >= 0) {
        this.tickListeners.splice(index, 1);
      }
    };
  }

  /**
   * Emergency stop for every scheduled dispatch. Unlike the daily risk-budget
   * freeze (which is about spend), the kill switch is an operator's brake on
   * automation itself: it survives restarts, blocks scheduled and manual
   * dispatches without pausing or failing a single task, and clears only
   * explicitly. Overdue work catch-up runs on the next tick after clearing.
   */
  public activateKillSwitch(reason?: string | null, requestedBy?: string | null): void {
    const guardrails = this.mutateGuardrails(state => {
      state.killSwitchActive = true;
      state.killSwitchReason = String(reason || '').trim() || null;
    });

    this.appendBrakeReceipt({
      runId: null,
      title: 'Scheduler kill switch activated',
      summary: `All scheduled dispatch blocked: ${guardrails.killSwitchReason || 'no reason recorded'}${requestedBy ? ` (by ${requestedBy})` : ''}`,
      status: 'info',
      riskLevel: 'high',
      metadata: { brake: 'kill-switch', active: true, reason: guardrails.killSwitchReason },
    });
  }

  public clearKillSwitch(requestedBy?: string | null): void {
    this.mutateGuardrails(state => {
      state.killSwitchActive = false;
      state.killSwitchReason = null;
    });

    this.appendBrakeReceipt({
      runId: null,
      title: 'Scheduler kill switch cleared',
      summary: `Scheduled dispatch resumes on the next tick.${requestedBy ? ` (by ${requestedBy})` : ''}`,
      status: 'ok',
      riskLevel: 'low',
      metadata: { brake: 'kill-switch', active: false },
    });
  }

  public isKillSwitchActive(): boolean {
    return this.loadGuardrails().killSwitchActive;
  }

  /** Freezes every task carrying the scope tag: reversible group brake. */
  public freezeScope(scope: string, requestedBy?: string | null): void {
    const normalized = String(scope || '').trim();
    if (!normalized) {
      throw new Error('A scope tag is required to freeze scheduled tasks.');
    }

    const guardrails = this.mutateGuardrails(state => {
      if (!state.frozenScopes.includes(normalized)) {
        state.frozenScopes = [...state.frozenScopes, normalized];
      }
    });

    this.appendBrakeReceipt({
      runId: null,
      title: 'Scheduler scope frozen',
      summary: `Tasks tagged '${normalized}' stop dispatching until unfrozen.${requestedBy ? ` (by ${requestedBy})` : ''}`,
      status: 'info',
      riskLevel: 'medium',
      metadata: { brake: 'scope-freeze', scope: normalized, frozenScopes: guardrails.frozenScopes },
    });
  }

  public unfreezeScope(scope: string, requestedBy?: string | null): void {
    const normalized = String(scope || '').trim();
    const guardrails = this.mutateGuardrails(state => {
      state.frozenScopes = state.frozenScopes.filter(frozen => frozen !== normalized);
    });

    this.appendBrakeReceipt({
      runId: null,
      title: 'Scheduler scope unfrozen',
      summary: `Tasks tagged '${normalized}' dispatch again.${requestedBy ? ` (by ${requestedBy})` : ''}`,
      status: 'ok',
      riskLevel: 'low',
      metadata: { brake: 'scope-freeze', scope: normalized, frozenScopes: guardrails.frozenScopes },
    });
  }

  public listFrozenScopes(): string[] {
    return [...this.loadGuardrails().frozenScopes];
  }

  /**
   * Cooperative shutdown drain: marks the engine as draining (no new
   * dispatches are accepted), waits bounded for in-flight runs, and reports
   * what the next boot will pick up. Cancels nothing — visibility and wait
   * only, exactly like the drain it absorbed from the retired plane.
   */
  public async drain(input: { timeoutMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<{
    waitedMs: number;
    timedOut: boolean;
    inFlight: number;
    dueTasks: Array<{ id: string; name: string; nextRunAt: string | null }>;
  }> {
    const timeoutMs = Math.max(0, Math.min(Number(input.timeoutMs ?? 5_000) || 5_000, 60_000));
    const sleep = input.sleep || (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));

    this.draining = true;
    const started = Date.now();
    let timedOut = false;

    while (this.runningCount > 0) {
      if (Date.now() - started >= timeoutMs) {
        timedOut = true;
        break;
      }
      await sleep(100);
    }

    const now = new Date();
    const dueTasks = this.repo
      .listActiveTasks()
      .filter(task => task.next_run && new Date(task.next_run) <= now)
      .map(task => ({
        id: task.id,
        name: String(task.intent_text || task.command || task.id),
        nextRunAt: task.next_run,
      }));

    return {
      waitedMs: Date.now() - started,
      timedOut,
      inFlight: this.runningCount,
      dueTasks,
    };
  }

  private loadGuardrails(): SchedulerGuardrailState {
    if (!this.guardrails) {
      const stored = this.guardrailStore?.load();
      this.guardrails = stored
        ? {
          killSwitchActive: stored.killSwitchActive,
          killSwitchReason: stored.killSwitchReason,
          frozenScopes: [...stored.frozenScopes],
        }
        : { killSwitchActive: false, killSwitchReason: null, frozenScopes: [] };
    }
    return this.guardrails;
  }

  private mutateGuardrails(mutate: (state: SchedulerGuardrailState) => void): SchedulerGuardrailState {
    const state = this.loadGuardrails();
    mutate(state);
    if (this.guardrailStore) {
      this.guardrailStore.save({ ...state, updatedAt: new Date().toISOString() });
    }
    return state;
  }

  public scheduleTask(
    command: string,
    schedule: string,
    userId: string,
    options: ScheduleTaskOptions = {},
  ): ScheduledTask {
    const parsed = this.parseSchedule(schedule);
    if (!parsed) {
      throw new Error('Invalid schedule payload. Provide a canonical JSON schedule produced by the schedule resolver.');
    }

    return this.createTaskFromParsedSchedule(command, parsed, userId, options);
  }

  public async scheduleTaskAsync(
    command: string,
    schedule: string,
    userId: string,
    options: ScheduleTaskOptions = {},
  ): Promise<ScheduledTask> {
    const parsed = await this.parseScheduleAsync(schedule);
    if (!parsed) {
      throw new Error('Invalid schedule payload. Provide a canonical JSON schedule or connect a schedule resolver for natural language.');
    }

    return this.createTaskFromParsedSchedule(command, parsed, userId, options);
  }

  private createTaskFromParsedSchedule(
    command: string,
    parsed: ScheduleParserResult,
    userId: string,
    options: ScheduleTaskOptions,
  ): ScheduledTask {
    const taskId = uuidv4();
    const nextRun = this.calculateNextRun(parsed.normalized, new Date(), taskId);
    if (!nextRun) {
      throw new Error('Could not calculate the next schedule execution.');
    }

    const task: ScheduledTask = {
      id: taskId,
      command,
      schedule: parsed.normalized,
      created_at: new Date().toISOString(),
      last_run: null,
      next_run: nextRun.toISOString(),
      created_by: userId,
      status: 'active',
      intent_text: String(options.intentText || '').trim() || command,
      delivery: options.delivery || 'app',
      delivery_target: String(options.deliveryTarget || '').trim() || null,
      last_status: 'idle',
      last_error: null,
      last_result: null,
      run_count: 0,
      failure_count: 0,
      budget_json: JSON.stringify(this.buildBudget(options.budget || null)),
      guardrail_json: JSON.stringify(this.buildGuardrails(
        command,
        parsed.normalized,
        userId,
        options.guardrails || null,
        options.governedScheduledTask || null,
      )),
      paused_reason: null,
      last_failure_at: null,
      consecutive_failures: 0,
      risk_level: normalizeTaskRiskLevel(options.riskLevel),
      scope_tags: serializeTaskScopeTags(options.scopeTags ?? []),
    };

    this.repo.createTask(task);
    this.notifyChanged();
    return task;
  }

  public updateTaskRuntimeMetadata(
    id: string,
    input: {
      budget?: Partial<SchedulerTaskBudget> | null;
      guardrails?: Partial<SchedulerTaskGuardrails> | null;
      governedScheduledTask?: SchedulerGovernedScheduledTaskMetadata | null;
      pausedReason?: string | null;
    },
  ): ScheduledTask | null {
    const task = this.repo.getTask(id);
    if (!task) {
      return null;
    }
    const budget = this.buildBudget({
      ...this.parseBudget(task.budget_json),
      ...(input.budget || {}),
    });
    const existingGuardrails = this.parseGuardrails(
      task.guardrail_json,
      task.command,
      task.schedule,
      task.created_by || 'system',
    );
    const guardrails = this.buildGuardrails(
      task.command,
      task.schedule,
      task.created_by || 'system',
      {
        ...existingGuardrails,
        ...(input.guardrails || {}),
      },
      input.governedScheduledTask === undefined
        ? existingGuardrails.governedScheduledTask || null
        : input.governedScheduledTask,
    );
    this.repo.updateRuntimeMetadata(id, {
      budgetJson: JSON.stringify(budget),
      guardrailJson: JSON.stringify(guardrails),
      pausedReason: input.pausedReason,
    });
    return this.getTask(id);
  }

  /**
   * Updates the editable surface of a task: executable prompt, display name,
   * schedule, or delivery wiring. A schedule change re-resolves the payload
   * (natural language included) and recomputes the next run with the task's
   * stagger seed so editing never disturbs another task's offset.
   */
  public async updateTask(
    id: string,
    input: {
      command?: string | null;
      intentText?: string | null;
      schedule?: string | null;
      delivery?: string | null;
      deliveryTarget?: string | null;
    },
  ): Promise<ScheduledTask | null> {
    const task = this.repo.getTask(id) || this.findTaskByPrefix(id);
    if (!task) {
      return null;
    }

    const details: {
      command?: string;
      intentText?: string;
      schedule?: string;
      nextRun?: string;
      delivery?: string;
      deliveryTarget?: string;
    } = {};

    const command = String(input.command || '').trim();
    if (command) {
      details.command = command;
    }
    const intentText = String(input.intentText || '').trim();
    if (intentText) {
      details.intentText = intentText;
    }
    const schedule = String(input.schedule || '').trim();
    if (schedule) {
      const parsed = await this.parseScheduleAsync(schedule);
      if (!parsed) {
        throw new Error('Invalid schedule payload. Provide a canonical JSON schedule, a cron expression, or text the schedule resolver understands.');
      }
      const nextRun = this.calculateNextRun(parsed.normalized, new Date(), task.id);
      if (!nextRun) {
        throw new Error('Could not calculate the next schedule execution.');
      }
      details.schedule = parsed.normalized;
      details.nextRun = nextRun.toISOString();
    }
    const delivery = String(input.delivery || '').trim().toLowerCase();
    if (delivery) {
      details.delivery = delivery;
    }
    const deliveryTarget = String(input.deliveryTarget || '').trim();
    if (input.deliveryTarget !== undefined) {
      details.deliveryTarget = deliveryTarget || undefined;
    }

    this.repo.updateTaskDetails(task.id, details);
    this.notifyChanged();
    return this.getTask(task.id);
  }

  public listTasks(includePaused = true): ScheduledTask[] {
    const tasks = includePaused ? this.repo.listTasks() : this.repo.listActiveTasks();
    return tasks.map((entry) => ({ ...entry }));
  }

  public getTask(id: string): ScheduledTask | null {
    const task = this.repo.getTask(id);
    return task ? { ...task } : null;
  }

  public findTaskByPrefix(idPrefix: string): ScheduledTask | null {
    const normalizedPrefix = String(idPrefix || '').trim().toLowerCase();
    if (!normalizedPrefix) {
      return null;
    }
    return this.listTasks(true).find((entry) => hasPrefix(entry.id.toLowerCase(), normalizedPrefix)) || null;
  }

  public pauseTask(id: string, reason?: string | null): ScheduledTask | null {
    const task = this.repo.getTask(id);
    if (!task) {
      return null;
    }
    this.repo.updateStatus(id, 'paused', reason);
    this.notifyChanged();
    return this.getTask(id);
  }

  public resumeTask(id: string): ScheduledTask | null {
    const task = this.repo.getTask(id);
    if (!task) {
      return null;
    }
    this.repo.updateStatus(id, 'active');
    this.notifyChanged();
    return this.getTask(id);
  }

  private isTaskScopeFrozen(task: ScheduledTask): boolean {
    const frozenScopes = this.loadGuardrails().frozenScopes;
    if (frozenScopes.length === 0) {
      return false;
    }
    return parseTaskScopeTags(task).some(tag => frozenScopes.includes(tag));
  }

  /**
   * Entry gate for a scheduled dispatch. A task carrying a signed governed
   * scope presents as low risk; an unapproved task presents as medium; an
   * explicit risk_level on the task wins over both. High or critical risk
   * without a governed envelope never dispatches. The gate consults the
   * shared budget coordinator, so scheduled runs spend from the same daily
   * allowance as interactive work — never a private budget.
   */
  private evaluateRunGate(task: ScheduledTask): { blocked: false } | { blocked: true; reason: string } {
    if (!this.budgetGate) {
      return { blocked: false };
    }
    const guardrails = this.parseGuardrails(
      task.guardrail_json,
      task.command,
      task.schedule,
      task.created_by || 'system',
    );
    const explicitRisk = String(task.risk_level || '').trim().toLowerCase();
    const riskLevel = TASK_RISK_LEVELS.has(explicitRisk)
      ? explicitRisk
      : guardrails.governedScheduledTask
        ? 'low'
        : 'medium';

    if ((riskLevel === 'high' || riskLevel === 'critical') && !guardrails.governedScheduledTask) {
      return { blocked: true, reason: `risk boundary: ${riskLevel} risk requires an approval envelope before dispatch` };
    }

    const evaluation = this.budgetGate.evaluateResourceAccess({
      subjectId: `scheduled-task:${task.id}`,
      workspaceId: SCHEDULER_BUDGET_WORKSPACE,
      toolName: SCHEDULER_DISPATCH_TOOL,
      riskLevel,
      dimension: 'shellCommands',
      amount: 1,
    });
    if (evaluation.allowed && !evaluation.requiresApproval) {
      return { blocked: false };
    }
    return { blocked: true, reason: `budget boundary: ${evaluation.reason}` };
  }

  private appendBrakeReceipt(input: {
    runId: string | null;
    title: string;
    summary: string;
    status: 'ok' | 'failed' | 'pending' | 'info';
    riskLevel: 'none' | 'low' | 'medium' | 'high' | 'critical';
    metadata?: Record<string, unknown>;
  }): void {
    if (!this.proofLedger) {
      return;
    }
    try {
      this.proofLedger.append({
        runId: input.runId,
        kind: 'system',
        surface: 'scheduler',
        title: input.title,
        summary: input.summary,
        status: input.status,
        riskLevel: input.riskLevel,
        approvalId: null,
        artifacts: [],
        source: 'scheduler-engine',
        metadata: input.metadata,
      });
    } catch (error: unknown) {
      logger.warn('[SchedulerService] proof ledger append failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private completeRecordedRun(runId: string | null, completion: SchedulerRunCompletionInput): void {
    if (!runId || !this.runRecorder) {
      return;
    }
    this.runRecorder.completeRun(runId, completion);
  }

  public async manualTrigger(
    taskId: string,
    options: { dryRun?: boolean } = {},
  ): Promise<{ ok: boolean; message: string; runId: string | null; sessionId: string | null; dryRun?: boolean }> {
    const task = this.repo.getTask(taskId) || this.findTaskByPrefix(taskId);
    if (!task) {
      return { ok: false, message: `Scheduled task not found: ${taskId}`, runId: null, sessionId: null };
    }

    if (options.dryRun) {
      const runtime = this.describeTaskRuntime(task);
      const message = `Dry-run: would dispatch "${String(task.command).slice(0, 80)}" with budget maxRuntimeMs=${runtime.budget.maxRuntimeMs}, retries=${runtime.budget.retries}, delivery=${task.delivery || 'app'}.`;
      this.appendBrakeReceipt({
        runId: null,
        title: 'Scheduled task dry-run preview',
        summary: message,
        status: 'ok',
        riskLevel: 'none',
        metadata: { taskId: task.id, brake: 'dry-run' },
      });
      return { ok: true, message, runId: null, sessionId: null, dryRun: true };
    }

    if (!this.resolveTaskDispatcher(task)) {
      return { ok: false, message: 'Scheduler is not running', runId: null, sessionId: null };
    }
    if (this.draining) {
      return { ok: false, message: 'Scheduler is draining for shutdown; dispatch is paused.', runId: null, sessionId: null };
    }
    if (this.runningTaskIds.has(task.id)) {
      return { ok: false, message: `Task ${task.id} is already running`, runId: null, sessionId: null };
    }

    const guardrailBlock = this.describeManualGuardrailBlock(task);
    if (guardrailBlock) {
      return { ok: false, message: guardrailBlock, runId: null, sessionId: null };
    }

    const gate = this.evaluateRunGate(task);
    if (gate.blocked) {
      const blockedRunId = this.runRecorder?.recordRunStart({
        taskId: task.id,
        startedAt: new Date().toISOString(),
      }) ?? null;
      this.completeRecordedRun(blockedRunId, {
        status: 'failed',
        completedAt: new Date().toISOString(),
        durationMs: null,
        sessionId: null,
        deliveryStatus: 'skipped',
        output: null,
        error: gate.reason,
      });
      this.appendBrakeReceipt({
        runId: blockedRunId,
        title: 'Scheduled task blocked by the resource budget gate',
        summary: `Manual trigger for task ${task.id} refused: ${gate.reason}`,
        status: 'failed',
        riskLevel: 'medium',
        metadata: { taskId: task.id, brake: 'budget-boundary' },
      });
      return { ok: false, message: gate.reason, runId: blockedRunId, sessionId: null };
    }

    const runtime = this.describeTaskRuntime(task);
    const startedAtMs = Date.now();
    const runId = this.runRecorder?.recordRunStart({
      taskId: task.id,
      startedAt: new Date(startedAtMs).toISOString(),
    }) ?? null;
    const wakeLock = SystemPowerWakeLockService.acquireLock(
      `Scheduled task: ${String(task.intent_text || task.command || task.id).slice(0, 80)}`,
    );
    this.runningCount += 1;
    this.runningTaskIds.add(task.id);
    try {
      const result = await this.runWithTimeout(
          this.resolveTaskDispatcher(task)!(task.command, task.created_by || 'system', task),
        runtime.budget.maxRuntimeMs,
      );
      const summary = result && typeof result === 'object' ? result.summary : result;
      const sessionId = result && typeof result === 'object' ? (result.sessionId ?? null) : null;
      const output = String(summary || '').trim() || null;
      const message = output || 'Task executed successfully';
      const completedAt = new Date().toISOString();
      const durationMs = Date.now() - startedAtMs;
      let deliveryStatus = this.resolveDeliveryStatus(task, output);
      const runRecord: ZavorthScheduledTaskRunRecord = {
        id: runId ?? `run_pending_${task.id}`,
        taskId: task.id,
        status: 'success',
        startedAt: new Date(startedAtMs).toISOString(),
        completedAt,
        durationMs,
        sessionId,
        deliveryStatus,
        retryAttempt: 0,
        output,
        error: null,
      };
      deliveryStatus = await this.deliverRunWebhook(task, runRecord);
      this.completeRecordedRun(runId, {
        status: 'success',
        completedAt,
        durationMs,
        sessionId,
        deliveryStatus,
        output,
        error: null,
      });
      this.notifyChanged();
      return { ok: true, message, runId, sessionId };
    } catch (error: unknown) {
      const failureStatus = error instanceof SchedulerRunTimeoutError ? 'timed_out' : 'failed';
      const failureMessage = this.extractErrorMessage(error);
      this.completeRecordedRun(runId, {
        status: failureStatus,
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startedAtMs,
        sessionId: null,
        deliveryStatus: 'skipped',
        output: null,
        error: failureMessage,
      });
      this.appendBrakeReceipt({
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
      this.runningCount = Math.max(0, this.runningCount - 1);
      this.runningTaskIds.delete(task.id);
    }
  }

  public removeTask(id: string): boolean {
    const task = this.repo.getTask(id);
    if (!task) {
      return false;
    }
    this.repo.deleteTask(id);
    this.notifyChanged();
    return true;
  }

  public parseSchedule(schedule: string): ScheduleParserResult | null {
    const parsed = parseNaturalSchedule(schedule);
    return this.toScheduleParserResult(parsed);
  }

  public async parseScheduleAsync(schedule: string): Promise<ScheduleParserResult | null> {
    // Resolution failures (no resolver registered, unresolved text, LLM errors)
    // surface as null here; typed errors are reported at the tool boundary.
    try {
      const parsed = await parseNaturalScheduleAsync(schedule);
      return this.toScheduleParserResult(parsed);
    } catch (error: unknown) {
      if (isScheduleResolutionError(error)) return null;
      throw error;
    }
  }

  private toScheduleParserResult(
    parsed: ReturnType<typeof parseNaturalSchedule>,
  ): ScheduleParserResult | null {
    if (!parsed) return null;
    if (parsed.kind === 'interval') {
      return {
        kind: 'interval',
        normalized: parsed.normalized,
        label: parsed.label,
        cron: parsed.cron || undefined,
      };
    }
    if (parsed.kind === 'calendar_day') {
      return {
        kind: 'calendar_day',
        normalized: parsed.normalized,
        label: parsed.label,
        cron: parsed.cron || undefined,
      };
    }
    if (parsed.kind === 'calendar_week') {
      return {
        kind: 'calendar_week',
        normalized: parsed.normalized,
        label: parsed.label,
        cron: parsed.cron || undefined,
      };
    }
    if (parsed.kind === 'one_shot') {
      return null;
    }
    return {
      kind: 'cron',
      normalized: parsed.normalized,
      label: parsed.label,
      cron: parsed.cron || undefined,
    };
  }

  public describeSchedule(schedule: string): string {
    const parsed = this.parseSchedule(schedule);
    return parsed?.label || schedule;
  }

  public describeTaskRuntime(task: ScheduledTask): SchedulerTaskRuntimeDescriptor {
    const guardrails = this.parseGuardrails(task.guardrail_json, task.command, task.schedule, task.created_by || 'system');
    return {
      budget: this.parseBudget(task.budget_json),
      guardrails,
      autoPause: {
        threshold: guardrails.autoPauseAfterConsecutiveFailures,
        consecutiveFailures: Number(task.consecutive_failures || 0),
        paused: task.status === 'paused',
        pausedReason: task.paused_reason || null,
        lastFailureAt: task.last_failure_at || null,
      },
    };
  }

  private async tick(): Promise<void> {
    const now = new Date();
    this.lastTickAt = now.toISOString();

    for (const listener of this.tickListeners) {
      try {
        await listener(now);
      } catch (error: unknown) {
        logger.warn('[SchedulerService] tick listener failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // Listener-only mode: with no dispatch path at all (no shared dispatcher,
    // no channel dispatcher), the tick hosts listeners and stops — it never
    // even lists tasks. Channels registering a dispatch path re-enable the
    // loop without a shared dispatcher.
    if ((!this.dispatcher && this.deliveryDispatchers.size === 0) || this.draining) {
      return;
    }

    // The kill switch is the operator's emergency brake: scheduled work holds
    // without failing or pausing a single task, and catch-up runs on the next
    // tick after the switch clears.
    if (this.loadGuardrails().killSwitchActive) {
      return;
    }

    try {
      const tasks = this.repo.listActiveTasks();

      for (const task of tasks) {
        if (!task.next_run || new Date(task.next_run) > now) {
          continue;
        }
        if (this.runningCount >= this.maxConcurrentRuns) {
          continue;
        }
        if (this.runningTaskIds.has(task.id)) {
          continue;
        }
        if (this.isTaskScopeFrozen(task)) {
          continue;
        }
        if (!this.resolveTaskDispatcher(task)) {
          continue;
        }

        const nextRunDate = this.calculateNextRun(
          task.schedule,
          new Date(task.next_run || now.toISOString()),
          task.id,
        );
        const nextRun = nextRunDate ? nextRunDate.toISOString() : null;
        const currentRunCount = Number(task.run_count || 0) + 1;
        const runtime = this.describeTaskRuntime(task);

        const gate = this.evaluateRunGate(task);
        if (gate.blocked) {
          const blockedRunId = this.runRecorder?.recordRunStart({
            taskId: task.id,
            startedAt: now.toISOString(),
          }) ?? null;
          this.completeRecordedRun(blockedRunId, {
            status: 'failed',
            completedAt: new Date().toISOString(),
            durationMs: null,
            sessionId: null,
            deliveryStatus: 'skipped',
            output: null,
            error: gate.reason,
          });
          this.repo.updateLastRun(task.id, {
            lastRun: now.toISOString(),
            nextRun,
            lastStatus: 'failed',
            lastError: gate.reason,
            lastResult: null,
            runCount: currentRunCount,
            failureCount: Number(task.failure_count || 0) + 1,
            lastFailureAt: now.toISOString(),
            consecutiveFailures: Number(task.consecutive_failures || 0),
          });
          this.repo.updateStatus(task.id, 'paused', gate.reason);
          this.deliveryService?.recordSystemNotice?.({
            taskId: task.id,
            prompt: task.intent_text || task.command,
            summary: tService('scheduler_runtime.auto_paused', {
              reason: gate.reason,
              error: gate.reason,
            }),
          });
          this.appendBrakeReceipt({
            runId: blockedRunId,
            title: 'Scheduled task blocked by the resource budget gate',
            summary: `Task ${task.id} paused: ${gate.reason}`,
            status: 'failed',
            riskLevel: 'medium',
            metadata: { taskId: task.id, brake: 'budget-boundary' },
          });
          continue;
        }

        const runId = this.runRecorder?.recordRunStart({
          taskId: task.id,
          startedAt: now.toISOString(),
        }) ?? null;
        const startedAtMs = Date.now();
        const wakeLock = SystemPowerWakeLockService.acquireLock(
          `Scheduled task: ${String(task.intent_text || task.command || task.id).slice(0, 80)}`,
        );
        this.runningCount += 1;
        this.runningTaskIds.add(task.id);
        try {
          const result = await this.runWithTimeout(
          this.resolveTaskDispatcher(task)!(task.command, task.created_by || 'system', task),
            runtime.budget.maxRuntimeMs,
          );
          const summary = result && typeof result === 'object' ? result.summary : null;
          const sessionId = result && typeof result === 'object' ? (result.sessionId ?? null) : null;
          const output = String(summary || '').trim() || null;
          const completedAt = new Date().toISOString();
          const durationMs = Date.now() - startedAtMs;
          let deliveryStatus = this.resolveDeliveryStatus(task, output);
          if (task.delivery && task.delivery !== TELEGRAM_DELIVERY_CHANNEL && this.deliveryService) {
            this.deliveryService.deliver(task, summary);
          }
          const runRecord: ZavorthScheduledTaskRunRecord = {
            id: runId ?? `run_pending_${task.id}`,
            taskId: task.id,
            status: 'success',
            startedAt: new Date(startedAtMs).toISOString(),
            completedAt,
            durationMs,
            sessionId,
            deliveryStatus,
            retryAttempt: 0,
            output,
            error: null,
          };
          deliveryStatus = await this.deliverRunWebhook(task, runRecord);
          this.completeRecordedRun(runId, {
            status: 'success',
            completedAt,
            durationMs,
            sessionId,
            deliveryStatus,
            output,
            error: null,
          });
          this.repo.updateLastRun(task.id, {
            lastRun: now.toISOString(),
            nextRun,
            lastStatus: 'completed',
            lastError: null,
            lastResult: String(summary || '').trim() || null,
            runCount: currentRunCount,
            failureCount: Number(task.failure_count || 0),
            lastFailureAt: null,
            consecutiveFailures: 0,
          });
        } catch (error: unknown) {const consecutiveFailures = Number(task.consecutive_failures || 0) + 1;
          const shouldAutoPause = consecutiveFailures >= runtime.guardrails.autoPauseAfterConsecutiveFailures;
          const runError = error instanceof SchedulerRunTimeoutError
            ? error
            : error instanceof Error
              ? error
              : new Error(String(error));
          this.completeRecordedRun(runId, {
            status: error instanceof SchedulerRunTimeoutError ? 'timed_out' : 'failed',
            completedAt: new Date().toISOString(),
            durationMs: Date.now() - startedAtMs,
            sessionId: null,
            deliveryStatus: 'skipped',
            output: null,
            error: runError.message,
          });
          this.appendBrakeReceipt({
            runId,
            title: 'Scheduled run dead-lettered',
            summary: `Run for task ${task.id} ended ${error instanceof SchedulerRunTimeoutError ? 'timed_out' : 'failed'}: ${runError.message}`,
            status: 'failed',
            riskLevel: 'low',
            metadata: {
              taskId: task.id,
              brake: 'dead-letter',
              runStatus: error instanceof SchedulerRunTimeoutError ? 'timed_out' : 'failed',
              error: runError.message,
            },
          });
          this.repo.updateLastRun(task.id, {
            lastRun: now.toISOString(),
            nextRun,
            lastStatus: 'failed',
            lastError: this.extractErrorMessage(error),
            lastResult: null,
            runCount: currentRunCount,
            failureCount: Number(task.failure_count || 0) + 1,
            lastFailureAt: now.toISOString(),
            consecutiveFailures,
          });
          if (shouldAutoPause) {
            const pausedReason = `auto-paused after ${runtime.guardrails.autoPauseAfterConsecutiveFailures} consecutive failures`;
            this.repo.updateStatus(task.id, 'paused', pausedReason);
            this.deliveryService?.recordSystemNotice?.({
              taskId: task.id,
              prompt: task.intent_text || task.command,
              summary: tService('scheduler_runtime.auto_paused', {
                reason: pausedReason,
                error: this.extractErrorMessage(error),
              }),
            });
            this.appendBrakeReceipt({
              runId,
              title: 'Scheduled task auto-paused by the failure breaker',
              summary: `Task ${task.id} ${pausedReason}; last error: ${this.extractErrorMessage(error)}`,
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
          this.runningCount = Math.max(0, this.runningCount - 1);
          this.runningTaskIds.delete(task.id);
        }
      }
    } catch (error: unknown) {logger.error(tService('scheduler_runtime.tick_error'), error);
    }
  }

  /**
   * Run-record delivery outcome. Dispatcher-owned channel replies count as
   * delivered; a delivery service envelope counts as delivered once the
   * summary exists; anything else is skipped.
   */
  private resolveDeliveryStatus(
    task: ScheduledTask,
    summary: string | null,
  ): ZavorthScheduledTaskDeliveryStatus {
    const delivery = String(task.delivery || '').trim().toLowerCase();
    if (!delivery) {
      return 'skipped';
    }
    if (delivery === TELEGRAM_DELIVERY_CHANNEL) {
      return 'delivered';
    }
    if (!this.deliveryService) {
      return 'skipped';
    }
    return summary === null ? 'skipped' : 'delivered';
  }

  /**
   * Performs the outbound webhook POST for webhook-configured tasks and
   * folds the outcome back into the run's delivery status. Non-webhook
   * deliveries keep the status resolved by the delivery machinery.
   */
  /** Manual dispatches honor the same emergency brakes as scheduled ones. */
  private describeManualGuardrailBlock(task: ScheduledTask): string | null {
    const guardrails = this.loadGuardrails();
    if (guardrails.killSwitchActive) {
      const reason = guardrails.killSwitchReason ? `: ${guardrails.killSwitchReason}` : '';
      return `Scheduler kill switch is active${reason}. Clear it before dispatching.`;
    }
    if (this.isTaskScopeFrozen(task)) {
      return `Task scope is frozen: ${parseTaskScopeTags(task).find(tag => guardrails.frozenScopes.includes(tag)) ?? ''}. Unfreeze the scope before dispatching.`;
    }
    return null;
  }

  private async deliverRunWebhook(
    task: ScheduledTask,
    runRecord: ZavorthScheduledTaskRunRecord,
  ): Promise<ZavorthScheduledTaskDeliveryStatus> {
    const delivery = String(task.delivery || '').trim().toLowerCase();
    const webhookUrl = String(task.delivery_target || '').trim();
    if (delivery !== 'webhook' || !/^https?:\/\//i.test(webhookUrl)) {
      return runRecord.deliveryStatus;
    }
    const delivered = await ScheduledRunDeliveryDispatcher.dispatchWebhook(runRecord, webhookUrl);
    return delivered ? 'delivered' : 'failed';
  }

  private calculateNextRun(schedule: string, fromDate: Date = new Date(), taskId?: string): Date | null {
    const natural = parseNaturalSchedule(schedule, fromDate);
    if (!natural) {
      return null;
    }
    const next = nextRunFromNaturalSchedule(natural, fromDate);
    if (!next || !taskId) {
      return next;
    }
    return this.applyStagger(next, taskId);
  }

  /**
   * Deterministic per-task offset (absorbed from the retired scheduler) so
   * many tasks sharing the same instant do not fire as one burst.
   */
  private applyStagger(target: Date, taskId: string): Date {
    if (this.staggerMs <= 0) {
      return target;
    }
    const hash = createHash('sha256').update(taskId).digest('hex');
    const offsetMs = Number.parseInt(hash.slice(0, 8), 16) % this.staggerMs;
    return new Date(target.getTime() + offsetMs);
  }

  private buildDefaultBudget(): SchedulerTaskBudget {
    return {
      maxRuntimeMs: this.maxTaskRuntimeMs,
      maxMemoryMb: this.maxTaskMemoryMb,
      retries: this.maxRetries,
      backoffMs: this.backoffMs,
      maxConcurrentRuns: this.maxConcurrentRuns,
      maxPerTaskConcurrentRuns: 1,
      maintenanceWindows: [
        {
          label: 'default-nightly-maintenance',
          start: '04:00',
          end: '06:00',
          timezone: 'local',
          heavyTasksOnly: true,
        },
      ],
    };
  }

  private buildBudget(input: Partial<SchedulerTaskBudget> | null | undefined): SchedulerTaskBudget {
    const defaults = this.buildDefaultBudget();
    return {
      maxRuntimeMs: this.toBoundedNumber(input?.maxRuntimeMs, defaults.maxRuntimeMs, 5_000, 60 * 60 * 1000),
      maxMemoryMb: this.toBoundedNumber(input?.maxMemoryMb, defaults.maxMemoryMb, 64, 4096),
      retries: this.toBoundedNumber(input?.retries, defaults.retries, 0, 5),
      backoffMs: this.toBoundedNumber(input?.backoffMs, defaults.backoffMs, 1_000, 10 * 60 * 1000),
      maxConcurrentRuns: this.toBoundedNumber(input?.maxConcurrentRuns, defaults.maxConcurrentRuns, 1, 2),
      maxPerTaskConcurrentRuns: this.toBoundedNumber(input?.maxPerTaskConcurrentRuns, 1, 1, 1),
      maintenanceWindows: Array.isArray(input?.maintenanceWindows) && input.maintenanceWindows.length > 0
        ? input.maintenanceWindows.slice(0, 3)
        : defaults.maintenanceWindows,
    };
  }

  private buildDefaultGuardrails(command: string, schedule: string, userId: string): SchedulerTaskGuardrails {
    return {
      autoPauseAfterConsecutiveFailures: 3,
      idempotencyKeySeed: `task:${command}:${schedule}:${userId}`,
      outboxTtlMs: 7 * 24 * 60 * 60 * 1000,
      outboxMaxBytes: 100 * 1024 * 1024,
      pauseCreatesInboxNotice: true,
      governedScheduledTask: null,
    };
  }

  private buildGuardrails(
    command: string,
    schedule: string,
    userId: string,
    input: Partial<SchedulerTaskGuardrails> | null | undefined,
    governedScheduledTask: SchedulerGovernedScheduledTaskMetadata | null,
  ): SchedulerTaskGuardrails {
    const defaults = this.buildDefaultGuardrails(command, schedule, userId);
    return {
      autoPauseAfterConsecutiveFailures: this.toBoundedNumber(
        input?.autoPauseAfterConsecutiveFailures,
        defaults.autoPauseAfterConsecutiveFailures,
        1,
        10,
      ),
      idempotencyKeySeed: String(input?.idempotencyKeySeed || defaults.idempotencyKeySeed).trim(),
      outboxTtlMs: this.toBoundedNumber(input?.outboxTtlMs, defaults.outboxTtlMs, 60_000, 30 * 24 * 60 * 60 * 1000),
      outboxMaxBytes: this.toBoundedNumber(input?.outboxMaxBytes, defaults.outboxMaxBytes, 1024, 500 * 1024 * 1024),
      pauseCreatesInboxNotice: input?.pauseCreatesInboxNotice !== false,
      governedScheduledTask,
    };
  }

  private parseBudget(rawValue: unknown): SchedulerTaskBudget {
    const parsed = this.parseJsonObject(rawValue);
    const defaults = this.buildDefaultBudget();
    return {
      maxRuntimeMs: this.toBoundedNumber(parsed.maxRuntimeMs, defaults.maxRuntimeMs, 5_000, 60 * 60 * 1000),
      maxMemoryMb: this.toBoundedNumber(parsed.maxMemoryMb, defaults.maxMemoryMb, 64, 4096),
      retries: this.toBoundedNumber(parsed.retries, defaults.retries, 0, 5),
      backoffMs: this.toBoundedNumber(parsed.backoffMs, defaults.backoffMs, 1_000, 10 * 60 * 1000),
      maxConcurrentRuns: this.toBoundedNumber(parsed.maxConcurrentRuns, defaults.maxConcurrentRuns, 1, 2),
      maxPerTaskConcurrentRuns: this.toBoundedNumber(parsed.maxPerTaskConcurrentRuns, 1, 1, 1),
      maintenanceWindows: Array.isArray(parsed.maintenanceWindows) && parsed.maintenanceWindows.length > 0
        ? parsed.maintenanceWindows.slice(0, 3).map((entry: Record<string, unknown>) => ({
          label: String(entry?.label || 'maintenance').trim(),
          start: String(entry?.start || '04:00').trim(),
          end: String(entry?.end || '06:00').trim(),
          timezone: 'local' as const,
          heavyTasksOnly: entry?.heavyTasksOnly !== false,
        }))
        : defaults.maintenanceWindows,
    };
  }

  private parseGuardrails(
    rawValue: unknown,
    command: string,
    schedule: string,
    userId: string,
  ): SchedulerTaskGuardrails {
    const parsed = this.parseJsonObject(rawValue);
    const defaults = this.buildDefaultGuardrails(command, schedule, userId);
    return {
      autoPauseAfterConsecutiveFailures: this.toBoundedNumber(
        parsed.autoPauseAfterConsecutiveFailures,
        defaults.autoPauseAfterConsecutiveFailures,
        1,
        10,
      ),
      idempotencyKeySeed: String(parsed.idempotencyKeySeed || defaults.idempotencyKeySeed).trim(),
      outboxTtlMs: this.toBoundedNumber(parsed.outboxTtlMs, defaults.outboxTtlMs, 60_000, 30 * 24 * 60 * 60 * 1000),
      outboxMaxBytes: this.toBoundedNumber(parsed.outboxMaxBytes, defaults.outboxMaxBytes, 1024, 500 * 1024 * 1024),
      pauseCreatesInboxNotice: parsed.pauseCreatesInboxNotice !== false,
      governedScheduledTask: this.parseGovernedScheduledTaskMetadata(parsed.governedScheduledTask),
    };
  }

  private parseGovernedScheduledTaskMetadata(value: unknown): SchedulerGovernedScheduledTaskMetadata | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }
    const record = value as Record<string, unknown>;
    if (
      typeof record.contractVersion !== 'string'
      || record.stage !== 'checkpoint-3-persisted-scheduled-task-registration'
      || typeof record.approvedScopeHash !== 'string'
      || !record.approvedScope
      || !record.approvedBudget
    ) {
      return null;
    }
    return record as SchedulerGovernedScheduledTaskMetadata;
  }

  private parseJsonObject(rawValue: unknown): Record<string, unknown> {
    if (rawValue && typeof rawValue === 'object') {
      return rawValue as Record<string, unknown>;
    }
    try {
      const parsed = JSON.parse(String(rawValue || '{}'));
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error: unknown) {logger.warn('[SchedulerService] JSON parse failed', error); return {}; }
  }

  private toBoundedNumber(value: unknown, fallback: number, min: number, max: number): number {
    const numeric = Number(value);
    const candidate = Number.isFinite(numeric) ? numeric : fallback;
    return Math.max(min, Math.min(Math.round(candidate), max));
  }

  private extractErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    return String(error);
  }

  private runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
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
}

function hasPrefix(value: string, prefix: string): boolean {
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
