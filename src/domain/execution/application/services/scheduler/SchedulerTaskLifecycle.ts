import { v4 as uuidv4 } from 'uuid';
import type { SchedulerRepository, ScheduledTask } from '../../../../../shared/infrastructure/storage/SchedulerRepository.js';
import {
  buildTaskBudget,
  buildTaskGuardrails,
  parseTaskBudget,
  parseTaskGuardrails,
  type SchedulerEngineLimits,
} from './SchedulerComputation.js';
import {
  SchedulerScheduleInvalidError,
  SchedulerNextRunUnresolvableError,
} from './SchedulerErrors.js';
import {
  normalizeTaskRiskLevel,
  serializeTaskScopeTags,
  type ScheduleParserResult,
  type ScheduleTaskOptions,
  type SchedulerGovernedScheduledTaskMetadata,
  type SchedulerTaskBudget,
  type SchedulerTaskGuardrails,
  type SchedulerTaskRuntimeDescriptor,
} from './SchedulerContracts.js';

/** Everything task authoring needs from the engine, passed in as functions. */
export type SchedulerTaskLifecyclePorts = {
  repo: SchedulerRepository;
  engineLimits: SchedulerEngineLimits;
  notifyChanged(): void;
  /** Resolves a schedule and computes the task's next run, stagger included. */
  resolveNextRun(normalizedSchedule: string, taskId: string): Date | null;
  parseScheduleAsync(schedule: string): Promise<ScheduleParserResult | null>;
};

export type SchedulerRuntimeMetadataInput = {
  budget?: Partial<SchedulerTaskBudget> | null;
  guardrails?: Partial<SchedulerTaskGuardrails> | null;
  governedScheduledTask?: SchedulerGovernedScheduledTaskMetadata | null;
  pausedReason?: string | null;
};

export type SchedulerTaskDetailsInput = {
  command?: string | null;
  intentText?: string | null;
  schedule?: string | null;
  delivery?: string | null;
  deliveryTarget?: string | null;
};

export function buildScheduledTask(input: {
  command: string;
  parsed: ScheduleParserResult;
  userId: string;
  options: ScheduleTaskOptions;
  nextRun: Date;
  limits: SchedulerEngineLimits;
}): ScheduledTask {
  return {
    id: uuidv4(),
    command: input.command,
    schedule: input.parsed.normalized,
    created_at: new Date().toISOString(),
    last_run: null,
    next_run: input.nextRun.toISOString(),
    created_by: input.userId,
    status: 'active',
    intent_text: String(input.options.intentText || '').trim() || input.command,
    delivery: input.options.delivery || 'app',
    delivery_target: String(input.options.deliveryTarget || '').trim() || null,
    last_status: 'idle',
    last_error: null,
    last_result: null,
    run_count: 0,
    failure_count: 0,
    budget_json: JSON.stringify(buildTaskBudget(input.options.budget || null, input.limits)),
    guardrail_json: JSON.stringify(buildTaskGuardrails(
      input.command,
      input.parsed.normalized,
      input.userId,
      input.options.guardrails || null,
      input.options.governedScheduledTask || null,
    )),
    paused_reason: null,
    last_failure_at: null,
    consecutive_failures: 0,
    risk_level: normalizeTaskRiskLevel(input.options.riskLevel),
    scope_tags: serializeTaskScopeTags(input.options.scopeTags ?? []),
  };
}

/**
 * Merges a runtime-metadata edit into the task's stored budget and guardrails.
 * Omitted fields keep their current value; an explicit
 * `governedScheduledTask: null` clears the approval envelope.
 */
export function mergeRuntimeMetadata(task: ScheduledTask, input: SchedulerRuntimeMetadataInput, limits: SchedulerEngineLimits): {
  budgetJson: string;
  guardrailJson: string;
  pausedReason?: string | null;
} {
  const owner = task.created_by || 'system';
  const budget = buildTaskBudget(
    { ...parseTaskBudget(task.budget_json, limits), ...(input.budget || {}) },
    limits,
  );
  const existingGuardrails = parseTaskGuardrails(task.guardrail_json, task.command, task.schedule, owner);
  const guardrails = buildTaskGuardrails(
    task.command,
    task.schedule,
    owner,
    { ...existingGuardrails, ...(input.guardrails || {}) },
    input.governedScheduledTask === undefined
      ? existingGuardrails.governedScheduledTask || null
      : input.governedScheduledTask,
  );
  return {
    budgetJson: JSON.stringify(budget),
    guardrailJson: JSON.stringify(guardrails),
    pausedReason: input.pausedReason,
  };
}

/**
 * Normalizes the editable surface of a task. A schedule change re-resolves the
 * payload (natural language included) and recomputes the next run with the
 * task's stagger seed so editing never disturbs another task's offset.
 */
export async function resolveTaskDetailsEdit(
  task: ScheduledTask,
  input: SchedulerTaskDetailsInput,
  ports: Pick<SchedulerTaskLifecyclePorts, 'parseScheduleAsync' | 'resolveNextRun'>,
): Promise<{
  command?: string;
  intentText?: string;
  schedule?: string;
  nextRun?: string;
  delivery?: string;
  deliveryTarget?: string;
}> {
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
    const parsed = await ports.parseScheduleAsync(schedule);
    if (!parsed) {
      throw new SchedulerScheduleInvalidError(
        schedule,
        'Provide a canonical JSON schedule, a cron expression, or text the schedule resolver understands.',
      );
    }
    const nextRun = ports.resolveNextRun(parsed.normalized, task.id);
    if (!nextRun) {
      throw new SchedulerNextRunUnresolvableError(parsed.normalized);
    }
    details.schedule = parsed.normalized;
    details.nextRun = nextRun.toISOString();
  }
  const delivery = String(input.delivery || '').trim().toLowerCase();
  if (delivery) {
    details.delivery = delivery;
  }
  if (input.deliveryTarget !== undefined) {
    const deliveryTarget = String(input.deliveryTarget || '').trim();
    details.deliveryTarget = deliveryTarget || undefined;
  }

  return details;
}

/** Budget, guardrails and auto-pause state as the engine reports it. */
export function describeTaskRuntimeDescriptor(task: ScheduledTask, limits: SchedulerEngineLimits): SchedulerTaskRuntimeDescriptor {
  const guardrails = parseTaskGuardrails(
    task.guardrail_json,
    task.command,
    task.schedule,
    task.created_by || 'system',
  );
  return {
    budget: parseTaskBudget(task.budget_json, limits),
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

/** Dry-run preview text for an operator-triggered dispatch. */
export function describeManualDryRun(task: ScheduledTask, runtime: SchedulerTaskRuntimeDescriptor): string {
  return `Dry-run: would dispatch "${String(task.command).slice(0, 80)}" with budget maxRuntimeMs=${runtime.budget.maxRuntimeMs}, retries=${runtime.budget.retries}, delivery=${task.delivery || 'app'}.`;
}