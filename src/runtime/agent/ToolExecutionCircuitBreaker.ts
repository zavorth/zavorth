import * as crypto from 'node:crypto';
import { asErrorLike } from '../../utils/errorLike.js';
import {
  SentinelOperationalGuard,
  type LoopEvaluationResult,
  type ToolCallRecord,
} from '../../security/sentinel/SentinelOperationalGuard.js';
import { getSentinelHarness } from '../../security/sentinel/SentinelHarnessComposition.js';

export interface ToolExecutionErrorRecord {
  readonly toolName: string;
  readonly errorSignature: string;
  readonly rawError: string;
  readonly consecutiveCount: number;
  readonly firstSeenAt: number;
  readonly lastSeenAt: number;
  readonly tripped: boolean;
}

export interface ToolCircuitBreakerCheckResult {
  readonly tripped: boolean;
  readonly reason: string | null;
  readonly record?: ToolExecutionErrorRecord;
  readonly reflectionPrompt?: string;
}

export interface ToolCircuitBreakerOptions {
  readonly failureThreshold?: number;
  readonly now?: () => number;
  readonly guard?: SentinelOperationalGuard;
}

const DEFAULT_FAILURE_THRESHOLD = 3;

/**
 * Repetitive Tool Execution Circuit Breaker.
 * Upgraded to integrate with Super Sentinel Operational Guard, preventing runaway loops
 * and token burn across consecutive errors, identical calls, and semantic cyclic patterns.
 */
export class ToolExecutionCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly now: () => number;
  private readonly recordsByTool = new Map<string, ToolExecutionErrorRecord>();
  private readonly operationalGuard: SentinelOperationalGuard;

  constructor(options: ToolCircuitBreakerOptions = {}) {
    const threshold = Number(options.failureThreshold);
    this.failureThreshold = Number.isFinite(threshold) && threshold > 0
      ? Math.floor(threshold)
      : DEFAULT_FAILURE_THRESHOLD;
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
        { failureThreshold: this.failureThreshold },
        daemon,
      );
    }
  }

  public check(toolName: string): ToolCircuitBreakerCheckResult {
    // 1. Check local error records
    const record = this.recordsByTool.get(toolName);
    if (record?.tripped) {
      return {
        tripped: true,
        reason: `Tool "${toolName}" is paused after ${record.consecutiveCount} consecutive identical errors: "${record.rawError}". Task paused to prevent token burn.`,
        record,
        reflectionPrompt: `[Circuit Breaker Active] Tool "${toolName}" has failed repeatedly with the same error signature. Adapt your approach or use an alternative tool.`,
      };
    }

    // 2. Delegate to Super Sentinel Operational Guard
    const guardCheck = this.operationalGuard.check(toolName);
    if (guardCheck.tripped) {
      return {
        tripped: true,
        reason: guardCheck.reason,
        record: guardCheck.record,
        reflectionPrompt: guardCheck.reflectionPrompt,
      };
    }

    return {
      tripped: false,
      reason: null,
    };
  }

  /**
   * Evaluates an in-flight tool call (with arguments) proactively before execution.
   */
  public evaluateCall(call: ToolCallRecord): LoopEvaluationResult {
    return this.operationalGuard.evaluateCall(call);
  }

  public recordSuccess(toolName: string): void {
    this.recordsByTool.delete(toolName);
    this.operationalGuard.recordSuccess(toolName);
  }

  public recordFailure(toolName: string, error: unknown): ToolExecutionErrorRecord {
    const err = asErrorLike(error);
    const rawError = String(err.message || error || 'Unknown tool execution failure').trim();
    const signature = this.computeErrorSignature(rawError);
    const currentTime = this.now();

    const existing = this.recordsByTool.get(toolName);

    let consecutiveCount = 1;
    let firstSeenAt = currentTime;

    if (existing && existing.errorSignature === signature) {
      consecutiveCount = existing.consecutiveCount + 1;
      firstSeenAt = existing.firstSeenAt;
    }

    const tripped = consecutiveCount >= this.failureThreshold;

    const record: ToolExecutionErrorRecord = {
      toolName,
      errorSignature: signature,
      rawError,
      consecutiveCount,
      firstSeenAt,
      lastSeenAt: currentTime,
      tripped,
    };

    this.recordsByTool.set(toolName, record);
    this.operationalGuard.recordFailure(toolName, error);

    return record;
  }

  public reset(toolName?: string): void {
    if (toolName) {
      this.recordsByTool.delete(toolName);
      this.operationalGuard.reset(toolName);
    } else {
      this.recordsByTool.clear();
      this.operationalGuard.reset();
    }
  }

  public getRecord(toolName: string): ToolExecutionErrorRecord | null {
    return this.recordsByTool.get(toolName) || null;
  }

  public getOperationalGuard(): SentinelOperationalGuard {
    return this.operationalGuard;
  }

  private computeErrorSignature(rawError: string): string {
    const normalized = rawError
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .slice(0, 200)
      .trim();
    return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
  }
}
