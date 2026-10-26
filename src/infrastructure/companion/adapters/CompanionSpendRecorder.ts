import { logger } from '../../../logger.js';
import type { TelemetryLedgerRecord } from '../../../domain/surface/application/contracts/TelemetryLedgerContract.js';
import type { CompanionLlmUsage } from '../../../domain/channels/companion/contracts/CompanionVigilanceContracts.js';

/** Minimal ledger surface - satisfied by the canonical TelemetryLedgerService. */
export interface CompanionSpendLedgerPort {
  recordTurn(record: Omit<TelemetryLedgerRecord, 'id'>): Promise<void>;
}

export interface CompanionSpendRecorderOptions {
  readonly ledger: CompanionSpendLedgerPort;
  /** Current companion mode ('off' | 'active' | 'paused' | 'on_demand'), resolved per call. */
  readonly resolveMode?: () => string;
  readonly actor?: string;
  readonly now?: () => Date;
  readonly idFactory?: () => string;
}

/**
 * Stamps every companion LLM call into the CENTRAL telemetry ledger, tagged
 * with the companion actor and the mode the call happened in. It is a filter
 * over the one ledger - never a second meter: the row shape, the table and
 * the aggregation all belong to the canonical service.
 *
 * Cache counters are folded into the prompt side because providers bill them
 * as prompt tokens (Anthropic reports `input` exclusive of cached tokens).
 * A ledger failure is logged and swallowed: losing a spend stamp must never
 * break the turn that produced it.
 */
export class CompanionSpendRecorder {
  private readonly ledger: CompanionSpendLedgerPort;
  private readonly resolveMode: () => string;
  private readonly actor: string;
  private readonly now: () => Date;
  private readonly idFactory: () => string;
  private sequence = 0;

  public constructor(options: CompanionSpendRecorderOptions) {
    this.ledger = options.ledger;
    this.resolveMode = options.resolveMode ?? (() => 'unknown');
    this.actor = options.actor ?? 'thea';
    this.now = options.now ?? (() => new Date());
    this.idFactory = options.idFactory ?? (() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  }

  /** Callback shape expected by RuntimeLlmPortAdapter's `onUsage` option. */
  public readonly onUsage = (usage: CompanionLlmUsage): void => {
    this.sequence += 1;
    const promptTokens = usage.promptTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
    const completionTokens = usage.completionTokens;
    const record: Omit<TelemetryLedgerRecord, 'id'> = {
      sessionId: `companion:${this.resolveSafely()}`,
      turnId: `companion-${this.idFactory()}-${this.sequence}`,
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      toolsInvoked: [],
      actor: this.actor,
      mode: this.resolveSafely(),
      createdAt: this.now().toISOString(),
    };

    void this.ledger.recordTurn(record).catch((error: unknown) => {
      logger.error('[CompanionSpend] Failed to stamp companion spend into the ledger.', {
        error: error instanceof Error ? error.message : String(error),
        actor: this.actor,
        mode: record.mode,
      });
    });
  };

  private resolveSafely(): string {
    try {
      return this.resolveMode();
    } catch (error: unknown) {
      logger.error('[CompanionSpend] Failed to resolve the companion mode for a spend stamp.', {
        error: error instanceof Error ? error.message : String(error),
      });
      return 'unknown';
    }
  }
}
