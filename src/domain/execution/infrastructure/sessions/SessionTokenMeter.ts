/**
 * Session token meter.
 *
 * A passive collector fed from the canonical LLM execution path (the same
 * seam that records context pressure). It aggregates raw token sums per
 * session and appends a `tokens.recorded` event, so spend becomes part of the
 * session's durable audit stream.
 *
 * When a journal is attached, the journal *is* the meter: the totals are read
 * from the journal's materialized state, so a restarted process still knows
 * what every session spent. Turns whose event could not be written are kept
 * in memory and added to the totals — the spend that happened is never
 * silently dropped because the disk refused it.
 *
 * Without a journal the meter keeps its own in-memory totals (the v1
 * behaviour), which is what a runtime without a session engine sees.
 *
 * Deliberately no derived metrics: cost estimation needs a pricing source the
 * repo does not have yet, and cache-hit rates are misleading while provider
 * cache accounting differs, so neither is invented here.
 */

import { logger } from '../../../../logger.js';
import type { SessionEventJournal } from './SessionEventJournal.js';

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

function emptyAccumulator(): SessionTokenAccumulator {
  return {
    turns: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    lastTurnAt: '',
  };
}

function nonNegativeInteger(value: number | undefined, field: string, sessionId: string): number {
  if (value === undefined || value === null) return 0;
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Session token meter received invalid ${field} (${value}) for session '${sessionId}'.`);
  }
  return Math.round(value);
}

export class SessionTokenMeter {
  /** Turns that happened but could not be written to the journal. */
  private readonly unrecorded = new Map<string, SessionTokenAccumulator>();

  constructor(private readonly eventLog?: SessionEventJournal) {}

  public record(usage: SessionTokenUsageInput): SessionTokenUsageSummary {
    const sessionId = usage.sessionId.trim();
    if (!sessionId) {
      throw new Error('Session token meter requires a non-empty sessionId.');
    }

    const inputTokens = nonNegativeInteger(usage.inputTokens, 'inputTokens', sessionId);
    const outputTokens = nonNegativeInteger(usage.outputTokens, 'outputTokens', sessionId);
    const cacheReadTokens = nonNegativeInteger(usage.cacheReadTokens, 'cacheReadTokens', sessionId);
    const cacheWriteTokens = nonNegativeInteger(usage.cacheWriteTokens, 'cacheWriteTokens', sessionId);

    this.emitEvent(usage, {
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
    });

    const summary = this.getSummary(sessionId);
    if (!summary) {
      throw new Error(`Session token meter could not produce a summary for session '${sessionId}'.`);
    }
    return summary;
  }

  public getSummary(sessionId: string): SessionTokenUsageSummary | null {
    const pending = this.unrecorded.get(sessionId);
    if (this.eventLog) {
      const recorded = this.eventLog.readTokenTotals(sessionId);
      if (!recorded && !pending) return null;
      return this.toSummary(
        sessionId,
        {
          turns: recorded?.turns ?? 0,
          inputTokens: recorded?.inputTokens ?? 0,
          outputTokens: recorded?.outputTokens ?? 0,
          cacheReadTokens: recorded?.cacheReadTokens ?? 0,
          cacheWriteTokens: recorded?.cacheWriteTokens ?? 0,
          lastTurnAt: recorded?.lastTurnAt ?? pending?.lastTurnAt ?? '',
        },
        pending,
      );
    }
    if (!pending) return null;
    return this.toSummary(sessionId, pending);
  }

  /** Most recently active sessions first. */
  public listSummaries(): SessionTokenUsageSummary[] {
    const recorded = new Map<string, SessionTokenAccumulator>();
    if (this.eventLog) {
      for (const totals of this.eventLog.readTokenTotalsBySession()) {
        recorded.set(totals.sessionId, {
          turns: totals.turns,
          inputTokens: totals.inputTokens,
          outputTokens: totals.outputTokens,
          cacheReadTokens: totals.cacheReadTokens,
          cacheWriteTokens: totals.cacheWriteTokens,
          lastTurnAt: totals.lastTurnAt ?? '',
        });
      }
    }

    const sessionIds = new Set([...recorded.keys(), ...this.unrecorded.keys()]);
    return Array.from(sessionIds)
      .map((sessionId) =>
        this.toSummary(
          sessionId,
          recorded.get(sessionId) ?? emptyAccumulator(),
          this.unrecorded.get(sessionId),
        ),
      )
      .sort((left, right) =>
        left.lastTurnAt < right.lastTurnAt ? 1 : left.lastTurnAt > right.lastTurnAt ? -1 : 0,
      );
  }

  /**
   * Token audit is observability: a log failure is logged with context and
   * never breaks the LLM execution path. The turn is kept in memory so the
   * reported spend still matches what the model consumed.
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
    const sessionId = usage.sessionId.trim();
    if (!this.eventLog) {
      this.trackUnrecorded(sessionId, tokens);
      return;
    }
    try {
      this.eventLog.append(sessionId, {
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
      this.trackUnrecorded(sessionId, tokens);
      logger.error(`Session token meter failed to append 'tokens.recorded' for session '${sessionId}'`, error);
    }
  }

  private trackUnrecorded(
    sessionId: string,
    tokens: {
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
    },
  ): void {
    const existing = this.unrecorded.get(sessionId) ?? emptyAccumulator();
    this.unrecorded.set(sessionId, {
      turns: existing.turns + 1,
      inputTokens: existing.inputTokens + tokens.inputTokens,
      outputTokens: existing.outputTokens + tokens.outputTokens,
      cacheReadTokens: existing.cacheReadTokens + tokens.cacheReadTokens,
      cacheWriteTokens: existing.cacheWriteTokens + tokens.cacheWriteTokens,
      lastTurnAt: new Date().toISOString(),
    });
  }

  private toSummary(
    sessionId: string,
    base: SessionTokenAccumulator,
    pending?: SessionTokenAccumulator,
  ): SessionTokenUsageSummary {
    const turns = base.turns + (pending?.turns ?? 0);
    const inputTokens = base.inputTokens + (pending?.inputTokens ?? 0);
    const outputTokens = base.outputTokens + (pending?.outputTokens ?? 0);
    const cacheReadTokens = base.cacheReadTokens + (pending?.cacheReadTokens ?? 0);
    const cacheWriteTokens = base.cacheWriteTokens + (pending?.cacheWriteTokens ?? 0);
    const lastTurnAt = base.lastTurnAt || pending?.lastTurnAt || '';
    return {
      sessionId,
      turns,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      totalTokens: inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens,
      lastTurnAt,
    };
  }
}
