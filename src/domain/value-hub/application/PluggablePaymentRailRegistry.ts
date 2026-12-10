export type PaymentRailCategory =
  | 'instant_transfer'
  | 'bank_transfer'
  | 'card'
  | 'wallet'
  | 'crypto'
  | 'custom';

export type PaymentExecutionMode = 'paper' | 'live';

export interface PaymentTransferQuoteRequest {
  readonly railId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly destination: string;
  readonly reference?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface PaymentTransferQuote {
  readonly railId: string;
  readonly feeMinor: number;
  readonly estimatedSettlementSeconds: number;
  readonly normalizedDestination: string;
  readonly mode: PaymentExecutionMode;
}

export interface PaymentTransferExecutionResult {
  readonly ok: boolean;
  readonly railId: string;
  readonly mode: PaymentExecutionMode;
  readonly receiptId: string;
  readonly status: 'simulated' | 'submitted' | 'settled' | 'rejected';
  readonly message: string;
  readonly createdAt: string;
}

/**
 * Provider- and country-agnostic interface for any payment rail plugin
 * (e.g., local instant QR rails, SEPA, ACH, virtual cards, wallets, or custom).
 */
export interface IPaymentRailAdapter {
  readonly railId: string;
  readonly displayName: string;
  readonly category: PaymentRailCategory;
  readonly supportedCurrencies: readonly string[];
  readonly mode: PaymentExecutionMode;
  quoteTransfer(request: PaymentTransferQuoteRequest): Promise<PaymentTransferQuote>;
  executeTransfer(
    request: PaymentTransferQuoteRequest & { readonly approvalGrantId: string },
  ): Promise<PaymentTransferExecutionResult>;
}

/**
 * Safe paper-mode adapter installed by default on fresh setups without real
 * banking credentials, ensuring fail-closed human approval parity everywhere.
 */
export class PaperSimulationRailAdapter implements IPaymentRailAdapter {
  public readonly railId: string;
  public readonly displayName: string;
  public readonly category: PaymentRailCategory;
  public readonly supportedCurrencies: readonly string[];
  public readonly mode: PaymentExecutionMode = 'paper';

  constructor(options?: {
    readonly railId?: string;
    readonly displayName?: string;
    readonly category?: PaymentRailCategory;
    readonly supportedCurrencies?: readonly string[];
  }) {
    this.railId = options?.railId ?? 'paper-universal';
    this.displayName = options?.displayName ?? 'Paper Simulation Rail';
    this.category = options?.category ?? 'custom';
    this.supportedCurrencies = options?.supportedCurrencies ?? ['USD', 'EUR', 'BRL', 'GBP'];
  }

  public async quoteTransfer(request: PaymentTransferQuoteRequest): Promise<PaymentTransferQuote> {
    return {
      railId: this.railId,
      feeMinor: 0,
      estimatedSettlementSeconds: 0,
      normalizedDestination: request.destination.trim(),
      mode: 'paper',
    };
  }

  public async executeTransfer(
    request: PaymentTransferQuoteRequest & { readonly approvalGrantId: string },
  ): Promise<PaymentTransferExecutionResult> {
    if (!request.approvalGrantId.trim()) {
      return {
        ok: false,
        railId: this.railId,
        mode: 'paper',
        receiptId: '',
        status: 'rejected',
        message: 'Explicit human approval grant is required before payment execution.',
        createdAt: new Date().toISOString(),
      };
    }
    return {
      ok: true,
      railId: this.railId,
      mode: 'paper',
      receiptId: `paper_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      status: 'simulated',
      message: `Simulated ${request.amountMinor} ${request.currency} via ${this.railId} (paper mode).`,
      createdAt: new Date().toISOString(),
    };
  }
}

/**
 * Agnostic registry for pluggable payment rails. Zero vendor or regional
 * payment method is hardcoded into core execution.
 */
export class PluggablePaymentRailRegistry {
  private readonly adapters = new Map<string, IPaymentRailAdapter>();

  constructor(options?: { readonly registerDefaultPaperRail?: boolean }) {
    if (options?.registerDefaultPaperRail !== false) {
      this.register(new PaperSimulationRailAdapter());
    }
  }

  public register(adapter: IPaymentRailAdapter): void {
    const key = adapter.railId.trim().toLowerCase();
    if (!key) {
      throw new Error('Payment rail adapter requires a non-empty railId.');
    }
    this.adapters.set(key, adapter);
  }

  public get(railId: string): IPaymentRailAdapter | null {
    return this.adapters.get(railId.trim().toLowerCase()) ?? null;
  }

  public list(): readonly IPaymentRailAdapter[] {
    return Array.from(this.adapters.values());
  }

  public async executeWithApproval(
    request: PaymentTransferQuoteRequest & { readonly approvalGrantId: string },
  ): Promise<PaymentTransferExecutionResult> {
    const adapter = this.get(request.railId);
    if (!adapter) {
      return {
        ok: false,
        railId: request.railId,
        mode: 'paper',
        receiptId: '',
        status: 'rejected',
        message: `No payment rail adapter registered for "${request.railId}".`,
        createdAt: new Date().toISOString(),
      };
    }
    if (!request.approvalGrantId.trim()) {
      return {
        ok: false,
        railId: adapter.railId,
        mode: adapter.mode,
        receiptId: '',
        status: 'rejected',
        message: 'Explicit human approval grant is required.',
        createdAt: new Date().toISOString(),
      };
    }
    return adapter.executeTransfer(request);
  }
}
