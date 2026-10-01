/**
 * Generic Execution Circuit Breaker for Orchestrator and Agent Execution Loops.
 *
 * Implements a finite-state machine with three distinct states:
 * - CLOSED: Normal execution permitted. Consecutive failures are tracked.
 * - OPEN: Tripped when consecutive failures reach failureThreshold. Operations fail fast.
 * - HALF_OPEN: Entered automatically after cooldownMs has elapsed. Allows canary trials to verify recovery.
 */

export type CircuitBreakerState = 'CLOSED' | 'HALF_OPEN' | 'OPEN';

export interface ExecutionCircuitBreakerOptions {
  readonly failureThreshold?: number;
  readonly cooldownMs?: number;
  readonly halfOpenSuccessThreshold?: number;
  readonly clock?: () => number;
  readonly onStateChange?: (
    from: CircuitBreakerState,
    to: CircuitBreakerState,
    key: string,
    reason: string,
  ) => void;
  readonly onTrip?: (key: string, consecutiveFailures: number, lastError?: Error) => void;
  readonly onReset?: (key: string) => void;
}

export interface CircuitStateSnapshot {
  readonly state: CircuitBreakerState;
  readonly consecutiveFailures: number;
  readonly consecutiveSuccesses: number;
  readonly lastFailureTime: number | null;
  readonly cooldownRemainingMs: number;
  readonly reflectionPrompt: string | null;
}

export class ExecutionCircuitBreakerOpenError extends Error {
  public readonly code = 'ERR_EXECUTION_CIRCUIT_BREAKER_OPEN';
  public readonly key: string;
  public readonly consecutiveFailures: number;
  public readonly cooldownRemainingMs: number;
  public readonly reflectionPrompt: string;

  constructor(
    key: string,
    consecutiveFailures: number,
    cooldownRemainingMs: number,
    reflectionPrompt: string,
  ) {
    super(
      `Execution Circuit Breaker is OPEN for "${key}". Blocked after ${consecutiveFailures} consecutive failure(s). Cooldown remaining: ${Math.ceil(
        cooldownRemainingMs / 1000,
      )}s. Reflection: ${reflectionPrompt}`,
    );
    this.name = 'ExecutionCircuitBreakerOpenError';
    this.key = key;
    this.consecutiveFailures = consecutiveFailures;
    this.cooldownRemainingMs = cooldownRemainingMs;
    this.reflectionPrompt = reflectionPrompt;
  }
}

interface InternalCircuitState {
  state: CircuitBreakerState;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  lastFailureTime: number | null;
  lastError?: Error;
}

const DEFAULT_FAILURE_THRESHOLD = 3;
const DEFAULT_COOLDOWN_MS = 30000;
const DEFAULT_HALF_OPEN_SUCCESS_THRESHOLD = 1;
const DEFAULT_KEY = 'global';

export class ExecutionCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly halfOpenSuccessThreshold: number;
  private readonly clock: () => number;
  private readonly onStateChange?: ExecutionCircuitBreakerOptions['onStateChange'];
  private readonly onTrip?: ExecutionCircuitBreakerOptions['onTrip'];
  private readonly onReset?: ExecutionCircuitBreakerOptions['onReset'];

  private readonly states = new Map<string, InternalCircuitState>();

  constructor(options: ExecutionCircuitBreakerOptions = {}) {
    this.failureThreshold = Math.max(1, options.failureThreshold ?? DEFAULT_FAILURE_THRESHOLD);
    this.cooldownMs = Math.max(100, options.cooldownMs ?? DEFAULT_COOLDOWN_MS);
    this.halfOpenSuccessThreshold = Math.max(
      1,
      options.halfOpenSuccessThreshold ?? DEFAULT_HALF_OPEN_SUCCESS_THRESHOLD,
    );
    this.clock = options.clock ?? (() => Date.now());
    this.onStateChange = options.onStateChange;
    this.onTrip = options.onTrip;
    this.onReset = options.onReset;
  }

  public async execute<T>(operation: () => Promise<T>, key: string = DEFAULT_KEY): Promise<T> {
    const normalizedKey = this.normalizeKey(key);
    this.assertCanExecute(normalizedKey);

    try {
      const result = await operation();
      this.recordSuccess(normalizedKey);
      return result;
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.recordFailure(normalizedKey, err);
      throw err;
    }
  }

  public canExecute(key: string = DEFAULT_KEY): boolean {
    const normalizedKey = this.normalizeKey(key);
    const entry = this.getOrInitState(normalizedKey);
    this.checkCooldownTransition(normalizedKey, entry);
    return entry.state !== 'OPEN';
  }

  public recordSuccess(key: string = DEFAULT_KEY): void {
    const normalizedKey = this.normalizeKey(key);
    const entry = this.getOrInitState(normalizedKey);
    this.checkCooldownTransition(normalizedKey, entry);

    if (entry.state === 'HALF_OPEN') {
      entry.consecutiveSuccesses += 1;
      if (entry.consecutiveSuccesses >= this.halfOpenSuccessThreshold) {
        this.transitionState(
          normalizedKey,
          entry,
          'CLOSED',
          `Recovered in HALF_OPEN after ${entry.consecutiveSuccesses} successful trial(s)`,
        );
        entry.consecutiveFailures = 0;
        entry.consecutiveSuccesses = 0;
        entry.lastFailureTime = null;
        entry.lastError = undefined;
        this.onReset?.(normalizedKey);
      }
    } else if (entry.state === 'CLOSED') {
      entry.consecutiveFailures = 0;
      entry.consecutiveSuccesses += 1;
    }
  }

  public recordFailure(key: string = DEFAULT_KEY, error?: Error): void {
    const normalizedKey = this.normalizeKey(key);
    const entry = this.getOrInitState(normalizedKey);
    const now = this.clock();

    entry.lastFailureTime = now;
    entry.lastError = error;
    entry.consecutiveFailures += 1;
    entry.consecutiveSuccesses = 0;

    if (entry.state === 'CLOSED') {
      if (entry.consecutiveFailures >= this.failureThreshold) {
        this.transitionState(
          normalizedKey,
          entry,
          'OPEN',
          `Tripped: reached ${entry.consecutiveFailures} consecutive failure(s)`,
        );
        this.onTrip?.(normalizedKey, entry.consecutiveFailures, error);
      }
    } else if (entry.state === 'HALF_OPEN') {
      this.transitionState(
        normalizedKey,
        entry,
        'OPEN',
        `Tripped in HALF_OPEN: trial execution failed (${error?.message || 'unknown error'})`,
      );
      this.onTrip?.(normalizedKey, entry.consecutiveFailures, error);
    }
  }

  public getSnapshot(key: string = DEFAULT_KEY): CircuitStateSnapshot {
    const normalizedKey = this.normalizeKey(key);
    const entry = this.getOrInitState(normalizedKey);
    this.checkCooldownTransition(normalizedKey, entry);

    const now = this.clock();
    let cooldownRemainingMs = 0;
    if (entry.state === 'OPEN' && entry.lastFailureTime !== null) {
      const elapsed = now - entry.lastFailureTime;
      cooldownRemainingMs = Math.max(0, this.cooldownMs - elapsed);
    }

    return {
      state: entry.state,
      consecutiveFailures: entry.consecutiveFailures,
      consecutiveSuccesses: entry.consecutiveSuccesses,
      lastFailureTime: entry.lastFailureTime,
      cooldownRemainingMs,
      reflectionPrompt: this.buildReflectionPrompt(normalizedKey, entry),
    };
  }

  public getReflectionPrompt(key: string = DEFAULT_KEY): string | null {
    const normalizedKey = this.normalizeKey(key);
    const entry = this.getOrInitState(normalizedKey);
    this.checkCooldownTransition(normalizedKey, entry);
    return this.buildReflectionPrompt(normalizedKey, entry);
  }

  public reset(key: string = DEFAULT_KEY): void {
    const normalizedKey = this.normalizeKey(key);
    const entry = this.getOrInitState(normalizedKey);
    if (entry.state !== 'CLOSED') {
      this.transitionState(normalizedKey, entry, 'CLOSED', 'Manual circuit reset requested');
    }
    entry.consecutiveFailures = 0;
    entry.consecutiveSuccesses = 0;
    entry.lastFailureTime = null;
    entry.lastError = undefined;
    this.onReset?.(normalizedKey);
  }

  public resetAll(): void {
    for (const key of this.states.keys()) {
      this.reset(key);
    }
  }

  private assertCanExecute(key: string): void {
    const entry = this.getOrInitState(key);
    this.checkCooldownTransition(key, entry);

    if (entry.state === 'OPEN') {
      const now = this.clock();
      const elapsed = entry.lastFailureTime !== null ? now - entry.lastFailureTime : 0;
      const cooldownRemaining = Math.max(0, this.cooldownMs - elapsed);
      const prompt =
        this.buildReflectionPrompt(key, entry) ||
        `Execution for "${key}" is currently blocked by circuit breaker. Select an alternative tool or parameter set.`;
      throw new ExecutionCircuitBreakerOpenError(
        key,
        entry.consecutiveFailures,
        cooldownRemaining,
        prompt,
      );
    }
  }

  private checkCooldownTransition(key: string, entry: InternalCircuitState): void {
    if (entry.state !== 'OPEN') return;
    if (entry.lastFailureTime === null) return;

    const now = this.clock();
    const elapsed = now - entry.lastFailureTime;
    if (elapsed >= this.cooldownMs) {
      this.transitionState(
        key,
        entry,
        'HALF_OPEN',
        `Cooldown of ${this.cooldownMs}ms elapsed, entering trial phase`,
      );
      entry.consecutiveSuccesses = 0;
    }
  }

  private transitionState(
    key: string,
    entry: InternalCircuitState,
    next: CircuitBreakerState,
    reason: string,
  ): void {
    const prev = entry.state;
    if (prev === next) return;
    entry.state = next;
    this.onStateChange?.(prev, next, key, reason);
  }

  private getOrInitState(key: string): InternalCircuitState {
    let entry = this.states.get(key);
    if (!entry) {
      entry = {
        state: 'CLOSED',
        consecutiveFailures: 0,
        consecutiveSuccesses: 0,
        lastFailureTime: null,
      };
      this.states.set(key, entry);
    }
    return entry;
  }

  private buildReflectionPrompt(key: string, entry: InternalCircuitState): string | null {
    if (entry.state === 'CLOSED') return null;

    const reason = entry.lastError?.message ? ` Last error: "${entry.lastError.message}".` : '';
    if (entry.state === 'OPEN') {
      return (
        `Circuit breaker tripped for action/tool "${key}" after ${entry.consecutiveFailures} consecutive failures.${reason} ` +
        `Do NOT retry this exact action again. Stop repeating identical parameters. Evaluate alternative tools, inspect prerequisite resources, or gracefully report the limitation.`
      );
    }

    return (
      `Circuit breaker is in trial recovery (HALF_OPEN) for "${key}".${reason} ` +
      `Proceed with caution using minimal and validated input parameters.`
    );
  }

  private normalizeKey(key: string): string {
    const trimmed = key.trim().toLowerCase();
    return trimmed.length > 0 ? trimmed : DEFAULT_KEY;
  }
}
