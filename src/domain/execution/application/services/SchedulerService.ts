import { logger } from '../../../../logger.js';
import { tService } from '../../../../i18n/services.js';
import { v4 as uuidv4 } from 'uuid';
import { SchedulerRepository, type ScheduledTask } from '../../../../shared/infrastructure/storage/SchedulerRepository.js';
import type { ZavorthAutomationDeliveryService } from '../../infrastructure/scheduler/ZavorthAutomationDeliveryService.js';
import { RuntimeProfileService } from '../../infrastructure/scheduler/RuntimeProfileService.js';
import {
  nextRunFromNaturalSchedule,
  parseNaturalSchedule,
  parseNaturalScheduleAsync,
} from './scheduling/NaturalScheduleParser.js';
import { isScheduleResolutionError } from './scheduling/ScheduleResolutionError.js';
import {
  hasPrefix,
  executeScheduledTickRun,
  executeManualRun,
  recordBlockedScheduledRun,
  recordBlockedManualRun,
  describeManualGuardrailBlock,
  type SchedulerRunExecutorPorts,
  type SchedulerRunFacts,
  type SchedulerRunSlots,
} from './scheduler/SchedulerRunExecutor.js';
import {
  type SchedulerEngineLimits,
  applyScheduleStagger,
  buildTaskBudget,
  buildTaskGuardrails,
  parseTaskBudget,
  parseTaskGuardrails,
} from './scheduler/SchedulerComputation.js';
import {
  evaluateRunGate,
  appendBrakeReceipt,
  isTaskScopeFrozen,
  type BrakeReceiptInput,
  type SchedulerRunGateDecision,
} from './scheduler/SchedulerGuardrails.js';
import {
  SchedulerDispatcherRegistrationError,
  SchedulerNextRunUnresolvableError,
  SchedulerScheduleInvalidError,
  SchedulerScopeRequiredError,
} from './scheduler/SchedulerErrors.js';
import {
  buildScheduledTask,
  mergeRuntimeMetadata,
  resolveTaskDetailsEdit,
  describeTaskRuntimeDescriptor,
  describeManualDryRun,
  type SchedulerRuntimeMetadataInput,
  type SchedulerTaskDetailsInput,
} from './scheduler/SchedulerTaskLifecycle.js';
import {
  TELEGRAM_DELIVERY_CHANNEL,
  parseTaskScopeTags,
  type SchedulerTickListener,
  type SchedulerBudgetGate,
  type CommandDispatcher,
  type SchedulerGuardrailState,
  type SchedulerGuardrailStore,
  type SchedulerProofLedger,
  type SchedulerRunRecorder,
  type SchedulerTaskRuntimeDescriptor,
  type ScheduleTaskOptions,
  type ScheduleParserResult,
} from './scheduler/SchedulerContracts.js';

export { SchedulerRunTimeoutError } from './scheduler/SchedulerErrors.js';
export {
  TELEGRAM_DELIVERY_CHANNEL,
  SCHEDULER_BUDGET_WORKSPACE,
  SCHEDULER_DISPATCH_TOOL,
  parseTaskScopeTags,
  serializeTaskScopeTags,
  normalizeTaskRiskLevel,
} from './scheduler/SchedulerContracts.js';
export type {
  CommandDispatcher,
  SchedulerDispatchResult,
  SchedulerRunStartInput,
  SchedulerGuardrailState,
  SchedulerGuardrailStore,
  SchedulerRunCompletionInput,
  SchedulerRunRecorder,
  SchedulerBudgetGate,
  SchedulerProofLedger,
  SchedulerTaskBudget,
  SchedulerTaskGuardrails,
  SchedulerTaskRuntimeDescriptor,
  SchedulerGovernedScheduledTaskMetadata,
  ScheduleTaskOptions,
  ScheduleParserResult,
} from './scheduler/SchedulerContracts.js';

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
  /**
   * Live concurrency state shared by every run path. The executor mutates this
   * one object, so drain() and the tick's own admission checks observe the same
   * counters.
   */
  private readonly runSlots: SchedulerRunSlots = { runningCount: 0, runningTaskIds: new Set<string>() };

  private get runningCount(): number {
    return this.runSlots.runningCount;
  }

  private get runningTaskIds(): Set<string> {
    return this.runSlots.runningTaskIds;
  }

  /** Bound ports handed to the run executor: no collaborator reaches back here. */
  private get runExecutorPorts(): SchedulerRunExecutorPorts {
    return {
      repo: this.repo,
      runRecorder: this.runRecorder,
      deliveryService: this.deliveryService,
      proofLedger: this.proofLedger,
      resolveDispatcher: task => this.resolveTaskDispatcher(task),
      evaluateRunGate: task => this.evaluateRunGate(task),
      appendBrakeReceipt: input => this.appendBrakeReceipt(input),
      describeTaskRuntime: task => this.describeTaskRuntime(task),
      notifyChanged: () => this.notifyChanged(),
    };
  }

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
      throw new SchedulerDispatcherRegistrationError();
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

  /** Engine limits handed to the pure budget/guardrail builders. */
  private get engineLimits(): SchedulerEngineLimits {
    return {
      maxConcurrentRuns: this.maxConcurrentRuns,
      maxTaskRuntimeMs: this.maxTaskRuntimeMs,
      maxTaskMemoryMb: this.maxTaskMemoryMb,
      maxRetries: this.maxRetries,
      backoffMs: this.backoffMs,
      staggerMs: this.staggerMs,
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
     * goal loops, future planes) — one tick loop per process, never a parallel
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
      throw new SchedulerScopeRequiredError();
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
      throw new SchedulerScheduleInvalidError(
        schedule,
        'Provide a canonical JSON schedule produced by the schedule resolver.',
      );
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
      throw new SchedulerScheduleInvalidError(
        schedule,
        'Provide a canonical JSON schedule or connect a schedule resolver for natural language.',
      );
    }

    return this.createTaskFromParsedSchedule(command, parsed, userId, options);
  }

private createTaskFromParsedSchedule(
    command: string,
    parsed: ScheduleParserResult,
    userId: string,
    options: ScheduleTaskOptions,
  ): ScheduledTask {
    const nextRun = this.calculateNextRun(parsed.normalized, new Date(), uuidv4());
    if (!nextRun) {
      throw new SchedulerNextRunUnresolvableError(parsed.normalized);
    }
    const task = buildScheduledTask({
      command,
      parsed,
      userId,
      options,
      nextRun,
      limits: this.engineLimits,
    });
    this.repo.createTask(task);
    this.notifyChanged();
    return task;
  }

  public updateTaskRuntimeMetadata(
    id: string,
    input: SchedulerRuntimeMetadataInput,
  ): ScheduledTask | null {
    const task = this.repo.getTask(id);
    if (!task) {
      return null;
    }
    this.repo.updateRuntimeMetadata(id, mergeRuntimeMetadata(task, input, this.engineLimits));
    return this.getTask(id);
  }

  public async updateTask(id: string, input: SchedulerTaskDetailsInput): Promise<ScheduledTask | null> {
    const task = this.repo.getTask(id) || this.findTaskByPrefix(id);
    if (!task) {
      return null;
    }
    const details = await resolveTaskDetailsEdit(task, input, {
      parseScheduleAsync: schedule => this.parseScheduleAsync(schedule),
      resolveNextRun: (normalizedSchedule, taskId) =>
        this.calculateNextRun(normalizedSchedule, new Date(), taskId),
    });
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
    return isTaskScopeFrozen(task, this.loadGuardrails().frozenScopes);
  }

  private evaluateRunGate(task: ScheduledTask): SchedulerRunGateDecision {
    return evaluateRunGate(task, this.budgetGate);
  }

  private appendBrakeReceipt(input: BrakeReceiptInput): void {
    appendBrakeReceipt(this.proofLedger, input);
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
      const message = describeManualDryRun(task, this.describeTaskRuntime(task));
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

    const guardrailBlock = describeManualGuardrailBlock(
      task,
      this.loadGuardrails(),
      candidate => this.isTaskScopeFrozen(candidate),
      parseTaskScopeTags,
    );
    if (guardrailBlock) {
      return { ok: false, message: guardrailBlock, runId: null, sessionId: null };
    }

    const gate = this.evaluateRunGate(task);
    if (gate.blocked) {
      const blockedRunId = recordBlockedManualRun(this.runExecutorPorts, task, gate.reason);
      return { ok: false, message: gate.reason, runId: blockedRunId, sessionId: null };
    }

    return executeManualRun(
      this.runExecutorPorts,
      this.runSlots,
      task,
      TELEGRAM_DELIVERY_CHANNEL,
    );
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
    return describeTaskRuntimeDescriptor(task, this.engineLimits);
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

        const facts: SchedulerRunFacts = {
          now,
          nextRun,
          currentRunCount,
          telegramChannel: TELEGRAM_DELIVERY_CHANNEL,
        };

        const gate = this.evaluateRunGate(task);
        if (gate.blocked) {
          recordBlockedScheduledRun(this.runExecutorPorts, task, facts, gate.reason);
          continue;
        }

        await executeScheduledTickRun(this.runExecutorPorts, this.runSlots, task, facts);
      }
    } catch (error: unknown) {
      logger.error(tService('scheduler_runtime.tick_error'), error);
    }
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
    return applyScheduleStagger(next, taskId, this.staggerMs);
  }

  /**
   * Deterministic per-task offset (absorbed from the retired scheduler) so
   * many tasks sharing the same instant do not fire as one burst.
   */











}
