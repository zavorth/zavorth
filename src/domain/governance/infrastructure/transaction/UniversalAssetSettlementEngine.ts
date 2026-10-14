import crypto from 'node:crypto';
import type {
  SettlementTransactionCandidate,
  SettlementTransactionReceipt,
  MultiCurrencyBalanceSummary,
} from '../../../../contracts/transaction/UniversalAssetSettlementContract.js';
import { UniversalCardIssuanceService } from './UniversalCardIssuanceService.js';
import { Web3SettlementAdapter } from './connectors/Web3SettlementAdapter.js';

export interface SettlementEngineOptions {
  readonly cardService?: UniversalCardIssuanceService;
  readonly web3Adapter?: Web3SettlementAdapter;
  readonly clock?: () => Date;
}

export class UniversalAssetSettlementEngine {
  private readonly cardService: UniversalCardIssuanceService;
  private readonly web3Adapter: Web3SettlementAdapter;
  private readonly clock: () => Date;

  private readonly receipts: SettlementTransactionReceipt[] = [];
  private readonly balances = new Map<string, number>();

  constructor(options: SettlementEngineOptions = {}) {
    this.cardService = options.cardService ?? new UniversalCardIssuanceService();
    this.web3Adapter = options.web3Adapter ?? new Web3SettlementAdapter();
    this.clock = options.clock ?? (() => new Date());
  }

  public getCardService(): UniversalCardIssuanceService {
    return this.cardService;
  }

  public getWeb3Adapter(): Web3SettlementAdapter {
    return this.web3Adapter;
  }

  public async processSettlement(
    candidate: SettlementTransactionCandidate,
  ): Promise<SettlementTransactionReceipt> {
    const timestamp = this.clock().toISOString();
    const transactionId = candidate.transactionId || `tx_${crypto.randomBytes(8).toString('hex')}`;
    const currency = candidate.currency.toUpperCase();

    // 1. Anti-Taint Gate check
    if (candidate.contextTainted) {
      const receipt = this.buildReceipt({
        transactionId,
        rail: candidate.rail,
        settlementMode: candidate.settlementMode ?? 'paper',
        amount: candidate.amount,
        currency,
        sender: candidate.sender,
        recipient: candidate.recipient,
        status: 'blocked_by_taint',
        reason: 'Execution context is flagged as TAINTED. Financial settlement blocked by sovereign security policy.',
        taintStatus: 'tainted',
        settledAt: timestamp,
      });
      this.receipts.push(receipt);
      return receipt;
    }

    // 2. Route by Settlement Rail
    switch (candidate.rail) {
      case 'card_network':
        return this.settleCardNetwork(candidate, transactionId, currency, timestamp);
      case 'lightning_l402':
        return this.settleLightning(candidate, transactionId, currency, timestamp);
      case 'stablecoin_evm':
      case 'stablecoin_solana':
        return this.settleStablecoin(candidate, transactionId, currency, timestamp);
      case 'conditional_escrow':
        return this.settleEscrow(candidate, transactionId, currency, timestamp);
      case 'fiat_bank':
      default:
        return this.settleFiat(candidate, transactionId, currency, timestamp);
    }
  }

  public getBalanceSummary(): MultiCurrencyBalanceSummary {
    const balancesObj: Record<string, number> = {};
    for (const [curr, amt] of this.balances.entries()) {
      balancesObj[curr] = amt;
    }

    return {
      balances: balancesObj,
      totalTransactionsCount: this.receipts.length,
      activeCardsCount: this.cardService.listCards({ status: 'active' }).length,
      generatedAt: this.clock().toISOString(),
    };
  }

  public listReceipts(limit: number = 50): readonly SettlementTransactionReceipt[] {
    return this.receipts.slice(-limit);
  }

  private async settleCardNetwork(
    tx: SettlementTransactionCandidate,
    transactionId: string,
    currency: string,
    timestamp: string,
  ): Promise<SettlementTransactionReceipt> {
    if (!tx.cardId) {
      return this.rejectTransaction(tx, transactionId, currency, timestamp, 'Missing cardId for card_network rail.');
    }

    const auth = await this.cardService.authorizeTransaction(tx.cardId, tx, this.clock());
    if (!auth.authorized) {
      return this.rejectTransaction(
        tx,
        transactionId,
        currency,
        timestamp,
        `Card policy violation [${auth.rejectionCode}]: ${auth.reason}`,
      );
    }

    await this.cardService.settleTransaction(tx.cardId, tx.amount);
    this.adjustBalance(currency, -tx.amount);

    const receipt = this.buildReceipt({
      transactionId,
      rail: 'card_network',
      settlementMode: tx.settlementMode ?? 'paper',
      amount: tx.amount,
      currency,
      sender: tx.sender,
      recipient: tx.recipient,
      status: 'settled',
      taintStatus: 'clean',
      settledAt: timestamp,
    });
    this.receipts.push(receipt);
    return receipt;
  }

  private async settleLightning(
    tx: SettlementTransactionCandidate,
    transactionId: string,
    currency: string,
    timestamp: string,
  ): Promise<SettlementTransactionReceipt> {
    let preimage = '';
    if (tx.invoiceL402) {
      preimage = crypto.randomBytes(32).toString('hex');
    }
    this.adjustBalance('SAT', -tx.amount);

    const receipt = this.buildReceipt({
      transactionId,
      rail: 'lightning_l402',
      settlementMode: tx.settlementMode ?? 'paper',
      amount: tx.amount,
      currency: 'SAT',
      sender: tx.sender,
      recipient: tx.recipient,
      status: 'settled',
      preimage,
      taintStatus: 'clean',
      settledAt: timestamp,
    });
    this.receipts.push(receipt);
    return receipt;
  }

  private async settleStablecoin(
    tx: SettlementTransactionCandidate,
    transactionId: string,
    currency: string,
    timestamp: string,
  ): Promise<SettlementTransactionReceipt> {
    const network = tx.rail === 'stablecoin_solana' ? 'solana' : 'base';
    const token = currency === 'USDT' ? 'USDT' : 'USDC';
    const transfer = await this.web3Adapter.transferStablecoin(network, token, tx.amount, tx.recipient);

    this.adjustBalance(token, -tx.amount);

    const receipt = this.buildReceipt({
      transactionId,
      rail: tx.rail,
      settlementMode: transfer.settlementMode,
      amount: tx.amount,
      currency: token,
      sender: tx.sender,
      recipient: tx.recipient,
      status: 'settled',
      txHash: transfer.txHash,
      taintStatus: 'clean',
      settledAt: timestamp,
    });
    this.receipts.push(receipt);
    return receipt;
  }

  private async settleEscrow(
    tx: SettlementTransactionCandidate,
    transactionId: string,
    currency: string,
    timestamp: string,
  ): Promise<SettlementTransactionReceipt> {
    const escrow = this.web3Adapter.createEscrow(
      tx.amount,
      currency,
      tx.escrowCondition || 'Execution of authorized agent task',
    );
    this.adjustBalance(currency, -tx.amount);

    const receipt = this.buildReceipt({
      transactionId,
      rail: 'conditional_escrow',
      settlementMode: tx.settlementMode ?? 'paper',
      amount: tx.amount,
      currency,
      sender: tx.sender,
      recipient: tx.recipient,
      status: 'pending_escrow',
      reason: `Funds held under escrowId "${escrow.escrowId}". Awaiting proof-of-work receipt.`,
      taintStatus: 'clean',
      settledAt: timestamp,
    });
    this.receipts.push(receipt);
    return receipt;
  }

  private async settleFiat(
    tx: SettlementTransactionCandidate,
    transactionId: string,
    currency: string,
    timestamp: string,
  ): Promise<SettlementTransactionReceipt> {
    this.adjustBalance(currency, -tx.amount);

    const receipt = this.buildReceipt({
      transactionId,
      rail: 'fiat_bank',
      settlementMode: tx.settlementMode ?? 'paper',
      amount: tx.amount,
      currency,
      sender: tx.sender,
      recipient: tx.recipient,
      status: 'settled',
      taintStatus: 'clean',
      settledAt: timestamp,
    });
    this.receipts.push(receipt);
    return receipt;
  }

  private rejectTransaction(
    tx: SettlementTransactionCandidate,
    transactionId: string,
    currency: string,
    timestamp: string,
    reason: string,
  ): SettlementTransactionReceipt {
    const receipt = this.buildReceipt({
      transactionId,
      rail: tx.rail,
      settlementMode: tx.settlementMode ?? 'paper',
      amount: tx.amount,
      currency,
      sender: tx.sender,
      recipient: tx.recipient,
      status: 'rejected',
      reason,
      taintStatus: 'clean',
      settledAt: timestamp,
    });
    this.receipts.push(receipt);
    return receipt;
  }

  private adjustBalance(currency: string, delta: number): void {
    const curr = currency.toUpperCase();
    const current = this.balances.get(curr) || 0;
    this.balances.set(curr, current + delta);
  }

  private buildReceipt(
    data: Omit<SettlementTransactionReceipt, 'receiptId' | 'receiptHash'>,
  ): SettlementTransactionReceipt {
    const rawPayload = JSON.stringify({
      transactionId: data.transactionId,
      rail: data.rail,
      settlementMode: data.settlementMode,
      amount: data.amount,
      currency: data.currency,
      status: data.status,
      sender: data.sender,
      recipient: data.recipient,
      settledAt: data.settledAt,
    });
    const receiptHash = crypto.createHash('sha256').update(rawPayload).digest('hex');
    const receiptId = `rcpt-settle-${receiptHash.slice(0, 16)}`;

    return {
      receiptId,
      receiptHash,
      ...data,
    };
  }
}
