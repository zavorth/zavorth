/**
 * Token pricing port.
 *
 * The domain asks "what does this turn cost?" without knowing where the
 * prices come from. A quote is either **priced** (it carries the rates) or
 * **unpriced** (the price is unknown) — never a zero that pretends to be a
 * price.
 *
 * Rates are expressed in USD per one million tokens, the unit the model
 * catalog and the pricing subsystem already use.
 */

export type TokenPriceRates = {
  readonly inputUsdPerMillion: number;
  readonly outputUsdPerMillion: number;
  /** Null when the origin does not price cache reads separately. */
  readonly cacheReadUsdPerMillion: number | null;
  /** Null when the origin does not price cache writes separately. */
  readonly cacheWriteUsdPerMillion: number | null;
  /** Null when the origin does not price reasoning tokens separately. */
  readonly reasoningUsdPerMillion: number | null;
};

/** Whether the pricing source is current, stale, or cannot be assessed. */
export type TokenPriceFreshness = 'fresh' | 'stale' | 'unknown';

export type TokenPriceQuote = {
  /** `unpriced` means the price is unknown — never "free". */
  readonly status: 'priced' | 'unpriced';
  readonly modelId: string;
  readonly providerId: string | null;
  /** Where the rates came from (`model-catalog`, `user_override`, ...). */
  readonly source: string;
  readonly rates: TokenPriceRates | null;
  /** When the price was published; null when the source does not date it. */
  readonly updatedAt: string | null;
  /**
   * Whether the model itself is free (an open-weights model). This is a
   * fact about the model, not an inference from a missing or zero rate.
   */
  readonly free: boolean;
  /** Whether the source that produced this quote is current. */
  readonly freshness: TokenPriceFreshness;
  /** A bounded explanation when the price could not be resolved. */
  readonly detail?: string;
};

/** Operator-facing health of a pricing source. */
export type TokenPricingDiagnostics = {
  readonly status: 'ready' | 'degraded' | 'unavailable';
  readonly source: string;
  readonly freshness: TokenPriceFreshness;
  readonly updatedAt: string | null;
  readonly detail?: string;
};

export interface TokenPricingPort {
  quote(modelId: string, providerId?: string | null): TokenPriceQuote;

  /** Optional health view used by diagnostics. */
  describe?(): TokenPricingDiagnostics;
}
