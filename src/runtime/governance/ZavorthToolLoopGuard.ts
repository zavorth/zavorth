import { createHash } from 'node:crypto';

export type CircuitBreakerState = 'CLOSED' | 'HALF_OPEN' | 'OPEN';

export interface ToolCallRecord {
  toolName: string;
  args: Record<string, unknown>;
  timestamp: number;
  callId?: string;
}

export interface LoopEvaluationResult {
  action: 'ALLOW' | 'WARN' | 'BLOCK';
  circuitState: CircuitBreakerState;
  loopPatternDetected?: 'IDENTICAL_REPEAT' | 'CYCLIC_SEQUENCE' | 'SEMANTIC_SIMILARITY';
  cycleLength?: number;
  confidenceScore: number;
  reflectionPrompt?: string;
}

export interface IToolLoopGuard {
  recordAndEvaluate(call: ToolCallRecord): LoopEvaluationResult;
  recordToolSuccess(callId?: string): void;
  recordToolFailure(callId?: string): void;
  reset(agentId?: string): void;
  getCircuitState(): CircuitBreakerState;
}

export interface ToolLoopGuardConfig {
  /** Maximum consecutive identical tool calls before blocking. Default: 3 */
  maxConsecutiveIdentical?: number;
  /** Consecutive identical tool calls before warning (HALF_OPEN). Default: 2 */
  warnConsecutiveIdentical?: number;
  /** Number of full cycle repetitions required to trigger a cyclic loop block. Default: 2 */
  maxCycleRepetitions?: number;
  /** Jaccard similarity threshold for semantic loop detection. Default: 0.85 */
  semanticSimilarityThreshold?: number;
  /** Consecutive similar calls before blocking. Default: 3 */
  maxConsecutiveSimilar?: number;
  /** Sliding history window size. Default: 30 */
  windowSize?: number;
  /** Successful consecutive calls in HALF_OPEN to recover to CLOSED. Default: 1 */
  halfOpenSuccessThreshold?: number;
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
 * Structural and semantic tool loop breaker with a 3-state circuit breaker.
 * Detects identical repeats, cyclic sequences (periods 2-5), and high semantic similarity.
 */
export class ZavorthToolLoopGuard implements IToolLoopGuard {
  private readonly maxConsecutiveIdentical: number;
  private readonly warnConsecutiveIdentical: number;
  private readonly maxCycleRepetitions: number;
  private readonly semanticSimilarityThreshold: number;
  private readonly maxConsecutiveSimilar: number;
  private readonly windowSize: number;
  private readonly halfOpenSuccessThreshold: number;

  private circuitState: CircuitBreakerState = 'CLOSED';
  private history: NormalizedCallEntry[] = [];
  private consecutiveHalfOpenSuccesses = 0;

  constructor(config?: ToolLoopGuardConfig) {
    this.maxConsecutiveIdentical = config?.maxConsecutiveIdentical ?? 3;
    this.warnConsecutiveIdentical = config?.warnConsecutiveIdentical ?? 2;
    this.maxCycleRepetitions = config?.maxCycleRepetitions ?? 2;
    this.semanticSimilarityThreshold = config?.semanticSimilarityThreshold ?? 0.85;
    this.maxConsecutiveSimilar = config?.maxConsecutiveSimilar ?? 3;
    this.windowSize = config?.windowSize ?? 30;
    this.halfOpenSuccessThreshold = config?.halfOpenSuccessThreshold ?? 1;
  }

  /**
   * Evaluates a tool call against historical invocations and updates the circuit state.
   */
  public recordAndEvaluate(call: ToolCallRecord): LoopEvaluationResult {
    const canonicalArgsJson = ZavorthToolLoopGuard.canonicalizeArgs(call.args);
    const argsHash = ZavorthToolLoopGuard.computeSha256(canonicalArgsJson);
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

    // If circuit is already OPEN, block immediately unless reset
    if (this.circuitState === 'OPEN') {
      return {
        action: 'BLOCK',
        circuitState: 'OPEN',
        confidenceScore: 1.0,
        reflectionPrompt:
          `Circuit breaker is OPEN. Further invocations of tool '${call.toolName}' are blocked. ` +
          `Please pause, review previous failure logs or tool outputs, and pivot your strategy.`,
      };
    }

    // 1. Check for identical repeats
    const identicalCount = this.countTrailingIdentical(signature) + 1;
    if (identicalCount >= this.maxConsecutiveIdentical) {
      this.circuitState = 'OPEN';
      this.appendToHistory(currentEntry);
      return {
        action: 'BLOCK',
        circuitState: 'OPEN',
        loopPatternDetected: 'IDENTICAL_REPEAT',
        confidenceScore: 1.0,
        reflectionPrompt:
          `Loop Breaker Triggered: You have called '${call.toolName}' with identical arguments ` +
          `${identicalCount} times consecutively. Further calls with these parameters are blocked. ` +
          `Reflect on why the previous attempts did not yield the desired result and change your parameters or approach.`,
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
          `${identicalCount} times consecutively. Ensure you are not stuck in an unvarying loop.`,
      };
    }

    // 2. Check for cyclic sequence patterns (periods 2 to 5)
    const sequenceWithCurrent = [...this.history, currentEntry];
    const cyclicMatch = this.detectCyclicSequence(sequenceWithCurrent);
    if (cyclicMatch) {
      this.circuitState = 'OPEN';
      this.appendToHistory(currentEntry);
      const sequenceNames = cyclicMatch.pattern.map((entry) => entry.toolName).join(' -> ');
      return {
        action: 'BLOCK',
        circuitState: 'OPEN',
        loopPatternDetected: 'CYCLIC_SEQUENCE',
        cycleLength: cyclicMatch.period,
        confidenceScore: 0.95,
        reflectionPrompt:
          `Cyclic Loop Detected: An alternating tool sequence of period ${cyclicMatch.period} ` +
          `(${sequenceNames}) has repeated ${cyclicMatch.repetitions} times. ` +
          `Break this cycle immediately and switch to a different problem-solving strategy.`,
      };
    }

    // 3. Check for semantic similarity repeats (e.g. minor whitespace / numeric arg tweaks)
    const semanticMatch = this.evaluateSemanticSimilarity(currentEntry);
    if (semanticMatch.consecutiveSimilar >= this.maxConsecutiveSimilar) {
      this.circuitState = 'OPEN';
      this.appendToHistory(currentEntry);
      return {
        action: 'BLOCK',
        circuitState: 'OPEN',
        loopPatternDetected: 'SEMANTIC_SIMILARITY',
        confidenceScore: semanticMatch.maxSimilarity,
        reflectionPrompt:
          `Semantic Loop Detected: Tool '${call.toolName}' was called ${semanticMatch.consecutiveSimilar} ` +
          `times consecutively with near-identical arguments (${Math.round(semanticMatch.maxSimilarity * 100)}% similarity). ` +
          `Stop making trivial parameter variations. Examine why prior outputs did not satisfy the goal.`,
      };
    }

    if (semanticMatch.consecutiveSimilar >= 2 && semanticMatch.maxSimilarity >= this.semanticSimilarityThreshold) {
      this.circuitState = 'HALF_OPEN';
      this.appendToHistory(currentEntry);
      return {
        action: 'WARN',
        circuitState: 'HALF_OPEN',
        loopPatternDetected: 'SEMANTIC_SIMILARITY',
        confidenceScore: semanticMatch.maxSimilarity,
        reflectionPrompt:
          `Semantic Similarity Warning: Consecutive invocations of '${call.toolName}' have high argument similarity ` +
          `(${Math.round(semanticMatch.maxSimilarity * 100)}%). Verify that meaningful progress is occurring.`,
      };
    }

    // Normal successful progression: keep current state or maintain CLOSED
    this.appendToHistory(currentEntry);
    return {
      action: 'ALLOW',
      circuitState: this.circuitState,
      confidenceScore: 0.0,
    };
  }

  /**
   * Records that a tool call succeeded, allowing recovery from HALF_OPEN to CLOSED.
   */
  public recordToolSuccess(_callId?: string): void {
    if (this.circuitState === 'HALF_OPEN') {
      this.consecutiveHalfOpenSuccesses += 1;
      if (this.consecutiveHalfOpenSuccesses >= this.halfOpenSuccessThreshold) {
        this.circuitState = 'CLOSED';
        this.consecutiveHalfOpenSuccesses = 0;
      }
    }
  }

  /**
   * Records that a tool call failed, escalating HALF_OPEN to OPEN if appropriate.
   */
  public recordToolFailure(_callId?: string): void {
    if (this.circuitState === 'HALF_OPEN') {
      this.circuitState = 'OPEN';
      this.consecutiveHalfOpenSuccesses = 0;
    }
  }

  /**
   * Resets the circuit breaker to CLOSED and clears history.
   */
  public reset(_agentId?: string): void {
    this.circuitState = 'CLOSED';
    this.history = [];
    this.consecutiveHalfOpenSuccesses = 0;
  }

  /**
   * Returns the current state of the circuit breaker.
   */
  public getCircuitState(): CircuitBreakerState {
    return this.circuitState;
  }

  /**
   * Returns a copy of recent invocation records.
   */
  public getHistory(): readonly ToolCallRecord[] {
    return this.history.map((entry) => ({
      toolName: entry.toolName,
      args: entry.args,
      timestamp: entry.timestamp,
      callId: entry.callId,
    }));
  }

  /**
   * Normalizes argument objects deterministically by sorting keys recursively.
   */
  public static canonicalizeArgs(args: unknown): string {
    if (args === null || typeof args !== 'object') {
      return JSON.stringify(args ?? null);
    }

    if (Array.isArray(args)) {
      const elements = args.map((item) => ZavorthToolLoopGuard.canonicalizeArgs(item));
      return `[${elements.join(',')}]`;
    }

    const record = args as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const pairs = sortedKeys.map(
      (key) => `${JSON.stringify(key)}:${ZavorthToolLoopGuard.canonicalizeArgs(record[key])}`
    );
    return `{${pairs.join(',')}}`;
  }

  /**
   * Computes Jaccard similarity index based on character 3-grams.
   */
  public static computeSemanticSimilarity(textA: string, textB: string): number {
    if (textA === textB) return 1.0;
    if (!textA || !textB) return 0.0;

    const nGramsA = ZavorthToolLoopGuard.extractNGrams(textA, 3);
    const nGramsB = ZavorthToolLoopGuard.extractNGrams(textB, 3);

    if (nGramsA.size === 0 && nGramsB.size === 0) return 1.0;
    if (nGramsA.size === 0 || nGramsB.size === 0) return 0.0;

    let intersectionCount = 0;
    for (const gram of nGramsA) {
      if (nGramsB.has(gram)) {
        intersectionCount += 1;
      }
    }

    const unionCount = nGramsA.size + nGramsB.size - intersectionCount;
    return unionCount === 0 ? 1.0 : intersectionCount / unionCount;
  }

  private static extractNGrams(text: string, n: number): Set<string> {
    const cleaned = text.toLowerCase().replace(/\s+/g, ' ').trim();
    const grams = new Set<string>();
    if (cleaned.length < n) {
      grams.add(cleaned);
      return grams;
    }
    for (let i = 0; i <= cleaned.length - n; i += 1) {
      grams.add(cleaned.slice(i, i + n));
    }
    return grams;
  }

  private static computeSha256(content: string): string {
    return createHash('sha256').update(content).digest('hex');
  }

  private countTrailingIdentical(signature: string): number {
    let count = 0;
    for (let i = this.history.length - 1; i >= 0; i -= 1) {
      if (this.history[i]?.signature === signature) {
        count += 1;
      } else {
        break;
      }
    }
    return count;
  }

  private detectCyclicSequence(
    sequence: readonly NormalizedCallEntry[]
  ): { period: number; repetitions: number; pattern: NormalizedCallEntry[] } | null {
    const totalLen = sequence.length;

    // Check periods from 2 to 5
    for (let period = 2; period <= 5; period += 1) {
      const minRequired = period * this.maxCycleRepetitions;
      if (totalLen < minRequired) continue;

      // Extract candidate pattern from the most recent period entries
      const patternStartIndex = totalLen - period;
      const pattern = sequence.slice(patternStartIndex);

      // Verify whether each previous window matches the candidate pattern
      let repetitions = 1;
      let matched = true;

      for (let rep = 2; rep <= this.maxCycleRepetitions; rep += 1) {
        const windowStartIndex = totalLen - period * rep;
        if (windowStartIndex < 0) {
          matched = false;
          break;
        }

        for (let offset = 0; offset < period; offset += 1) {
          const expected = pattern[offset];
          const actual = sequence[windowStartIndex + offset];
          if (!expected || !actual || expected.signature !== actual.signature) {
            matched = false;
            break;
          }
        }

        if (!matched) break;
        repetitions += 1;
      }

      if (matched && repetitions >= this.maxCycleRepetitions) {
        return { period, repetitions, pattern };
      }
    }

    return null;
  }

  private evaluateSemanticSimilarity(currentEntry: NormalizedCallEntry): {
    consecutiveSimilar: number;
    maxSimilarity: number;
  } {
    let consecutiveSimilar = 1;
    let maxSimilarity = 0.0;
    let target = currentEntry;

    for (let i = this.history.length - 1; i >= 0; i -= 1) {
      const prev = this.history[i];
      if (!prev || prev.toolName !== target.toolName) {
        break;
      }

      const similarity = ZavorthToolLoopGuard.computeSemanticSimilarity(
        prev.canonicalArgsJson,
        target.canonicalArgsJson
      );

      if (similarity >= this.semanticSimilarityThreshold) {
        consecutiveSimilar += 1;
        if (similarity > maxSimilarity) {
          maxSimilarity = similarity;
        }
        target = prev;
      } else {
        break;
      }
    }

    return { consecutiveSimilar, maxSimilarity };
  }

  private appendToHistory(entry: NormalizedCallEntry): void {
    this.history.push(entry);
    if (this.history.length > this.windowSize) {
      this.history.splice(0, this.history.length - this.windowSize);
    }
  }
}
