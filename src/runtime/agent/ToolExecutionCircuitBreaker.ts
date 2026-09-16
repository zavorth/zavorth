import * as crypto from 'node:crypto';
import { asErrorLike } from '../../utils/errorLike.js';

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
}

export interface ToolCircuitBreakerOptions {
  readonly failureThreshold?: number;
  readonly now?: () => number;
}

const DEFAULT_FAILURE_THRESHOLD = 3;

/**
 * Repetitive Tool Execution Circuit Breaker.
 * Prevents runaway loops and token burn when a tool fails 3 consecutive times with the same error.
 */
export class ToolExecutionCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly now: () => number;
  private readonly recordsByTool = new Map<string, ToolExecutionErrorRecord>();

  constructor(options: ToolCircuitBreakerOptions = {}) {
    const threshold = Number(options.failureThreshold);
    this.failureThreshold = Number.isFinite(threshold) && threshold > 0
      ? Math.floor(threshold)
      : DEFAULT_FAILURE_THRESHOLD;
    this.now = options.now || (() => Date.now());
  }

  public check(toolName: string): ToolCircuitBreakerCheckResult {
    const record = this.recordsByTool.get(toolName);
    if (record?.tripped) {
      return {
        tripped: true,
        reason: `Tool "${toolName}" is paused after ${record.consecutiveCount} consecutive identical errors: "${record.rawError}". Task paused to prevent token burn.`,
        record,
      };
    }
    return {
      tripped: false,
      reason: null,
    };
  }

  public recordSuccess(toolName: string): void {
    this.recordsByTool.delete(toolName);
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
    return record;
  }

  public reset(toolName?: string): void {
    if (toolName) {
      this.recordsByTool.delete(toolName);
    } else {
      this.recordsByTool.clear();
    }
  }

  public getRecord(toolName: string): ToolExecutionErrorRecord | null {
    return this.recordsByTool.get(toolName) || null;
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
