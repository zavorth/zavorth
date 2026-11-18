import { CONTRACTS } from '../registry.js';
export const PAYMENT_CONNECTOR_CONTRACT_VERSION = CONTRACTS.PAYMENT_CONNECTOR;

export type PaymentConnectorMode = 'paper' | 'live';

export type PaymentIntentInput = {
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  description: string;
  customerReference?: string;
  metadata?: Record<string, unknown>;
};

export type PaymentIntentResult = {
  intentId: string;
  status: 'initiated' | 'failed';
  amount: number;
  currency: string;
  merchant: string;
  connectorId: string;
  mode: PaymentConnectorMode;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
};

export type PaymentPreviewResult = {
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  fees: number;
  totalAmount: number;
  mode: PaymentConnectorMode;
  approvalRequired: boolean;
  allowed: boolean;
  status: 'ready' | 'blocked';
  reason?: string;
};

export type PaymentExecutionInput = {
  intentId: string;
  /**
   * Signed consent artifact from the unified decision card (the approval-ledger
   * security lease entry id). Live settlement requires it; owner phrases and
   * separate activation rituals are forbidden.
   */
  approvalToken?: string;
  confirmedByOwner?: boolean;
  allowLive?: boolean;
};

export type PaymentExecutionResult = {
  executionId: string;
  intentId: string;
  status: 'executed' | 'paper_simulated' | 'rejected' | 'failed';
  mode: PaymentConnectorMode;
  amount: number;
  currency: string;
  merchant: string;
  ledgerEntryId: string;
  executedAt: string;
  receipt: string;
  error?: string;
};

export type PaymentReconciliationResult = {
  reconciliationId: string;
  executionId: string;
  status: 'reconciled' | 'discrepancy' | 'refunded';
  amount: number;
  currency: string;
  ledgerConfirmed: boolean;
  receiptId: string;
  refunded?: boolean;
  refundReceiptId?: string;
};

export class NeedsConnectorError extends Error {
  public readonly code = 'needs-connector' as const;
  public constructor(message = 'No payment connector configured or active for this operation') {
    super(message);
    this.name = 'NeedsConnectorError';
  }
}

export interface ZavorthPaymentConnector {
  readonly id: string;
  readonly name: string;
  readonly mode: PaymentConnectorMode;
  readonly supportsLive: boolean;
  initIntent(input: PaymentIntentInput): Promise<PaymentIntentResult>;
  preview(intentId: string): Promise<PaymentPreviewResult>;
  execute(input: PaymentExecutionInput): Promise<PaymentExecutionResult>;
  reconcile(executionId: string, refundAuditTest?: boolean): Promise<PaymentReconciliationResult>;
}
