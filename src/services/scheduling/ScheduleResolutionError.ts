export type ScheduleResolutionErrorCode =
  | 'no-resolver'
  | 'unresolved'
  | 'resolver-failed'
  | 'llm-unavailable'
  | 'llm-invalid-output';

const DEFAULT_MESSAGES: Record<ScheduleResolutionErrorCode, string> = {
  'no-resolver': 'No schedule resolver is registered. Natural-language schedules require the LLM schedule resolver.',
  unresolved: 'The schedule text could not be resolved into a canonical schedule.',
  'resolver-failed': 'The schedule resolver failed while interpreting the schedule text.',
  'llm-unavailable': 'No model is configured to resolve the schedule text.',
  'llm-invalid-output': 'The model did not return a valid canonical schedule.',
};

export class ScheduleResolutionError extends Error {
  public readonly code: ScheduleResolutionErrorCode;
  public readonly schedule: string;

  constructor(code: ScheduleResolutionErrorCode, schedule: string, message?: string) {
    super(message || DEFAULT_MESSAGES[code]);
    this.name = 'ScheduleResolutionError';
    this.code = code;
    this.schedule = schedule;
  }
}

export function isScheduleResolutionError(error: unknown): error is ScheduleResolutionError {
  return error instanceof ScheduleResolutionError;
}
