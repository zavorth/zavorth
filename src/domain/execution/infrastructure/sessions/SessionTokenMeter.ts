/**
 * Session token meter.
 *
 * A passive collector fed from the canonical LLM execution path (the same
 * seam that records context pressure). It aggregates raw token sums per
 * session and, when an event log is attached, appends a `tokens.recorded`
 * event so spend becomes part of the session's audit stream.
 *
 * Deliberately v1: raw sums only. Cost estimation needs a pricing source the
 * repo does not have, and cache-hit rates are misleading while provider cache
 * accounting differs, so none are derived here.
 */

import { logger } from '../../../../logger.js';
import type { SessionEventLogService } from './SessionEventLogService.js';

export interface SessionTokenUsageInput {
  sessionId: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  providerName?: string | null;
  modelId?: string | null;
  surface?: string | null;
}

export interface SessionTokenUsageSummary {
  sessionId: string;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  lastTurnAt: string;
}

interface SessionTokenAccumulator {
  turns: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  lastTurnAt: string;
}

function nonNegativeInteger(value: number | undefined, field: string, sessionId: string): number {
  if (value === undefined || value === null) return 0;
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Session token meter received invalid ${field} (${value}) for session '${sessionId}'.`);
  }
  return Math.round(value);
}

export class SessionTokenMeter {
  private readonly accumulators = new Map<string, SessionTokenAccumulator>();

  constructor(private readonly eventLog?: SessionEventLogService) {}

  public record(usage: SessionTokenUsageInput): SessionTokenUsageSummary {
    const sessionId = usage.sessionId.trim();
    if (!sessionId) {
      throw new Error('Session token meter requires a non-empty sessionId.');
    }

    const inputTokens = nonNegativeInteger(usage.inputTokens, 'inputTokens', sessionId);
    const outputTokens = nonNegativeInteger(usage.outputTokens, 'outputTokens', sessionId);
    const cacheReadTokens = nonNegativeInteger(usage.cacheReadTokens, 'cacheReadTokens', sessionId);
    const cacheWriteTokens = nonNegativeInteger(usage.cacheWriteTokens, 'cacheWriteTokens', sessionId);

    this.recordTurn(sessionId, {
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
    });
    this.emitEvent(usage, {
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
    });

    return this.getSummary(sessionId) as SessionTokenUsageSummary;
  }

  public getSummary(sessionId: string): SessionTokenUsageSummary | null {
    const accumulator = this.accumulators.get(sessionId);
    if (!accumulator) return null;
    return this.toSummary(sessionId, accumulator);
  }

  /** Most recently active sessions first. */
  public listSummaries(): SessionTokenUsageSummary[] {
    return Array.from(this.accumulators.entries())
      .map(([sessionId, accumulator]) => this.toSummary(sessionId, accumulator))
      .sort((left, right) => (left.lastTurnAt < right.lastTurnAt ? 1 : left.lastTurnAt > right.lastTurnAt ? -1 : 0));
  }

  private recordTurn(
    sessionId: string,
    tokens: {
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
    },
  ): void {
    const existing = this.accumulators.get(sessionId) ?? {
      turns: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      lastTurnAt: '',
    };
    this.accumulators.set(sessionId, {
      turns: existing.turns + 1,
      inputTokens: existing.inputTokens + tokens.inputTokens,
      outputTokens: existing.outputTokens + tokens.outputTokens,
      cacheReadTokens: existing.cacheReadTokens + tokens.cacheReadTokens,
      cacheWriteTokens: existing.cacheWriteTokens + tokens.cacheWriteTokens,
      lastTurnAt: new Date().toISOString(),
    });
  }

  /**
   * Token audit is observability: a log failure is logged with context and
   * never breaks the LLM execution path.
   */
  private emitEvent(
    usage: SessionTokenUsageInput,
    tokens: {
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
    },
  ): void {
    if (!this.eventLog) return;
    try {
      this.eventLog.append(usage.sessionId.trim(), {
        kind: 'tokens.recorded',
        inputTokens: tokens.inputTokens,
        outputTokens: tokens.outputTokens,
        ...(tokens.cacheReadTokens > 0 ? { cacheReadTokens: tokens.cacheReadTokens } : {}),
        ...(tokens.cacheWriteTokens > 0 ? { cacheWriteTokens: tokens.cacheWriteTokens } : {}),
        ...(usage.providerName ? { providerName: usage.providerName } : {}),
        ...(usage.modelId ? { modelId: usage.modelId } : {}),
        ...(usage.surface ? { surface: usage.surface } : {}),
      });
    } catch (error) {
      logger.error(`Session token meter failed to append 'tokens.recorded' for session '${usage.sessionId}'`, error);
    }
  }

  private toSummary(sessionId: string, accumulator: SessionTokenAccumulator): SessionTokenUsageSummary {
    return {
      sessionId,
      turns: accumulator.turns,
      inputTokens: accumulator.inputTokens,
      outputTokens: accumulator.outputTokens,
      cacheReadTokens: accumulator.cacheReadTokens,
      cacheWriteTokens: accumulator.cacheWriteTokens,
      totalTokens:
        accumulator.inputTokens + accumulator.outputTokens + accumulator.cacheReadTokens + accumulator.cacheWriteTokens,
      lastTurnAt: accumulator.lastTurnAt,
    };
  }
}
