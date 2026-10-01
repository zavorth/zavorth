import { createHash } from 'node:crypto';
import { asErrorLike } from '../../utils/errorLike.js';
import { logger } from '../../logger.js';
import type { ZavorthSentinelDaemon } from './ZavorthSentinelDaemon.js';

export type CircuitBreakerState = 'CLOSED' | 'HALF_OPEN' | 'OPEN';

export interface ToolCallRecord {
  readonly toolName: string;
  readonly args: Record<string, unknown>;
  readonly timestamp?: number;
  readonly callId?: string;
}

export interface LoopEvaluationResult {
  readonly action: 'ALLOW' | 'WARN' | 'BLOCK';
  readonly circuitState: CircuitBreakerState;
  readonly loopPatternDetected?: 'IDENTICAL_REPEAT' | 'CYCLIC_SEQUENCE' | 'SEMANTIC_SIMILARITY' | 'CONSECUTIVE_ERRORS';
  readonly cycleLength?: number;
  readonly confidenceScore: number;
  readonly reflectionPrompt?: string;
}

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

export interface SentinelOperationalGuardConfig {
  readonly maxConsecutiveIdentical?: number;
  readonly warnConsecutiveIdentical?: number;
  readonly maxCycleRepetitions?: number;
  readonly semanticSimilarityThreshold?: number;
  readonly maxConsecutiveSimilar?: number;
  readonly failureThreshold?: number;
  readonly windowSize?: number;
  readonly halfOpenSuccessThreshold?: number;
}

interface NormalizedCallEntry {
  readonly toolName: string;
  readonly args: Record<string, unknown>;
  readonly canonicalArgsJson: string;
  readonly argsHash: string;
  readonly signature: string;
  readonly timestamp: number;
  readonly callId?: string;
}

/**
 * Super Sentinel Operational Guard.
 * Unified operational governance and circuit breaker engine combining reactive error
 * tracking with proactive semantic loop detection, cyclic sequence analysis, and
 * agentic reflection prompts.
 */
export class SentinelOperationalGuard {
  private readonly maxConsecutiveIdentical: number;
  private readonly warnConsecutiveIdentical: number;
  private readonly maxCycleRepetitions: number;
  private readonly semanticSimilarityThreshold: number;
  private readonly maxConsecutiveSimilar: number;
  private readonly failureThreshold: number;
  private readonly windowSize: number;
  private readonly halfOpenSuccessThreshold: number;

  private circuitState: CircuitBreakerState = 'CLOSED';
  private history: NormalizedCallEntry[] = [];
  private consecutiveHalfOpenSuccesses = 0;
  private readonly recordsByTool = new Map<string, ToolExecutionErrorRecord>();
  private readonly daemon?: ZavorthSentinelDaemon;

  constructor(
    config?: SentinelOperationalGuardConfig,
    daemon?: ZavorthSentinelDaemon,
  ) {
    this.maxConsecutiveIdentical = config?.maxConsecutiveIdentical ?? 3;
    this.warnConsecutiveIdentical = config?.warnConsecutiveIdentical ?? 2;
    this.maxCycleRepetitions = config?.maxCycleRepetitions ?? 2;
    this.semanticSimilarityThreshold = config?.semanticSimilarityThreshold ?? 0.85;
    this.maxConsecutiveSimilar = config?.maxConsecutiveSimilar ?? 3;
    this.failureThreshold = config?.failureThreshold ?? 3;
    this.windowSize = config?.windowSize ?? 30;
    this.halfOpenSuccessThreshold = config?.halfOpenSuccessThreshold ?? 1;
    this.daemon = daemon;
  }

  /**
   * Evaluates an in-flight tool call against history before execution.
   */
  public evaluateCall(call: ToolCallRecord): LoopEvaluationResult {
    const canonicalArgsJson = SentinelOperationalGuard.canonicalizeArgs(call.args);
    const argsHash = SentinelOperationalGuard.computeSha256(canonicalArgsJson);
    const signature = `${call.toolName}:${argsHash}`;

    const currentEntry: NormalizedCallEntry = {
      toolName: call.toolName,
      args: call.args,
      canonicalArgsJson,
      argsHash,
      signature,
      timestamp: call.timestamp || Date.now(),
      callId: call.callId,
    };

    // If global circuit is OPEN, block immediately
    if (this.circuitState === 'OPEN') {
      return {
        action: 'BLOCK',
        circuitState: 'OPEN',
        confidenceScore: 1.0,
        reflectionPrompt:
          `Operational Circuit Breaker is OPEN. Execution of tool '${call.toolName}' is suspended. ` +
          `Please pause, inspect prior errors or feedback, and adjust your plan.`,
      };
    }

    // 1. Check for consecutive identical calls
    const identicalCount = this.countTrailingIdentical(signature) + 1;
    if (identicalCount >= this.maxConsecutiveIdentical) {
      this.tripCircuit('IDENTICAL_REPEAT', call.toolName, `Repeated identical call ${identicalCount} times`);
      this.appendToHistory(currentEntry);
      return {
        action: 'BLOCK',
        circuitState: 'OPEN',
        loopPatternDetected: 'IDENTICAL_REPEAT',
        confidenceScore: 1.0,
        reflectionPrompt:
          `Loop Breaker Triggered: You have called '${call.toolName}' with identical arguments ` +
          `${identicalCount} times consecutively. Execution is paused to prevent token burn. ` +
          `Reflect on why previous attempts failed and adapt your parameters or choose another tool.`,
      };
    }

    if (identicalCount >= this.warnConsecutiveIdentical) {
      this.circuitState = 'HALF_OPEN';
      this.appendToHistory(currentEntry);
      return {
        action: 'WARN',
        circuitState: 'HALF_OPEN',
        loopPatternDetected: 'IDENTICAL_REPEAT',
        confidenceScore: 0.85,
        reflectionPrompt:
          `Loop Warning: You have called '${call.toolName}' with identical arguments ` +
          `${identicalCount} times consecutively. Verify you are making tangible progress before repeating.`,
      };
    }

    // 2. Check for cyclic sequence patterns (periods 2 to 5)
    const sequenceWithCurrent = [...this.history, currentEntry];
    const cyclicMatch = this.detectCyclicSequence(sequenceWithCurrent);
    if (cyclicMatch) {
      this.tripCircuit(
        'CYCLIC_SEQUENCE',
        call.toolName,
        `Cyclic pattern of period ${cyclicMatch.period} repeated ${cyclicMatch.repetitions} times`,
      );
      this.appendToHistory(currentEntry);
      const sequenceNames = cyclicMatch.pattern.map((entry) => entry.toolName).join(' -> ');
      return {
        action: 'BLOCK',
        circuitState: 'OPEN',
        loopPatternDetected: 'CYCLIC_SEQUENCE',
        cycleLength: cyclicMatch.period,
        confidenceScore: 0.95,
        reflectionPrompt:
          `Cyclic Sequence Blocked: An alternating tool sequence of period ${cyclicMatch.period} ` +
          `(${sequenceNames}) has repeated ${cyclicMatch.repetitions} times. ` +
          `Break this cycle immediately and switch to a different problem-solving strategy.`,
      };
    }

    // 3. Check for high semantic similarity (e.g. minor whitespace / numeric arg tweaks)
    const semanticMatch = this.evaluateSemanticSimilarity(currentEntry);
    if (semanticMatch.consecutiveSimilar >= this.maxConsecutiveSimilar) {
      this.tripCircuit(
        'SEMANTIC_SIMILARITY',
        call.toolName,
        `Semantic similarity loop: ${semanticMatch.consecutiveSimilar} calls with ${Math.round(semanticMatch.maxSimilarity * 100)}% similarity`,
      );
      this.appendToHistory(currentEntry);
      return {
        action: 'BLOCK',
        circuitState: 'OPEN',
        loopPatternDetected: 'SEMANTIC_SIMILARITY',
        confidenceScore: semanticMatch.maxSimilarity,
        reflectionPrompt:
          `Semantic Loop Blocked: Tool '${call.toolName}' was invoked ${semanticMatch.consecutiveSimilar} ` +
          `times consecutively with near-identical arguments (${Math.round(semanticMatch.maxSimilarity * 100)}% similarity). ` +
          `Stop minor parameter variations and re-evaluate your approach.`,
      };
    }

    if (
      semanticMatch.consecutiveSimilar >= 2 &&
      semanticMatch.maxSimilarity >= this.semanticSimilarityThreshold
    ) {
      this.circuitState = 'HALF_OPEN';
      this.appendToHistory(currentEntry);
      return {
        action: 'WARN',
        circuitState: 'HALF_OPEN',
        loopPatternDetected: 'SEMANTIC_SIMILARITY',
        confidenceScore: semanticMatch.maxSimilarity,
        reflectionPrompt:
          `Semantic Similarity Warning: Consecutive invocations of '${call.toolName}' share high argument similarity ` +
          `(${Math.round(semanticMatch.maxSimilarity * 100)}%). Ensure that meaningful forward progress is occurring.`,
      };
    }

    // Normal progression
    this.appendToHistory(currentEntry);
    return {
      action: 'ALLOW',
      circuitState: this.circuitState,
      confidenceScore: 0.0,
    };
  }

  /**
   * Pre-check for a tool before execution (checks for past consecutive identical errors).
   */
  public check(toolName: string): ToolCircuitBreakerCheckResult {
    const record = this.recordsByTool.get(toolName);
    if (record?.tripped) {
      const reason = `Tool "${toolName}" is paused after ${record.consecutiveCount} consecutive identical errors: "${record.rawError}".`;
      return {
        tripped: true,
        reason,
        record,
        reflectionPrompt: `[Circuit Breaker Active] ${reason} Adapt your approach or use an alternative tool.`,
      };
    }
    return { tripped: false, reason: null, record };
  }

  /**
   * Records a successful tool execution.
   */
  public recordSuccess(toolName: string): void {
    this.recordsByTool.delete(toolName);
    const hasAnyTripped = Array.from(this.recordsByTool.values()).some((r) => r.tripped);
    if (!hasAnyTripped && this.circuitState === 'OPEN') {
      this.circuitState = 'CLOSED';
    }
    if (this.circuitState === 'HALF_OPEN') {
      this.consecutiveHalfOpenSuccesses += 1;
      if (this.consecutiveHalfOpenSuccesses >= this.halfOpenSuccessThreshold) {
        this.circuitState = 'CLOSED';
        this.consecutiveHalfOpenSuccesses = 0;
      }
    }
  }

  /**
   * Records a tool execution failure with normalized error signature.
   */
  public recordFailure(toolName: string, error: unknown): ToolCircuitBreakerCheckResult {
    const err = asErrorLike(error);
    const rawError = String(err.message || error || 'Unknown tool failure').trim();
    const signature = this.computeErrorSignature(rawError);
    const currentTime = Date.now();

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

    if (tripped) {
      this.tripCircuit('CONSECUTIVE_ERRORS', toolName, `Consecutive identical errors (${consecutiveCount}x): ${rawError}`);
      return {
        tripped: true,
        reason: `Tool "${toolName}" tripped circuit breaker after ${consecutiveCount} consecutive identical errors.`,
        record,
        reflectionPrompt:
          `[CIRCUIT BREAKER ALERT] Tool "${toolName}" has failed ${consecutiveCount} consecutive times with the exact same error. ` +
          `Do not repeat this tool call. Analyze the root cause and choose an alternative path.`,
      };
    }

    if (this.circuitState === 'HALF_OPEN') {
      this.tripCircuit('CONSECUTIVE_ERRORS', toolName, `Failure during HALF_OPEN canary trial: ${rawError}`);
    }

    return { tripped: false, reason: null, record };
  }

  /**
   * Resets the circuit state and optionally clears records for a specific tool.
   */
  public reset(toolName?: string): void {
    if (toolName) {
      this.recordsByTool.delete(toolName);
      const hasAnyTripped = Array.from(this.recordsByTool.values()).some((r) => r.tripped);
      if (!hasAnyTripped) {
        this.circuitState = 'CLOSED';
      }
    } else {
      this.circuitState = 'CLOSED';
      this.history = [];
      this.recordsByTool.clear();
      this.consecutiveHalfOpenSuccesses = 0;
    }
  }

  public getCircuitState(): CircuitBreakerState {
    return this.circuitState;
  }

  private tripCircuit(pattern: string, toolName: string, details: string): void {
    this.circuitState = 'OPEN';
    this.consecutiveHalfOpenSuccesses = 0;
    logger.warn('[SentinelOperationalGuard] Circuit breaker tripped', { pattern, toolName, details });

    if (this.daemon) {
      this.daemon.recordViolation({
        timestamp: new Date().toISOString(),
        source: 'SentinelOperationalGuard',
        target: toolName,
        reason: `Operational governance trip: ${pattern}`,
        details: { pattern, details },
      });
    }
  }

  private countTrailingIdentical(signature: string): number {
    let count = 0;
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].signature === signature) {
        count += 1;
      } else {
        break;
      }
    }
    return count;
  }

  private detectCyclicSequence(entries: NormalizedCallEntry[]): {
    period: number;
    repetitions: number;
    pattern: NormalizedCallEntry[];
  } | null {
    const maxPeriod = Math.min(5, Math.floor(entries.length / this.maxCycleRepetitions));
    for (let period = 2; period <= maxPeriod; period++) {
      const requiredLength = period * this.maxCycleRepetitions;
      if (entries.length < requiredLength) {
        continue;
      }
      const slice = entries.slice(-requiredLength);
      const basePattern = slice.slice(0, period);

      let isMatch = true;
      for (let rep = 1; rep < this.maxCycleRepetitions; rep++) {
        for (let offset = 0; offset < period; offset++) {
          const expected = basePattern[offset];
          const actual = slice[rep * period + offset];
          if (expected.signature !== actual.signature) {
            isMatch = false;
            break;
          }
        }
        if (!isMatch) break;
      }

      if (isMatch) {
        return {
          period,
          repetitions: this.maxCycleRepetitions,
          pattern: basePattern,
        };
      }
    }
    return null;
  }

  private evaluateSemanticSimilarity(current: NormalizedCallEntry): {
    consecutiveSimilar: number;
    maxSimilarity: number;
  } {
    let consecutiveSimilar = 1;
    let maxSimilarity = 0.0;
    const currentTokens = SentinelOperationalGuard.tokenize(current.canonicalArgsJson);

    for (let i = this.history.length - 1; i >= 0; i--) {
      const prior = this.history[i];
      if (prior.toolName !== current.toolName) {
        break;
      }

      const priorTokens = SentinelOperationalGuard.tokenize(prior.canonicalArgsJson);
      const sim = SentinelOperationalGuard.computeJaccard(currentTokens, priorTokens);

      if (sim >= this.semanticSimilarityThreshold) {
        consecutiveSimilar += 1;
        if (sim > maxSimilarity) maxSimilarity = sim;
      } else {
        break;
      }
    }

    return { consecutiveSimilar, maxSimilarity };
  }

  private appendToHistory(entry: NormalizedCallEntry): void {
    this.history.push(entry);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }
  }

  private computeErrorSignature(rawError: string): string {
    const normalized = rawError
      .toLowerCase()
      .replace(/\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g, '<UUID>')
      .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/g, '<TIMESTAMP>')
      .replace(/\b(?:\d+\.?\d*)\b/g, '<NUM>')
      .replace(/\s+/g, ' ')
      .slice(0, 200)
      .trim();
    return createHash('sha256').update(normalized).digest('hex').slice(0, 16);
  }

  public static canonicalizeArgs(args: Record<string, unknown>): string {
    return JSON.stringify(SentinelOperationalGuard.sortKeysRecursively(args));
  }

  public static sortKeysRecursively(val: unknown): unknown {
    if (val === null || typeof val !== 'object') {
      return val;
    }
    if (Array.isArray(val)) {
      return val.map((item) => SentinelOperationalGuard.sortKeysRecursively(item));
    }
    const record = val as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const result: Record<string, unknown> = {};
    for (const key of sortedKeys) {
      result[key] = SentinelOperationalGuard.sortKeysRecursively(record[key]);
    }
    return result;
  }

  public static computeSha256(data: string): string {
    return createHash('sha256').update(data).digest('hex').slice(0, 16);
  }

  public static tokenize(text: string): Set<string> {
    const tokens = new Set<string>();
    const matches = text.toLowerCase().match(/\b[a-z0-9_-]{2,}\b/g);
    if (matches) {
      for (const m of matches) tokens.add(m);
    }
    return tokens;
  }

  public static computeJaccard(setA: Set<string>, setB: Set<string>): number {
    if (setA.size === 0 && setB.size === 0) return 1.0;
    let intersection = 0;
    for (const item of setA) {
      if (setB.has(item)) intersection++;
    }
    const union = setA.size + setB.size - intersection;
    return union === 0 ? 1.0 : intersection / union;
  }
}
