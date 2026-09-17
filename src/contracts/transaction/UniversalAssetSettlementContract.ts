/**
 * Universal Asset, Multi-Currency & Settlement Contracts (F18.2).
 *
 * Defines contracts for universal multi-currency asset movements,
 * N-card issuance with custom declarative rule policies,
 * Web3 / Lightning L402 / Stablecoin rails, and anti-taint cashflow audit receipts.
 */

export type SupportedCurrency =
  | 'USD'
  | 'EUR'
  | 'BRL'
  | 'GBP'
  | 'JPY'
  | 'BTC'
  | 'ETH'
  | 'SOL'
  | 'USDC'
  | 'USDT'
  | string;

export type CardLifecycleMode =
  | 'single_use'
  | 'rolling_budget'
  | 'merchant_locked'
  | 'permanent_supervised'
  | 'custom_rules';

export interface CardPolicyRule {
  readonly allowedCurrencies?: readonly string[];
  readonly allowedMerchants?: readonly string[];
  readonly maxAmountPerTransaction?: number;
  readonly maxDailyTransactions?: number;
  readonly allowedDaysOfWeek?: readonly number[]; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  readonly allowedHoursOfDay?: { readonly start: number; readonly end: number }; // [start, end) in 24h
  readonly allowedMccCategories?: readonly string[];
  readonly requireHumanApprovalAbove?: number;
}

export interface UniversalCardRecord {
  readonly cardId: string;
  readonly issuerId: string;
  readonly last4: string;
  readonly cardholderName: string;
  readonly mode: CardLifecycleMode;
  readonly currency: string;
  readonly spendLimit: number;
  currentSpend: number;
  dailyTransactionCount: number;
  status: 'active' | 'frozen' | 'terminated';
  readonly rules: CardPolicyRule;
  readonly merchantWhitelist?: readonly string[];
  readonly createdAt: string;
  readonly expiresAt?: string;
}

export type SettlementRail =
  | 'fiat_bank'
  | 'card_network'
  | 'lightning_l402'
  | 'stablecoin_evm'
  | 'stablecoin_solana'
  | 'conditional_escrow';

export interface SettlementTransactionCandidate {
  readonly transactionId?: string;
  readonly rail: SettlementRail;
  readonly amount: number;
  readonly currency: string;
  readonly recipient: string;
  readonly sender: string;
  readonly cardId?: string;
  readonly merchantDomain?: string;
  readonly mccCategory?: string;
  readonly invoiceL402?: string;
  readonly escrowCondition?: string;
  readonly contextTainted?: boolean;
  readonly settlementMode?: 'live' | 'paper';
}

export interface SettlementTransactionReceipt {
  readonly receiptId: string;
  readonly transactionId: string;
  readonly rail: SettlementRail;
  readonly settlementMode: 'live' | 'paper';
  readonly amount: number;
  readonly currency: string;
  readonly sender: string;
  readonly recipient: string;
  readonly status: 'settled' | 'pending_escrow' | 'rejected' | 'blocked_by_taint';
  readonly reason?: string;
  readonly receiptHash: string;
  readonly preimage?: string;
  readonly txHash?: string;
  readonly taintStatus: 'clean' | 'tainted';
  readonly settledAt: string;
}

export interface MultiCurrencyBalanceSummary {
  readonly balances: Readonly<Record<string, number>>;
  readonly totalTransactionsCount: number;
  readonly activeCardsCount: number;
  readonly generatedAt: string;
}
