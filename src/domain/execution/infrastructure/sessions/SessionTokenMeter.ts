/**
 * Session token meter.
 *
 * A passive collector fed from the canonical LLM execution path (the same
 * seam that records context pressure). It aggregates raw token sums per
 * session and writes a `tokens.recorded` event, so spend becomes part of the
 * session's durable audit stream.
 *
 * When a journal is attached, the journal is the meter: the totals are read
 * from the journal's materialized state, so a restarted process still knows
 * what every session spent. A turn whose journal write fails before a durable
 * reservation exists is kept in memory and added to the totals; a turn that
 * is durably pending is already included in the journal totals and is not
 * duplicated in memory.
 *
 * A turn is priced through the governed pricing port. A known price becomes
 * `costUsd`; an unknown price stays null and the turn is counted as unpriced.
 * The meter never turns an unknown price into a free turn.
 */

import { logger } from '../../../../logger.js';
import { SessionEventJournal } from './SessionEventJournal.js';
import type {
  SessionUsageProjectionPort,
} from './SessionJournalProjection.js';
import type {
  TokenPriceFreshness,
  TokenPricingPort,
} from '../../../governance/pricing/TokenPricingPort.js';
import { calculateTokenCostUsd } from '../../../governance/pricing/calculateTokenCostUsd.js';
import type { SessionCostStatus } from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';

export interface SessionTokenUsageInput {
  sessionId: string;
  /** Stable request identity used to make the spend write idempotent. */
  requestId?: string;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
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
  reasoningTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  costUsd: number;
  unpricedTurns: number;
  costStatus: SessionCostStatus;
  /** Durable turns awaiting reconciliation into the event log. */
  pendingTurns: number;
  lastTurnAt: string;
}

export type SessionTokenMeterOptions = {
  readonly journal?: SessionEventJournal;
  readonly pricing?: TokenPricingPort;
  readonly usageProjection?: SessionUsageProjectionPort;
};

interface SessionTokenAccumulator {
  turns: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  unpricedTurns: number;
  pendingTurns: number;
  lastTurnAt: string;
}

type TurnPricing = {
  readonly costUsd?: number | null;
  readonly pricingSource?: string;
  readonly pricingFreshness?: TokenPriceFreshness;
};

type NormalizedTurnTokens = {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
};

function emptyAccumulator(): SessionTokenAccumulator {
  return {
    turns: 0,
    inputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costUsd: 0,
    unpricedTurns: 0,
    pendingTurns: 0,
    lastTurnAt: '',
  };
}

function nonNegativeInteger(value: number | undefined, field: string, sessionId: string): number {
  if (value === undefined || value === null) return 0;
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Session token meter received invalid ${field} (${value}) for session '${sessionId}'.`);
  }
  return value;
}

function latestTurnAt(left: string, right: string): string {
  if (!left) return right;
  if (!right) return left;
  return left > right ? left : right;
}

export class SessionTokenMeter {
  /** Turns that happened but could not be reserved durably in the journal. */
  private readonly unrecorded = new Map<string, SessionTokenAccumulator>();
  private readonly journal?: SessionEventJournal;
  private readonly pricing?: TokenPricingPort;
  private readonly usageProjection?: SessionUsageProjectionPort;

  constructor(options?: SessionTokenMeterOptions);
  constructor(journal?: SessionEventJournal, pricing?: TokenPricingPort);
  constructor(
    optionsOrJournal: SessionTokenMeterOptions | SessionEventJournal = {},
    legacyPricing?: TokenPricingPort,
  ) {
    if (optionsOrJournal instanceof SessionEventJournal) {
      this.journal = optionsOrJournal;
      this.pricing = legacyPricing;
      this.usageProjection = undefined;
      return;
    }
    this.journal = optionsOrJournal.journal;
    this.pricing = optionsOrJournal.pricing;
    this.usageProjection = optionsOrJournal.usageProjection;
  }

  public record(usage: SessionTokenUsageInput): SessionTokenUsageSummary {
    const sessionId = usage.sessionId.trim();
    if (!sessionId) {
      throw new Error('Session token meter requires a non-empty sessionId.');
    }
    const requestId = usage.requestId?.trim() ?? '';
    if (this.journal && !requestId) {
      throw new Error(`Session token meter requires a non-empty requestId for session '${sessionId}'.`);
    }

    const tokens: NormalizedTurnTokens = {
      inputTokens: nonNegativeInteger(usage.inputTokens, 'inputTokens', sessionId),
      outputTokens: nonNegativeInteger(usage.outputTokens, 'outputTokens', sessionId),
      reasoningTokens: nonNegativeInteger(usage.reasoningTokens, 'reasoningTokens', sessionId),
      cacheReadTokens: nonNegativeInteger(usage.cacheReadTokens, 'cacheReadTokens', sessionId),
      cacheWriteTokens: nonNegativeInteger(usage.cacheWriteTokens, 'cacheWriteTokens', sessionId),
    };

    this.emitEvent(sessionId, requestId, usage, tokens, this.priceTurn(usage, tokens));

    const summary = this.getSummary(sessionId);
    if (!summary) {
      throw new Error(`Session token meter could not produce a summary for session '${sessionId}'.`);
    }
    return summary;
  }

  public getSummary(sessionId: string): SessionTokenUsageSummary | null {
    const unrecorded = this.unrecorded.get(sessionId);
    if (this.journal) {
      const recorded = this.journal.readTokenTotals(sessionId);
      if (!recorded && !unrecorded) return null;
      return this.toSummary(
        sessionId,
        recorded
          ? {
              turns: recorded.turns,
              inputTokens: recorded.inputTokens,
              outputTokens: recorded.outputTokens,
              reasoningTokens: recorded.reasoningTokens,
              cacheReadTokens: recorded.cacheReadTokens,
              cacheWriteTokens: recorded.cacheWriteTokens,
              costUsd: recorded.costUsd,
              unpricedTurns: recorded.unpricedTurns,
              pendingTurns: recorded.pendingTurns,
              lastTurnAt: recorded.lastTurnAt ?? '',
            }
          : emptyAccumulator(),
        unrecorded,
      );
    }
    if (!unrecorded) return null;
    return this.toSummary(sessionId, unrecorded);
  }

  /** Most recently active sessions first. */
  public listSummaries(): SessionTokenUsageSummary[] {
    const recorded = new Map<string, SessionTokenAccumulator>();
    if (this.journal) {
      for (const totals of this.journal.readTokenTotalsBySession()) {
        recorded.set(totals.sessionId, {
          turns: totals.turns,
          inputTokens: totals.inputTokens,
          outputTokens: totals.outputTokens,
          reasoningTokens: totals.reasoningTokens,
          cacheReadTokens: totals.cacheReadTokens,
          cacheWriteTokens: totals.cacheWriteTokens,
          costUsd: totals.costUsd,
          unpricedTurns: totals.unpricedTurns,
          pendingTurns: totals.pendingTurns,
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
   * never breaks the LLM execution path. A turn without a durable reservation
   * is kept in memory so the reported spend still matches what the model used.
   */
  private emitEvent(
    sessionId: string,
    requestId: string,
    usage: SessionTokenUsageInput,
    tokens: NormalizedTurnTokens,
    pricing: TurnPricing,
  ): void {
    if (!this.journal) {
      this.trackUnrecorded(sessionId, tokens, pricing);
      return;
    }
    const spendId = `${sessionId}:${requestId}`;
    try {
      const result = this.journal.writeSpend(
        sessionId,
        {
          kind: 'tokens.recorded',
          inputTokens: tokens.inputTokens,
          outputTokens: tokens.outputTokens,
          reasoningTokens: tokens.reasoningTokens,
          cacheReadTokens: tokens.cacheReadTokens,
          cacheWriteTokens: tokens.cacheWriteTokens,
          ...(usage.providerName ? { providerName: usage.providerName } : {}),
          ...(usage.modelId ? { modelId: usage.modelId } : {}),
          ...(usage.surface ? { surface: usage.surface } : {}),
          costUsd: pricing.costUsd ?? null,
          ...(pricing.pricingSource ? { pricingSource: pricing.pricingSource } : {}),
          ...(pricing.pricingFreshness ? { pricingFreshness: pricing.pricingFreshness } : {}),
        },
        { spendId },
      );
      if (result.status === 'pending') {
        logger.warn(
          `Session token meter durably reserved spend '${spendId}' but could not append its event: ${result.error}`,
        );
      }
      this.projectUsageToRecord(sessionId);
    } catch (error) {
      this.trackUnrecorded(sessionId, tokens, pricing);
      logger.error(`Session token meter failed to write 'tokens.recorded' for session '${sessionId}'`, error);
    }
  }

  /**
   * The cost of the turn, when the model has a published price.
   *
   * A model without a usable price yields a null cost: the journal then counts
   * the turn as unpriced, which is the honest answer — the cost is unknown,
   * not zero.
   */
  private priceTurn(
    usage: SessionTokenUsageInput,
    tokens: NormalizedTurnTokens,
  ): TurnPricing {
    if (!this.pricing) return { costUsd: null };
    const modelId = usage.modelId?.trim();
    if (!modelId) return { costUsd: null };

    try {
      const quote = this.pricing.quote(modelId, usage.providerName ?? null);
      const metadata: TurnPricing = {
        costUsd: null,
        pricingSource: quote.source,
        pricingFreshness: quote.freshness,
      };
      if (quote.status !== 'priced' || !quote.rates) return metadata;
      if (quote.free) return { ...metadata, costUsd: 0 };

      const costUsd = calculateTokenCostUsd(quote.rates, {
        inputTokens: tokens.inputTokens,
        outputTokens: tokens.outputTokens,
        reasoningTokens: tokens.reasoningTokens,
        cacheReadTokens: tokens.cacheReadTokens,
        cacheWriteTokens: tokens.cacheWriteTokens,
      });
      return { ...metadata, costUsd };
    } catch (error) {
      logger.error(`Session token meter could not price the turn of model '${modelId}'.`, error);
      return { costUsd: null };
    }
  }

  private projectUsageToRecord(sessionId: string): void {
    if (!this.usageProjection) return;
    try {
      this.usageProjection.projectUsageToRecord(sessionId);
    } catch (error) {
      logger.error(`Session token meter could not project spend onto session '${sessionId}'.`, error);
    }
  }

  private trackUnrecorded(
    sessionId: string,
    tokens: NormalizedTurnTokens,
    pricing: TurnPricing,
  ): void {
    const existing = this.unrecorded.get(sessionId) ?? emptyAccumulator();
    this.unrecorded.set(sessionId, {
      turns: existing.turns + 1,
      inputTokens: existing.inputTokens + tokens.inputTokens,
      outputTokens: existing.outputTokens + tokens.outputTokens,
      reasoningTokens: existing.reasoningTokens + tokens.reasoningTokens,
      cacheReadTokens: existing.cacheReadTokens + tokens.cacheReadTokens,
      cacheWriteTokens: existing.cacheWriteTokens + tokens.cacheWriteTokens,
      costUsd: existing.costUsd + (pricing.costUsd ?? 0),
      unpricedTurns: existing.unpricedTurns + (pricing.costUsd === undefined || pricing.costUsd === null ? 1 : 0),
      pendingTurns: existing.pendingTurns,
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
    const reasoningTokens = base.reasoningTokens + (pending?.reasoningTokens ?? 0);
    const cacheReadTokens = base.cacheReadTokens + (pending?.cacheReadTokens ?? 0);
    const cacheWriteTokens = base.cacheWriteTokens + (pending?.cacheWriteTokens ?? 0);
    const costUsd = base.costUsd + (pending?.costUsd ?? 0);
    const unpricedTurns = base.unpricedTurns + (pending?.unpricedTurns ?? 0);
    const pendingTurns = base.pendingTurns;
    const lastTurnAt = latestTurnAt(base.lastTurnAt, pending?.lastTurnAt ?? '');
    return {
      sessionId,
      turns,
      inputTokens,
      outputTokens,
      reasoningTokens,
      cacheReadTokens,
      cacheWriteTokens,
      totalTokens: inputTokens + outputTokens + reasoningTokens + cacheReadTokens + cacheWriteTokens,
      costUsd,
      unpricedTurns,
      costStatus: unpricedTurns > 0 ? 'partial' : 'complete',
      pendingTurns,
      lastTurnAt,
    };
  }
}
