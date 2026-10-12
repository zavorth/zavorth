/**
 * Domain errors for the scheduled-task engine. Each one carries a stable code so
 * callers (CLI, tools, HTTP surfaces) can branch on the failure without parsing
 * English prose, and a message written for the operator rather than the stack.
 */

export type SchedulerErrorCode =
  | 'SCHEDULED_TASK_SCHEDULE_INVALID'
  | 'SCHEDULED_TASK_NEXT_RUN_UNRESOLVABLE'
  | 'SCHEDULED_TASK_DISPATCHER_REQUIRED'
  | 'SCHEDULED_TASK_SCOPE_REQUIRED'
  | 'SCHEDULED_TASK_RUN_TIMEOUT';

export abstract class SchedulerError extends Error {
  public abstract readonly code: SchedulerErrorCode;

  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** The supplied schedule is not a canonical JSON payload, cron string, or resolvable text. */
export class SchedulerScheduleInvalidError extends SchedulerError {
  public readonly code = 'SCHEDULED_TASK_SCHEDULE_INVALID';

  constructor(readonly payload: string, readonly resolutionHint: string) {
    super(`Invalid schedule payload: ${payload}. ${resolutionHint}`);
  }
}

/** The schedule parsed, but no future instant satisfies it, so no task can be created. */
export class SchedulerNextRunUnresolvableError extends SchedulerError {
  public readonly code = 'SCHEDULED_TASK_NEXT_RUN_UNRESOLVABLE';

  constructor(readonly normalizedSchedule: string) {
    super(`Could not calculate the next schedule execution for ${normalizedSchedule}.`);
  }
}

/** A channel tried to register a dispatcher without naming its delivery channel. */
export class SchedulerDispatcherRegistrationError extends SchedulerError {
  public readonly code = 'SCHEDULED_TASK_DISPATCHER_REQUIRED';

  constructor() {
    super('A delivery channel name is required to register a dispatcher.');
  }
}

/** An operator tried to freeze tasks by an empty scope tag, which would match everything. */
export class SchedulerScopeRequiredError extends SchedulerError {
  public readonly code = 'SCHEDULED_TASK_SCOPE_REQUIRED';

  constructor() {
    super('A scope tag is required to freeze scheduled tasks.');
  }
}

/** A dispatched task outlived its budget maxRuntimeMs. */
export class SchedulerRunTimeoutError extends SchedulerError {
  public readonly code = 'SCHEDULED_TASK_RUN_TIMEOUT';

  constructor(public readonly budgetMs: number) {
    super(`Automation run exceeded budget maxRuntimeMs=${budgetMs}.`);
  }
}

export function isSchedulerRunTimeout(error: unknown): error is SchedulerRunTimeoutError {
  return error instanceof SchedulerRunTimeoutError;
}