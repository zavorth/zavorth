import {
  SentinelOperationalGuard,
  type LoopEvaluationResult,
  type ToolCallRecord,
} from '../../../../security/sentinel/SentinelOperationalGuard.js';
import { getSentinelHarness } from '../../../../security/sentinel/SentinelHarnessComposition.js';

/**
 * Single source of truth for circuit records is the SentinelOperationalGuard.
 * The breaker only re-exports its contracts so existing import sites keep
 * working; it holds NO local error-record map.
 */
export type {
  LoopEvaluationResult,
  ToolCallRecord,
  ToolCircuitBreakerCheckResult,
  ToolExecutionErrorRecord,
} from '../../../../security/sentinel/SentinelOperationalGuard.js';

import type {
  ToolCircuitBreakerCheckResult,
  ToolExecutionErrorRecord,
} from '../../../../security/sentinel/SentinelOperationalGuard.js';

export interface ToolCircuitBreakerOptions {
  readonly failureThreshold?: number;
  /** Per-tool OPEN -> HALF_OPEN cooldown window in milliseconds. */
  readonly coolDownMs?: number;
  readonly now?: () => number;
  readonly guard?: SentinelOperationalGuard;
}

/**
 * Repetitive Tool Execution Circuit Breaker.
 *
 * Thin governance facade over the Super Sentinel Operational Guard: the guard
 * owns ALL state (error records, per-tool circuits, loop history, cooldowns).
 * Delegating here instead of mirroring records keeps a single bookkeeping
 * path, so UUID/number-normalized error signatures can never disagree.
 */
export class ToolExecutionCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly now: () => number;
  private readonly operationalGuard: SentinelOperationalGuard;

  constructor(options: ToolCircuitBreakerOptions = {}) {
    const threshold = Number(options.failureThreshold);
    this.failureThreshold = Number.isFinite(threshold) && threshold > 0
      ? Math.floor(threshold)
      : 3;
    this.now = options.now || (() => Date.now());

    if (options.guard) {
      this.operationalGuard = options.guard;
    } else {
      let daemon;
      try {
        daemon = getSentinelHarness().getDaemon();
      } catch {
        daemon = undefined;
      }
      this.operationalGuard = new SentinelOperationalGuard(
        {
          failureThreshold: this.failureThreshold,
          ...(options.coolDownMs !== undefined ? { coolDownMs: options.coolDownMs } : {}),
          now: this.now,
        },
        daemon,
      );
    }
  }

  public check(toolName: string): ToolCircuitBreakerCheckResult {
    return this.operationalGuard.check(toolName);
  }

  /**
   * Evaluates an in-flight tool call (with arguments) proactively before
   * execution. Called from the ToolExecutor pre-flight hot path.
   */
  public evaluateCall(call: ToolCallRecord): LoopEvaluationResult {
    return this.operationalGuard.evaluateCall(call);
  }

  public recordSuccess(toolName: string): void {
    this.operationalGuard.recordSuccess(toolName);
  }

  public recordFailure(toolName: string, error: unknown): ToolExecutionErrorRecord {
    const result = this.operationalGuard.recordFailure(toolName, error);
    if (!result.record) {
      // Contract violation: the guard must always return the recorded entry.
      throw new Error(`Sentinel operational guard returned no failure record for tool "${toolName}".`);
    }
    return result.record;
  }

  public reset(toolName?: string): void {
    this.operationalGuard.reset(toolName);
  }

  public getRecord(toolName: string): ToolExecutionErrorRecord | null {
    return this.operationalGuard.getErrorRecord(toolName);
  }

  public getOperationalGuard(): SentinelOperationalGuard {
    return this.operationalGuard;
  }
}
