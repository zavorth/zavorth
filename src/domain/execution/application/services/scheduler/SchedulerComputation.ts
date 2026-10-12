import { createHash } from 'crypto';
import { logger } from '../../../../../logger.js';
import type {
  SchedulerTaskBudget,
  SchedulerTaskGuardrails,
  SchedulerGovernedScheduledTaskMetadata,
} from '../SchedulerService.js';

/**
 * Nightly maintenance window shared by every default budget and by the normalizer
 * that repairs stored windows. Kept as one pair so a stored window missing its
 * bounds inherits the real duration instead of collapsing to zero length.
 */
const DEFAULT_MAINTENANCE_START = '04:00';
const DEFAULT_MAINTENANCE_END = '06:00';

/**
 * Engine limits that shape every budget and guardrail the scheduler builds.
 * Held as one value so the builders below stay pure functions.
 */
export type SchedulerEngineLimits = {
  maxConcurrentRuns: number;
  maxTaskRuntimeMs: number;
  maxTaskMemoryMb: number;
  maxRetries: number;
  backoffMs: number;
  staggerMs: number;
};

/** Deterministic per-task offset so tasks sharing an instant do not fire as one burst. */
export function applyScheduleStagger(
  target: Date,
  taskId: string,
  staggerMs: number,
): Date {
  if (staggerMs <= 0) {
    return target;
  }
  const hash = createHash('sha256').update(taskId).digest('hex');
  const offsetMs = Number.parseInt(hash.slice(0, 8), 16) % staggerMs;
  return new Date(target.getTime() + offsetMs);
}

export function buildDefaultTaskBudget(limits: SchedulerEngineLimits): SchedulerTaskBudget {
  return {
    maxRuntimeMs: limits.maxTaskRuntimeMs,
    maxMemoryMb: limits.maxTaskMemoryMb,
    retries: limits.maxRetries,
    backoffMs: limits.backoffMs,
    maxConcurrentRuns: limits.maxConcurrentRuns,
    maxPerTaskConcurrentRuns: 1,
    maintenanceWindows: [
      {
        label: 'default-nightly-maintenance',
        start: DEFAULT_MAINTENANCE_START,
        end: DEFAULT_MAINTENANCE_END,
        timezone: 'local',
        heavyTasksOnly: true,
      },
    ],
  };
}

export function buildTaskBudget(
  input: Partial<SchedulerTaskBudget> | null | undefined,
  limits: SchedulerEngineLimits,
): SchedulerTaskBudget {
  const defaults = buildDefaultTaskBudget(limits);
  return {
    maxRuntimeMs: toBoundedNumber(input?.maxRuntimeMs, defaults.maxRuntimeMs, 5_000, 60 * 60 * 1000),
    maxMemoryMb: toBoundedNumber(input?.maxMemoryMb, defaults.maxMemoryMb, 64, 4096),
    retries: toBoundedNumber(input?.retries, defaults.retries, 0, 5),
    backoffMs: toBoundedNumber(input?.backoffMs, defaults.backoffMs, 1_000, 10 * 60 * 1000),
    maxConcurrentRuns: toBoundedNumber(input?.maxConcurrentRuns, defaults.maxConcurrentRuns, 1, 2),
    maxPerTaskConcurrentRuns: toBoundedNumber(input?.maxPerTaskConcurrentRuns, 1, 1, 1),
    maintenanceWindows: Array.isArray(input?.maintenanceWindows) && input.maintenanceWindows.length > 0
      ? input.maintenanceWindows.slice(0, 3)
      : defaults.maintenanceWindows,
  };
}

export function buildDefaultTaskGuardrails(
  command: string,
  schedule: string,
  userId: string,
): SchedulerTaskGuardrails {
  return {
    autoPauseAfterConsecutiveFailures: 3,
    idempotencyKeySeed: `task:${command}:${schedule}:${userId}`,
    outboxTtlMs: 7 * 24 * 60 * 60 * 1000,
    outboxMaxBytes: 100 * 1024 * 1024,
    pauseCreatesInboxNotice: true,
    governedScheduledTask: null,
  };
}

export function buildTaskGuardrails(
  command: string,
  schedule: string,
  userId: string,
  input: Partial<SchedulerTaskGuardrails> | null | undefined,
  governedScheduledTask: SchedulerGovernedScheduledTaskMetadata | null,
): SchedulerTaskGuardrails {
  const defaults = buildDefaultTaskGuardrails(command, schedule, userId);
  return {
    autoPauseAfterConsecutiveFailures: toBoundedNumber(
      input?.autoPauseAfterConsecutiveFailures,
      defaults.autoPauseAfterConsecutiveFailures,
      1,
      10,
    ),
    idempotencyKeySeed: String(input?.idempotencyKeySeed || defaults.idempotencyKeySeed).trim(),
    outboxTtlMs: toBoundedNumber(input?.outboxTtlMs, defaults.outboxTtlMs, 60_000, 30 * 24 * 60 * 60 * 1000),
    outboxMaxBytes: toBoundedNumber(input?.outboxMaxBytes, defaults.outboxMaxBytes, 1024, 500 * 1024 * 1024),
    pauseCreatesInboxNotice: input?.pauseCreatesInboxNotice !== false,
    governedScheduledTask,
  };
}

export function parseTaskBudget(
  rawValue: unknown,
  limits: SchedulerEngineLimits,
): SchedulerTaskBudget {
  const parsed = parseJsonObject(rawValue);
  const defaults = buildDefaultTaskBudget(limits);
  return {
    maxRuntimeMs: toBoundedNumber(parsed.maxRuntimeMs, defaults.maxRuntimeMs, 5_000, 60 * 60 * 1000),
    maxMemoryMb: toBoundedNumber(parsed.maxMemoryMb, defaults.maxMemoryMb, 64, 4096),
    retries: toBoundedNumber(parsed.retries, defaults.retries, 0, 5),
    backoffMs: toBoundedNumber(parsed.backoffMs, defaults.backoffMs, 1_000, 10 * 60 * 1000),
    maxConcurrentRuns: toBoundedNumber(parsed.maxConcurrentRuns, defaults.maxConcurrentRuns, 1, 2),
    maxPerTaskConcurrentRuns: toBoundedNumber(parsed.maxPerTaskConcurrentRuns, 1, 1, 1),
    maintenanceWindows: Array.isArray(parsed.maintenanceWindows) && parsed.maintenanceWindows.length > 0
? parsed.maintenanceWindows.slice(0, 3).map((entry: Record<string, unknown>) => ({
        label: String(entry?.label || 'maintenance').trim(),
        start: String(entry?.start || DEFAULT_MAINTENANCE_START).trim(),
        end: String(entry?.end || DEFAULT_MAINTENANCE_END).trim(),
        timezone: 'local' as const,
        heavyTasksOnly: entry?.heavyTasksOnly !== false,
      }))
      : defaults.maintenanceWindows,
  };
}

export function parseTaskGuardrails(
  rawValue: unknown,
  command: string,
  schedule: string,
  userId: string,
): SchedulerTaskGuardrails {
  const parsed = parseJsonObject(rawValue);
  const defaults = buildDefaultTaskGuardrails(command, schedule, userId);
  return {
    autoPauseAfterConsecutiveFailures: toBoundedNumber(
      parsed.autoPauseAfterConsecutiveFailures,
      defaults.autoPauseAfterConsecutiveFailures,
      1,
      10,
    ),
    idempotencyKeySeed: String(parsed.idempotencyKeySeed || defaults.idempotencyKeySeed).trim(),
    outboxTtlMs: toBoundedNumber(parsed.outboxTtlMs, defaults.outboxTtlMs, 60_000, 30 * 24 * 60 * 60 * 1000),
    outboxMaxBytes: toBoundedNumber(parsed.outboxMaxBytes, defaults.outboxMaxBytes, 1024, 500 * 1024 * 1024),
    pauseCreatesInboxNotice: parsed.pauseCreatesInboxNotice !== false,
    governedScheduledTask: parseGovernedScheduledTaskMetadata(parsed.governedScheduledTask),
  };
}

export function parseGovernedScheduledTaskMetadata(
  value: unknown,
): SchedulerGovernedScheduledTaskMetadata | null {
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

export function parseJsonObject(rawValue: unknown): Record<string, unknown> {
  if (isJsonRecord(rawValue)) {
    return rawValue;
  }
  try {
    const parsed = JSON.parse(String(rawValue || '{}'));
    return isJsonRecord(parsed) ? parsed : {};
  } catch (error: unknown) {
    logger.warn('[SchedulerService] JSON parse failed', error);
    return {};
  }
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function toBoundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  const numeric = Number(value);
  const candidate = Number.isFinite(numeric) ? numeric : fallback;
  return Math.max(min, Math.min(Math.round(candidate), max));
}

export function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}