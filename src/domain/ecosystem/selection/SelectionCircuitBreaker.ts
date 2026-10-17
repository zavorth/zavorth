/**
 * SelectionPlane primitive 4/5 (Phase P0).
 *
 * Per-candidate circuit breaker adapted from the established Zavorth state
 * machine (CLOSED -> OPEN -> HALF_OPEN -> CLOSED, as in the domain/execution
 * ExecutionCircuitBreaker): after the configured number of consecutive
 * failures (default 2) the candidate enters quarantine for the cooldown
 * window; once the cooldown elapses a single probe is allowed (HALF_OPEN)
 * before the circuit closes again. The clock is injectable so Jest stays
 * fully deterministic.
 */
export type SelectionCircuitState = 'CLOSED' | 'HALF_OPEN' | 'OPEN';

export interface SelectionCircuitBreakerOptions {
  readonly failureThreshold?: number;
  readonly cooldownMs?: number;
  readonly now?: () => number;
}

interface CircuitRecord {
  consecutiveFailures: number;
  state: SelectionCircuitState;
  openedAt: number;
}

export class SelectionCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly circuits = new Map<string, CircuitRecord>();

  constructor(options: SelectionCircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 2;
    this.cooldownMs = options.cooldownMs ?? 30_000;
    this.now = options.now ?? Date.now;
  }

  /** A success resets the streak and closes the circuit from any state. */
  public recordSuccess(capabilityId: string): void {
    const record = this.circuits.get(capabilityId);
    if (!record) {
      return;
    }
    record.consecutiveFailures = 0;
    record.state = 'CLOSED';
    record.openedAt = 0;
  }

  /**
   * A failure increments the streak; reaching the threshold opens the
   * circuit. A failed HALF_OPEN probe re-opens immediately (streak was
   * never reset), preserving single-probe semantics.
   */
  public recordFailure(capabilityId: string): void {
    const record = this.recordFor(capabilityId);
    record.consecutiveFailures += 1;
    if (record.consecutiveFailures >= this.failureThreshold) {
      record.state = 'OPEN';
      record.openedAt = this.now();
    }
  }

  /**
   * Quarantine verdict: true only while OPEN and inside the cooldown
   * window. Once the cooldown elapses the circuit moves to HALF_OPEN and
   * a single probe is allowed.
   */
  public isQuarantined(capabilityId: string): boolean {
    const record = this.circuits.get(capabilityId);
    if (!record) {
      return false;
    }
    if (record.state === 'OPEN') {
      if (this.now() - record.openedAt >= this.cooldownMs) {
        record.state = 'HALF_OPEN';
        return false;
      }
      return true;
    }
    return false;
  }

  public getCircuitState(capabilityId: string): SelectionCircuitState {
    return this.circuits.get(capabilityId)?.state ?? 'CLOSED';
  }

  public reset(capabilityId?: string): void {
    if (capabilityId === undefined) {
      this.circuits.clear();
      return;
    }
    this.circuits.delete(capabilityId);
  }

  private recordFor(capabilityId: string): CircuitRecord {
    let record = this.circuits.get(capabilityId);
    if (!record) {
      record = { consecutiveFailures: 0, state: 'CLOSED', openedAt: 0 };
      this.circuits.set(capabilityId, record);
    }
    return record;
  }
}
