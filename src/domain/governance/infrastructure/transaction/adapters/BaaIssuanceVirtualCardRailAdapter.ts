import { createHash, randomUUID } from 'node:crypto';
import type {
  ZavorthValueRailAdapter,
  ValueTransactionIntent,
  ValueRailRehearseResult,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
  ValueRailBalanceProbeResult,
  ZavorthTransactionActionKind,
} from '../../../../../contracts/transaction/ZavorthTransactionPlaneContract.js';
import {
  DisposableVirtualCardService,
  type VirtualCardGrant,
} from '../DisposableVirtualCardService.js';
import { CardIssuanceProviderRegistry } from '../CardIssuanceProviderRegistry.js';
import {
  AgentContextTaintTracker,
  globalAgentContextTaintTracker,
} from '../../../../security/sentinel/AgentContextTaintTracker.js';
import { TransactionCredentialResolverService } from '../TransactionCredentialResolverService.js';
import type { UserCredentialVaultService } from '../../../../security/vault/UserCredentialVaultService.js';

export interface BaaIssuanceVirtualCardRailAdapterOptions {
  readonly id?: string;
  readonly name?: string;
  readonly cardService?: DisposableVirtualCardService;
  readonly providerRegistry?: CardIssuanceProviderRegistry;
  readonly taintTracker?: AgentContextTaintTracker;
  readonly vaultService?: UserCredentialVaultService;
  readonly defaultPersonaId?: string;
  readonly declaredFeeHint?: number;
  readonly maxPerTransactionLimit?: number;
  readonly requireCredentials?: boolean;
}

export class BaaIssuanceVirtualCardRailAdapter implements ZavorthValueRailAdapter {
  public readonly id: string;
  public readonly name: string;
  public readonly railType = 'card' as const;
  public readonly supportedActions: readonly ZavorthTransactionActionKind[] = [
    'purchase-submit',
    'payment-submit',
    'subscription-create',
    'api-credit-purchase',
  ];
  public readonly declaredFeeHint: number;

  private readonly cardService: DisposableVirtualCardService;
  private readonly providerRegistry: CardIssuanceProviderRegistry;
  private readonly taintTracker: AgentContextTaintTracker;
  private readonly vaultService?: UserCredentialVaultService;
  private readonly defaultPersonaId: string;
  private readonly maxPerTransactionLimit: number;
  private readonly requireCredentials: boolean;
  private readonly activeGrantsByQuoteId = new Map<string, VirtualCardGrant>();

  public constructor(options: BaaIssuanceVirtualCardRailAdapterOptions = {}) {
    this.id = options.id ?? 'zavorth.rail.card.baa-issuance';
    this.name = options.name ?? 'Zavorth BaaIssuance Virtual Card Rail';
    this.cardService = options.cardService ?? new DisposableVirtualCardService();
    this.providerRegistry = options.providerRegistry ?? new CardIssuanceProviderRegistry();
    this.taintTracker = options.taintTracker ?? globalAgentContextTaintTracker;
    this.vaultService = options.vaultService;
    this.defaultPersonaId = options.defaultPersonaId ?? 'default-operator';
    this.declaredFeeHint = options.declaredFeeHint ?? 0.0;
    this.maxPerTransactionLimit = options.maxPerTransactionLimit ?? 5000;
    this.requireCredentials = options.requireCredentials ?? false;
  }

  public async rehearse(intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> {
    const simulatedAt = new Date().toISOString();

    // 1. Sentinel Taint Check: Fail-closed if session context is tainted
    if (this.taintTracker.isTainted()) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: false,
        simulatedAt,
        error: 'Session context is TAINTED - virtual card issuance blocked by Sentinel',
      };
    }

    // 2. Action Kind validation
    if (!this.supportedActions.includes(intent.actionKind)) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Action kind "${intent.actionKind}" is not supported by card rail`,
      };
    }

    // 2b. Card Credential Check for Live/Configured execution
    const credStatus = TransactionCredentialResolverService.resolveCardIssuanceCredentials(this.vaultService);
    if (!credStatus.available && (this.requireCredentials || intent.metadata?.environment === 'live' || intent.metadata?.requireLiveCredential === true)) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: false,
        simulatedAt,
        error: credStatus.missingMessage ?? 'Credential not found. Configure your provider keys in .env or send them through the vault.',
      };
    }

    // 3. Amount & Limits validation
    if (intent.amount <= 0) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Invalid transaction amount: ${intent.amount}`,
      };
    }

    if (intent.amount > this.maxPerTransactionLimit) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Transaction amount ${intent.amount} exceeds card ceiling of ${this.maxPerTransactionLimit}`,
      };
    }

    const merchantDomain = this.resolveMerchantDomain(intent);
    if (!merchantDomain) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: 'Missing merchant domain or recipient for virtual card issuance',
      };
    }

    // Estimated fee: interchange / network fee simulation
    const estimatedFee = this.declaredFeeHint;
    const quoteId = `quote-vc-${randomUUID()}`;

    return {
      viable: true,
      estimatedFee,
      feeCurrency: intent.currency,
      balanceSufficient: true,
      networkHealthy: true,
      simulatedAt,
      quoteId,
      estimatedSettlementMs: 1200,
    };
  }

  public async executeAction(input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> {
    const executedAt = new Date().toISOString();

    // 1. Sentinel Taint Check
    if (this.taintTracker.isTainted()) {
      return {
        success: false,
        transactionId: `tx-tainted-${randomUUID()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: 'Session context is TAINTED - virtual card execution aborted by Sentinel',
      };
    }

    // 1b. Card Credential Check for Live/Configured execution
    const credStatus = TransactionCredentialResolverService.resolveCardIssuanceCredentials(this.vaultService);
    if (!credStatus.available && (this.requireCredentials || input.metadata?.environment === 'live' || input.metadata?.requireLiveCredential === true)) {
      return {
        success: false,
        transactionId: `tx-card-no-cred-${randomUUID().slice(0, 8)}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: credStatus.missingMessage ?? 'Credential not found. Configure your provider keys in .env or send them through the vault.',
      };
    }

    const merchantDomain = this.resolveMerchantDomain(input);
    if (!merchantDomain) {
      return {
        success: false,
        transactionId: `tx-failed-${randomUUID()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: 'Missing merchant domain for card checkout',
      };
    }

    try {
      // 2. Issue a single-use disposable virtual card grant
      const grant = this.cardService.issueCard({
        personaId: this.defaultPersonaId,
        merchantDomain,
        maxAmount: input.amount,
        currency: input.currency,
        ttlSeconds: 300,
      });

      // 3. Execute checkout immediately (burn-after-spend lifecycle)
      const checkoutResult = this.cardService.checkout({
        grantId: grant.grantId,
        amount: input.amount,
        currency: input.currency,
        merchantDomain,
        description: input.description,
      });

      if (checkoutResult.status !== 'approved' || !checkoutResult.burned) {
        return {
          success: false,
          transactionId: checkoutResult.transactionId,
          actionKind: input.actionKind,
          amount: input.amount,
          currency: input.currency,
          railType: this.railType,
          receiptHash: '',
          executedAt,
          error: checkoutResult.error ?? 'Virtual card checkout was rejected by issuer',
        };
      }

      // 4. Construct immutable SHA-256 receipt
      const receiptPayload = JSON.stringify({
        railId: this.id,
        transactionId: checkoutResult.transactionId,
        grantId: grant.grantId,
        ledgerEntryId: checkoutResult.ledgerEntryId,
        receiptId: checkoutResult.receiptId,
        amount: input.amount,
        currency: input.currency,
        merchantDomain,
        burned: checkoutResult.burned,
        executedAt,
      });
      const receiptHash = createHash('sha256').update(receiptPayload).digest('hex');

      return {
        success: true,
        transactionId: checkoutResult.transactionId,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash,
        executedAt,
        declaredFeeHint: this.declaredFeeHint,
        realFee: 0,
        feeCurrency: input.currency,
      };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        transactionId: `tx-err-${randomUUID()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: errorMessage,
      };
    }
  }

  public async probeBalance(): Promise<ValueRailBalanceProbeResult> {
    return {
      balance: 0,
      currency: 'USD',
      isStale: true,
      probedAt: new Date().toISOString(),
      details: {
        providerId: this.id,
        cardIssuanceMode: 'disposable_single_use',
        burnAfterSpendEnforced: true,
        balanceSource: 'unconfigured',
        error: 'NOT_CONFIGURED: BaaS balance API is not configured; no balance is claimed',
      },
    };
  }

  public getDisposableCardService(): DisposableVirtualCardService {
    return this.cardService;
  }

  public getProviderRegistry(): CardIssuanceProviderRegistry {
    return this.providerRegistry;
  }

  private resolveMerchantDomain(target: { readonly domainOrAddress?: string; readonly recipient?: string }): string {
    if (target.domainOrAddress && target.domainOrAddress.trim()) {
      return target.domainOrAddress.trim().toLowerCase();
    }
    if (target.recipient && target.recipient.trim()) {
      return target.recipient.trim().toLowerCase();
    }
    return '';
  }
}
