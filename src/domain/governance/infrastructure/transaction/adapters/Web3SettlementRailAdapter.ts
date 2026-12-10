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
  AgentContextTaintTracker,
  globalAgentContextTaintTracker,
} from '../../../../security/sentinel/AgentContextTaintTracker.js';
import {
  Web3SettlementAdapter,
  type Web3Network,
  type Web3Token,
} from '../connectors/Web3SettlementAdapter.js';
import {
  UserCredentialVaultService,
  getGlobalUserCredentialVault,
} from '../../../../security/vault/UserCredentialVaultService.js';

export interface Web3SettlementRailAdapterOptions {
  readonly id?: string;
  readonly name?: string;
  readonly web3Adapter?: Web3SettlementAdapter;
  readonly vaultService?: UserCredentialVaultService;
  readonly taintTracker?: AgentContextTaintTracker;
  readonly defaultNetwork?: Web3Network;
  readonly defaultToken?: Web3Token;
  readonly destinationAllowList?: readonly string[];
  readonly maxPerTransactionLimit?: number;
  readonly declaredFeeHint?: number;
  readonly rpcUrl?: string;
}

export class Web3SettlementRailAdapter implements ZavorthValueRailAdapter {
  public readonly id: string;
  public readonly name: string;
  public readonly railType = 'crypto' as const;
  public readonly supportedActions: readonly ZavorthTransactionActionKind[] = [
    'payment-submit',
    'purchase-submit',
    'asset-transfer',
    'currency-conversion',
  ];
  public readonly declaredFeeHint: number;

  private readonly web3Adapter: Web3SettlementAdapter;
  private readonly vaultService: UserCredentialVaultService;
  private readonly taintTracker: AgentContextTaintTracker;
  private readonly defaultNetwork: Web3Network;
  private readonly defaultToken: Web3Token;
  private readonly destinationAllowList: readonly string[];
  private readonly maxPerTransactionLimit: number;
  private readonly rpcUrl?: string;

  public constructor(options: Web3SettlementRailAdapterOptions = {}) {
    this.id = options.id ?? 'zavorth.rail.crypto.web3-settlement';
    this.name = options.name ?? 'Zavorth Web3 Settlement Autonomous Rail';
    this.web3Adapter = options.web3Adapter ?? new Web3SettlementAdapter();
    this.vaultService = options.vaultService ?? getGlobalUserCredentialVault();
    this.taintTracker = options.taintTracker ?? globalAgentContextTaintTracker;
    this.defaultNetwork = options.defaultNetwork ?? 'base';
    this.defaultToken = options.defaultToken ?? 'USDC';
    this.destinationAllowList = options.destinationAllowList ?? [];
    this.declaredFeeHint = options.declaredFeeHint ?? 0.005; // 0.005 USD on Base / L2
    this.maxPerTransactionLimit = options.maxPerTransactionLimit ?? 100000;
    this.rpcUrl = options.rpcUrl;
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
        error: 'Session context is TAINTED - Web3 settlement blocked by Sentinel',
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
        error: `Action kind "${intent.actionKind}" is not supported by Web3 crypto rail`,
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
        error: `Transaction amount ${intent.amount} exceeds Web3 transaction cap of ${this.maxPerTransactionLimit}`,
      };
    }

    const network = this.resolveNetwork(intent);
    const token = this.resolveToken(intent);
    const recipient = this.resolveRecipientAddress(intent);

    if (!recipient) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: token,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: 'Missing recipient Web3 address or ENS domain',
      };
    }

    // 4. Address validation
    if (!this.web3Adapter.validateAddress(recipient, network)) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: token,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Recipient address "${recipient}" is invalid for Web3 network "${network}"`,
      };
    }

    // 5. Allow-list verification
    const allowList = this.resolveAllowList(intent);
    if (allowList.length > 0 && !this.web3Adapter.isAddressAllowed(recipient, allowList)) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: token,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Recipient address "${recipient}" is not authorized on Web3 wallet allow-list`,
      };
    }

    // 6. RPC Simulation & Gas estimation in Gwei
    const gasEstimate = this.web3Adapter.estimateGas(network);
    const quoteId = `quote-web3-${randomUUID().slice(0, 12)}`;

    return {
      viable: true,
      estimatedFee: gasEstimate.estimatedFeeUsd,
      feeCurrency: token,
      balanceSufficient: true,
      networkHealthy: true,
      simulatedAt,
      quoteId,
      estimatedSettlementMs: gasEstimate.estimatedSettlementMs,
      warnings: [`RPC dry-run simulated on ${network} network (${gasEstimate.gasPriceGwei} Gwei, ~${gasEstimate.estimatedSettlementMs}ms)`],
    };
  }

  public async executeAction(input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> {
    const executedAt = new Date().toISOString();

    // 1. Sentinel Taint Check
    if (this.taintTracker.isTainted()) {
      return {
        success: false,
        transactionId: `tx-web3-tainted-${randomUUID()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: 'Session context is TAINTED - Web3 settlement aborted by Sentinel',
      };
    }

    const network = this.resolveNetwork(input);
    const token = this.resolveToken(input);
    const recipient = this.resolveRecipientAddress(input);

    if (!recipient) {
      return {
        success: false,
        transactionId: `tx-web3-invalid-${randomUUID()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: 'Missing recipient Web3 address',
      };
    }

    if (!this.web3Adapter.validateAddress(recipient, network)) {
      return {
        success: false,
        transactionId: `tx-web3-invalid-address-${randomUUID()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: `Invalid Web3 recipient address "${recipient}" for network "${network}"`,
      };
    }

    const allowList = this.resolveAllowList(input);
    if (allowList.length > 0 && !this.web3Adapter.isAddressAllowed(recipient, allowList)) {
      return {
        success: false,
        transactionId: `tx-web3-blocked-allowlist-${randomUUID()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: `Recipient address "${recipient}" is not on Web3 wallet allow-list`,
      };
    }

    try {
      // 2. Perform secure local signing and broadcasting
      const broadcastResult = await this.web3Adapter.signAndBroadcast({
        network,
        token,
        amount: input.amount,
        recipient,
        vaultService: this.vaultService,
        vaultCredentialId: typeof input.metadata?.vaultCredentialId === 'string' ? input.metadata.vaultCredentialId : undefined,
        rpcUrl: typeof input.metadata?.rpcUrl === 'string' ? input.metadata.rpcUrl : undefined,
        privateKey: typeof input.metadata?.privateKey === 'string' ? input.metadata.privateKey : undefined,
      });

      // 3. Build immutable SHA-256 audit receipt
      const receiptPayload = JSON.stringify({
        railId: this.id,
        txHash: broadcastResult.txHash,
        network: broadcastResult.network,
        token: broadcastResult.token,
        amount: broadcastResult.amount,
        recipient: broadcastResult.recipient,
        gasGwei: broadcastResult.gasGwei,
        feeUsd: broadcastResult.feeAmount,
        signatureReceipt: broadcastResult.signatureReceipt,
        settlementMode: broadcastResult.settlementMode,
        executedAt,
      });
      const receiptHash = createHash('sha256').update(receiptPayload).digest('hex');

      return {
        success: true,
        transactionId: broadcastResult.txHash,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash,
        executedAt,
        declaredFeeHint: this.declaredFeeHint,
        realFee: broadcastResult.feeAmount,
        feeCurrency: broadcastResult.token,
      };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        transactionId: `tx-web3-err-${randomUUID()}`,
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
    try {
      const probed = await this.web3Adapter.probeWalletBalance({
        network: this.defaultNetwork,
        token: this.defaultToken,
        vaultService: this.vaultService,
        rpcUrl: this.rpcUrl,
      });
      return {
        balance: probed.balance,
        currency: this.defaultToken,
        isStale: false,
        probedAt: new Date().toISOString(),
        details: {
          providerId: this.id,
          network: this.defaultNetwork,
          mode: 'web3_rpc_balance_probe',
          walletAddress: probed.address,
        },
      };
    } catch (error) {
      return {
        balance: 0,
        currency: this.defaultToken,
        isStale: true,
        probedAt: new Date().toISOString(),
        details: {
          providerId: this.id,
          network: this.defaultNetwork,
          mode: 'web3_rpc_balance_probe',
          error: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }

  public getWeb3Adapter(): Web3SettlementAdapter {
    return this.web3Adapter;
  }

  private resolveNetwork(target: { readonly metadata?: Readonly<Record<string, unknown>> }): Web3Network {
    if (typeof target.metadata?.network === 'string') {
      const n = target.metadata.network.toLowerCase().trim();
      if (['base', 'arbitrum', 'solana', 'polygon', 'ethereum'].includes(n)) {
        return n as Web3Network;
      }
    }
    return this.defaultNetwork;
  }

  private resolveToken(target: { readonly currency: string; readonly metadata?: Readonly<Record<string, unknown>> }): Web3Token {
    if (typeof target.metadata?.token === 'string') {
      const t = target.metadata.token.toUpperCase().trim();
      if (['USDC', 'USDT', 'ETH', 'SOL', 'MATIC'].includes(t)) {
        return t as Web3Token;
      }
    }
    const curr = target.currency.toUpperCase().trim();
    if (['USDC', 'USDT', 'ETH', 'SOL', 'MATIC'].includes(curr)) {
      return curr as Web3Token;
    }
    return this.defaultToken;
  }

  private resolveRecipientAddress(target: {
    readonly domainOrAddress?: string;
    readonly recipient?: string;
    readonly metadata?: Readonly<Record<string, unknown>>;
  }): string {
    if (target.domainOrAddress && target.domainOrAddress.trim()) {
      return target.domainOrAddress.trim();
    }
    if (target.recipient && target.recipient.trim()) {
      return target.recipient.trim();
    }
    if (typeof target.metadata?.walletAddress === 'string') {
      return target.metadata.walletAddress.trim();
    }
    return '';
  }

  private resolveAllowList(target: { readonly metadata?: Readonly<Record<string, unknown>> }): readonly string[] {
    if (Array.isArray(target.metadata?.allowList)) {
      return target.metadata.allowList.filter((item): item is string => typeof item === 'string');
    }
    return this.destinationAllowList;
  }
}
