/**
 * Session token meter.
 *
 * A passive collector fed from the canonical LLM execution path (the same
 * seam that records context pressure). It aggregates raw token sums per
 * session and appends a `tokens.recorded` event, so spend becomes part of
 * the session's durable audit stream.
 *
 * When a journal is attached, the journal *is* the meter: the totals are read
 * from the journal's materialized state, so a restarted process still knows
 * what every session spent. Turns whose event could not be written are kept
 * in memory and added to the totals — the spend that happened is never
 * silently dropped because the disk refused it.
 *
 * A turn is priced through the governed pricing port. A known price becomes
 * `costUsd`; an unknown price stays absent and the turn is counted as
 * unpriced. The meter never turns an unknown price into a free turn.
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
  costUsd: number;
  unpricedTurns: number;
  costStatus: SessionCostStatus;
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
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  unpricedTurns: number;
  lastTurnAt: string;
}

type TurnPricing = {
  readonly costUsd?: number;
  readonly pricingSource?: string;
  readonly pricingFreshness?: TokenPriceFreshness;
};

function emptyAccumulator(): SessionTokenAccumulator {
  return {
    turns: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costUsd: 0,
    unpricedTurns: 0,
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

    const inputTokens = nonNegativeInteger(usage.inputTokens, 'inputTokens', sessionId);
    const outputTokens = nonNegativeInteger(usage.outputTokens, 'outputTokens', sessionId);
    const cacheReadTokens = nonNegativeInteger(usage.cacheReadTokens, 'cacheReadTokens', sessionId);
    const cacheWriteTokens = nonNegativeInteger(usage.cacheWriteTokens, 'cacheWriteTokens', sessionId);
    const tokens = { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens };

    this.emitEvent(usage, tokens, this.priceTurn(usage, tokens));

    const summary = this.getSummary(sessionId);
    if (!summary) {
      throw new Error(`Session token meter could not produce a summary for session '${sessionId}'.`);
    }
    return summary;
  }

  public getSummary(sessionId: string): SessionTokenUsageSummary | null {
    const pending = this.unrecorded.get(sessionId);
    if (this.journal) {
      const recorded = this.journal.readTokenTotals(sessionId);
      if (!recorded && !pending) return null;
      return this.toSummary(
        sessionId,
        {
          turns: recorded?.turns ?? 0,
          inputTokens: recorded?.inputTokens ?? 0,
          outputTokens: recorded?.outputTokens ?? 0,
          cacheReadTokens: recorded?.cacheReadTokens ?? 0,
          cacheWriteTokens: recorded?.cacheWriteTokens ?? 0,
          costUsd: recorded?.costUsd ?? 0,
          unpricedTurns: recorded?.unpricedTurns ?? 0,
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
    if (this.journal) {
      for (const totals of this.journal.readTokenTotalsBySession()) {
        recorded.set(totals.sessionId, {
          turns: totals.turns,
          inputTokens: totals.inputTokens,
          outputTokens: totals.outputTokens,
          cacheReadTokens: totals.cacheReadTokens,
          cacheWriteTokens: totals.cacheWriteTokens,
          costUsd: totals.costUsd,
          unpricedTurns: totals.unpricedTurns,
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
    pricing: TurnPricing,
  ): void {
    const sessionId = usage.sessionId.trim();
    if (!this.journal) {
      this.trackUnrecorded(sessionId, tokens, pricing);
      return;
    }
    try {
      this.journal.append(sessionId, {
        kind: 'tokens.recorded',
        inputTokens: tokens.inputTokens,
        outputTokens: tokens.outputTokens,
        ...(tokens.cacheReadTokens > 0 ? { cacheReadTokens: tokens.cacheReadTokens } : {}),
        ...(tokens.cacheWriteTokens > 0 ? { cacheWriteTokens: tokens.cacheWriteTokens } : {}),
        ...(usage.providerName ? { providerName: usage.providerName } : {}),
        ...(usage.modelId ? { modelId: usage.modelId } : {}),
        ...(usage.surface ? { surface: usage.surface } : {}),
        ...(pricing.costUsd !== undefined ? { costUsd: pricing.costUsd } : {}),
        ...(pricing.pricingSource ? { pricingSource: pricing.pricingSource } : {}),
        ...(pricing.pricingFreshness ? { pricingFreshness: pricing.pricingFreshness } : {}),
      });
      this.projectUsageToRecord(sessionId);
    } catch (error) {
      this.trackUnrecorded(sessionId, tokens, pricing);
      logger.error(`Session token meter failed to append 'tokens.recorded' for session '${sessionId}'`, error);
    }
  }

  /**
   * The cost of the turn, when the model has a published price.
   *
   * A model without a price yields no cost at all: the journal then counts
   * the turn as unpriced, which is the honest answer — the cost is unknown,
   * not zero.
   */
  private priceTurn(
    usage: SessionTokenUsageInput,
    tokens: {
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
    },
  ): TurnPricing {
    if (!this.pricing) return {};
    const modelId = usage.modelId?.trim();
    if (!modelId) return {};

    try {
      const quote = this.pricing.quote(modelId, usage.providerName ?? null);
      const metadata: TurnPricing = {
        pricingSource: quote.source,
        pricingFreshness: quote.freshness,
      };
      if (quote.status !== 'priced' || !quote.rates) return metadata;
      if (quote.free) return { ...metadata, costUsd: 0 };

      const costUsd = calculateTokenCostUsd(quote.rates, {
        inputTokens: tokens.inputTokens,
        outputTokens: tokens.outputTokens,
        cacheReadTokens: tokens.cacheReadTokens,
        cacheWriteTokens: tokens.cacheWriteTokens,
      });
      return { ...metadata, costUsd };
    } catch (error) {
      // A pricing failure never breaks the execution path: the turn is
      // recorded without a cost and stays visible as unpriced.
      logger.error(`Session token meter could not price the turn of model '${modelId}'.`, error);
      return {};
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
    tokens: {
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
    },
    pricing: TurnPricing,
  ): void {
    const existing = this.unrecorded.get(sessionId) ?? emptyAccumulator();
    this.unrecorded.set(sessionId, {
      turns: existing.turns + 1,
      inputTokens: existing.inputTokens + tokens.inputTokens,
      outputTokens: existing.outputTokens + tokens.outputTokens,
      cacheReadTokens: existing.cacheReadTokens + tokens.cacheReadTokens,
      cacheWriteTokens: existing.cacheWriteTokens + tokens.cacheWriteTokens,
      costUsd: existing.costUsd + (pricing.costUsd ?? 0),
      unpricedTurns: existing.unpricedTurns + (pricing.costUsd === undefined ? 1 : 0),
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
    const costUsd = base.costUsd + (pending?.costUsd ?? 0);
    const unpricedTurns = base.unpricedTurns + (pending?.unpricedTurns ?? 0);
    const lastTurnAt = base.lastTurnAt || pending?.lastTurnAt || '';
    return {
      sessionId,
      turns,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      totalTokens: inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens,
      costUsd,
      unpricedTurns,
      costStatus: unpricedTurns > 0 ? 'partial' : 'complete',
      lastTurnAt,
    };
  }
}
