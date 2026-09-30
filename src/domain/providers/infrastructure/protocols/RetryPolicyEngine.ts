import type { HostErrorCatalog, RetryClass } from './HostErrorCatalog.js';

/** Growth shapes supported by the runtime retry policy. */
export type RetryDelayMode = 'exponential' | 'linear';

/** Fixed-ladder delay: the schedule rung for the attempt index is the delay. */
export interface RetryScheduleDelayOptions {
  readonly attempt: number;
  readonly scheduleMs: readonly number[];
  /** Upper clamp applied after the ladder. */
  readonly maxDelayMs?: number;
  /** Server-provided hint; a positive value wins over any computed delay. */
  readonly retryAfterMs?: number;
  /** Symmetric jitter fraction in [0, 1]; defaults to 0 so delays stay deterministic. */
  readonly jitterRatio?: number;
  readonly random?: () => number;
}

/** Growth delay: base, multiplier (or linear), and cap drive the delay. */
export interface RetryGrowthDelayOptions {
  readonly baseDelayMs: number;
  /** Zero-based retry index; negative inputs are clamped to the first attempt. */
  readonly attempt: number;
  readonly mode?: RetryDelayMode;
  /** Exponential growth factor; defaults to 2. */
  readonly multiplier?: number;
  /** Upper clamp applied after growth. */
  readonly maxDelayMs?: number;
  /** Server-provided hint; a positive value wins over any computed delay. */
  readonly retryAfterMs?: number;
  /** Symmetric jitter fraction in [0, 1]; defaults to 0 so delays stay deterministic. */
  readonly jitterRatio?: number;
  readonly random?: () => number;
}

export type RetryDelayOptions = RetryScheduleDelayOptions | RetryGrowthDelayOptions;

const DEFAULT_EXPONENTIAL_MULTIPLIER = 2;

function clampAttempt(attempt: number): number {
  return Number.isFinite(attempt) ? Math.max(0, Math.floor(attempt)) : 0;
}

/**
 * Single delay computation for every retry site in the runtime. Sites keep their
 * own base, cap, and growth knobs; only the math lives here.
 */
export function computeRetryDelayMs(options: RetryDelayOptions): number {
  if (options.retryAfterMs !== undefined && options.retryAfterMs > 0) {
    return options.retryAfterMs;
  }
  const attempt = clampAttempt(options.attempt);
  let delay: number;
  if ('scheduleMs' in options) {
    const schedule = options.scheduleMs;
    delay = schedule.length > 0 ? schedule[Math.min(attempt, schedule.length - 1)] : 0;
  } else {
    const base = Math.max(0, options.baseDelayMs || 0);
    if (options.mode === 'linear') {
      delay = base * (attempt + 1);
    } else {
      const multiplier = options.multiplier === undefined
        ? DEFAULT_EXPONENTIAL_MULTIPLIER
        : options.multiplier;
      delay = base * multiplier ** attempt;
    }
  }
  if (options.maxDelayMs !== undefined) {
    delay = Math.min(delay, Math.max(0, options.maxDelayMs));
  }
  const jitterRatio = options.jitterRatio ?? 0;
  if (jitterRatio > 0) {
    const random = options.random ?? Math.random;
    delay = delay * (1 + jitterRatio * (random() * 2 - 1));
  }
  return Math.max(0, delay);
}

export type RetryClassificationReason =
  | 'user_abort'
  | 'context_overflow'
  | 'host_rule'
  | 'status_rule'
  | 'network_error'
  | 'unclassified';

export interface RetryClassificationInput {
  readonly aborted?: boolean;
  readonly contextOverflow?: boolean;
  readonly providerId?: string;
  readonly httpStatus?: number;
  readonly errorCode?: string;
}

export interface RetryClassification {
  readonly retryClass: RetryClass;
  readonly reason: RetryClassificationReason;
  readonly matchedRuleId?: string;
}

const NETWORK_ERROR_CODES: ReadonlySet<string> = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'EPIPE',
]);

function classifyByStatus(httpStatus: number): RetryClassification {
  if (httpStatus === 408 || httpStatus === 429 || httpStatus >= 500) {
    return { retryClass: 'persistent', reason: 'status_rule' };
  }
  return { retryClass: 'terminal', reason: 'status_rule' };
}

/**
 * Precedence: user abort, then real context overflow, then a boundary-scoped host
 * rule, then the generic status table. Transport errno codes classify as network
 * failures when no HTTP status exists.
 */
export function classifyRetry(
  input: RetryClassificationInput,
  catalog?: HostErrorCatalog,
): RetryClassification {
  if (input.aborted) {
    return { retryClass: 'terminal', reason: 'user_abort' };
  }
  if (input.contextOverflow) {
    return { retryClass: 'terminal', reason: 'context_overflow' };
  }
  if (catalog) {
    const rule = catalog.match({
      providerId: input.providerId,
      httpStatus: input.httpStatus,
      errorCode: input.errorCode,
    });
    if (rule) {
      return { retryClass: rule.retryClass, reason: 'host_rule', matchedRuleId: rule.id };
    }
  }
  if (input.httpStatus !== undefined) {
    return classifyByStatus(input.httpStatus);
  }
  if (input.errorCode !== undefined && NETWORK_ERROR_CODES.has(input.errorCode)) {
    return { retryClass: 'persistent', reason: 'network_error' };
  }
  return { retryClass: 'terminal', reason: 'unclassified' };
}

export const DEFAULT_RETRY_BUDGETS: Readonly<Record<RetryClass, number>> = {
  terminal: 0,
  bounded: 3,
  persistent: 8,
};

/** Whether a failure of this class may be retried after the given number of retries. */
export function isWithinRetryBudget(
  retryClass: RetryClass,
  retriesPerformed: number,
  budgets: Partial<Readonly<Record<RetryClass, number>>> = {},
): boolean {
  const budget = budgets[retryClass] ?? DEFAULT_RETRY_BUDGETS[retryClass];
  return retriesPerformed >= 0 && retriesPerformed < budget;
}
