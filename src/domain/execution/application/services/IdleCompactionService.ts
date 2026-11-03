import { logger } from '../../../../logger.js';
import type { AgentRunRuntimeEventBus } from '../../infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { IntraTurnCompactor, type CompactionMetrics } from '../../infrastructure/agent/flows/IntraTurnCompactor.js';
import type { ChatMessage } from '../../../providers/infrastructure/adapters/LLMAdapterContract.js';

export interface IdleSessionRecord {
  readonly sessionId: string;
  readonly lastActivityAt: number;
  messages: ChatMessage[];
}

export interface IdleCompactionOptions {
  /** Idle duration threshold before triggering background compaction (default: 50 minutes = 3,000,000 ms). */
  readonly idleTtlMs?: number;
  /** Minimum token floor required before running compaction (default: 16,000 tokens). */
  readonly minTokensFloor?: number;
  /** Target token budget for the compacted messages. */
  readonly targetBudgetTokens?: number;
}

export interface IdleCompactionResult {
  readonly sessionId: string;
  readonly compacted: boolean;
  readonly reason: 'compacted' | 'not-idle' | 'below-token-floor' | 'session-not-found';
  readonly metrics?: CompactionMetrics;
  readonly timestamp: number;
}

export class IdleCompactionService {
  private static instance: IdleCompactionService | null = null;
  private readonly sessions = new Map<string, IdleSessionRecord>();
  private readonly defaultIdleTtlMs: number;
  private readonly defaultMinTokensFloor: number;
  private readonly defaultTargetBudgetTokens: number;

  public constructor(
    options: IdleCompactionOptions = {},
    private readonly eventBus: AgentRunRuntimeEventBus | null = null,
  ) {
    this.defaultIdleTtlMs = options.idleTtlMs ?? 50 * 60 * 1000; // 50 min (Claude Code 3.0 standard)
    this.defaultMinTokensFloor = options.minTokensFloor ?? 16000;
    this.defaultTargetBudgetTokens = options.targetBudgetTokens ?? 32000;
  }

  /**
   * @deprecated Prefer resolving IdleCompactionService via ServiceRegistry or direct constructor injection.
   */
  public static getInstance(eventBus?: AgentRunRuntimeEventBus): IdleCompactionService {
    if (!IdleCompactionService.instance) {
      IdleCompactionService.instance = new IdleCompactionService({}, eventBus ?? null);
    }
    return IdleCompactionService.instance;
  }

  /**
   * Tracks or updates a session's current message state and activity timestamp.
   */
  public touchSession(sessionId: string, messages: ChatMessage[], activityTimestamp: number = Date.now()): void {
    if (!sessionId) return;
    this.sessions.set(sessionId, {
      sessionId,
      lastActivityAt: activityTimestamp,
      messages: [...messages],
    });
  }

  /**
   * Retrieves tracked session messages.
   */
  public getSession(sessionId: string): IdleSessionRecord | null {
    return this.sessions.get(sessionId) ?? null;
  }

  /**
   * Removes a session from the idle monitoring pool.
   */
  public forgetSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  /**
   * Evaluates a session and executes background compaction if idle and token thresholds are exceeded.
   */
  public async evaluateSession(
    sessionId: string,
    now: number = Date.now(),
    overrideOptions: IdleCompactionOptions = {},
  ): Promise<IdleCompactionResult> {
    const record = this.sessions.get(sessionId);
    if (!record) {
      return {
        sessionId,
        compacted: false,
        reason: 'session-not-found',
        timestamp: now,
      };
    }

    const idleTtl = overrideOptions.idleTtlMs ?? this.defaultIdleTtlMs;
    const minTokens = overrideOptions.minTokensFloor ?? this.defaultMinTokensFloor;
    const targetBudget = overrideOptions.targetBudgetTokens ?? this.defaultTargetBudgetTokens;

    const idleDuration = now - record.lastActivityAt;
    if (idleDuration < idleTtl) {
      return {
        sessionId,
        compacted: false,
        reason: 'not-idle',
        timestamp: now,
      };
    }

    const currentTokens = IntraTurnCompactor.estimateMessagesTokens(record.messages);
    if (currentTokens < minTokens) {
      return {
        sessionId,
        compacted: false,
        reason: 'below-token-floor',
        timestamp: now,
      };
    }

    // Execute compaction
    const { compactedMessages, metrics } = IntraTurnCompactor.compact(record.messages, {
      maxBudgetTokens: targetBudget,
      preservedRecentTurns: 3,
    });

    record.messages = compactedMessages;

    // Emit agent.session.compacted to canonical bus
    if (this.eventBus) {
      try {
        await this.eventBus.emit('agent.session.compacted', {
          sessionId,
          metrics,
          idleDurationMs: idleDuration,
          timestamp: now,
        });
      } catch (err: unknown) {
        logger.warn('[IdleCompactionService] Failed to emit session compacted event', {
          sessionId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    logger.info('[IdleCompactionService] Session compacted during idle', {
      sessionId,
      savedTokens: metrics.originalTokens - metrics.compactedTokens,
      savingsRatio: metrics.savingsRatio,
    });

    return {
      sessionId,
      compacted: true,
      reason: 'compacted',
      metrics,
      timestamp: now,
    };
  }

  /**
   * Sweeps all tracked sessions and compacts those that meet idle thresholds.
   */
  public async sweepIdleSessions(now: number = Date.now()): Promise<IdleCompactionResult[]> {
    const results: IdleCompactionResult[] = [];
    for (const sessionId of this.sessions.keys()) {
      const res = await this.evaluateSession(sessionId, now);
      if (res.compacted) {
        results.push(res);
      }
    }
    return results;
  }
}
