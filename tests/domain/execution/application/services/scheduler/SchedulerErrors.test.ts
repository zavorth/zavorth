import {
  SchedulerDispatcherRegistrationError,
  SchedulerNextRunUnresolvableError,
  SchedulerScheduleInvalidError,
  SchedulerScopeRequiredError,
  SchedulerRunTimeoutError,
  SchedulerError,
  isSchedulerRunTimeout,
  type SchedulerErrorCode,
} from '../../../../../../src/domain/execution/application/services/scheduler/SchedulerErrors.js';

describe('SchedulerError subclasses', () => {
  it('gives every domain error a stable code and its own runtime name', () => {
    const cases: Array<[SchedulerError, SchedulerErrorCode, string]> = [
      [new SchedulerScheduleInvalidError('payload', 'hint'), 'SCHEDULED_TASK_SCHEDULE_INVALID', 'SchedulerScheduleInvalidError'],
      [new SchedulerNextRunUnresolvableError('cron'), 'SCHEDULED_TASK_NEXT_RUN_UNRESOLVABLE', 'SchedulerNextRunUnresolvableError'],
      [new SchedulerDispatcherRegistrationError(), 'SCHEDULED_TASK_DISPATCHER_REQUIRED', 'SchedulerDispatcherRegistrationError'],
      [new SchedulerScopeRequiredError(), 'SCHEDULED_TASK_SCOPE_REQUIRED', 'SchedulerScopeRequiredError'],
      [new SchedulerRunTimeoutError(5_000), 'SCHEDULED_TASK_RUN_TIMEOUT', 'SchedulerRunTimeoutError'],
    ];

    for (const [error, code, name] of cases) {
      expect(error).toBeInstanceOf(SchedulerError);
      expect(error).toBeInstanceOf(Error);
      expect(error.code).toBe(code);
      expect(error.name).toBe(name);
    }
  });

  it('keeps every message actionable for the operator', () => {
    expect(new SchedulerScheduleInvalidError('later maybe', 'Provide a cron expression.').message)
      .toBe('Invalid schedule payload: later maybe. Provide a cron expression.');
    expect(new SchedulerNextRunUnresolvableError('cron').message)
      .toBe('Could not calculate the next schedule execution for cron.');
    expect(new SchedulerDispatcherRegistrationError().message)
      .toBe('A delivery channel name is required to register a dispatcher.');
    expect(new SchedulerScopeRequiredError().message)
      .toBe('A scope tag is required to freeze scheduled tasks.');
    expect(new SchedulerRunTimeoutError(5_000).message)
      .toBe('Automation run exceeded budget maxRuntimeMs=5000.');
  });

  it('retains the offending payload and the resolution hint for boundary reporting', () => {
    const error = new SchedulerScheduleInvalidError('garbage', 'Use JSON.');
    expect(error.payload).toBe('garbage');
    expect(error.resolutionHint).toBe('Use JSON.');
  });

  it('exposes the budget that produced a timeout', () => {
    expect(new SchedulerRunTimeoutError(12_345).budgetMs).toBe(12_345);
  });
});

describe('isSchedulerRunTimeout', () => {
  it('narrows only the typed timeout', () => {
    expect(isSchedulerRunTimeout(new SchedulerRunTimeoutError(1))).toBe(true);
    expect(isSchedulerRunTimeout(new Error('boom'))).toBe(false);
    expect(isSchedulerRunTimeout('timeout')).toBe(false);
    expect(isSchedulerRunTimeout(undefined)).toBe(false);
  });

  it('survives a cross-realm error that only looks like one', () => {
    const lookalike = Object.assign(new Error('Automation run exceeded budget maxRuntimeMs=1.'), {
      name: 'SchedulerRunTimeoutError',
      budgetMs: 1,
    });
    expect(isSchedulerRunTimeout(lookalike)).toBe(false);
  });
});