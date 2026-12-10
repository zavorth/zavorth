import { createHash, randomUUID } from 'node:crypto';
import type {
  PaymentConnectorMode,
  PaymentIntentInput,
  PaymentIntentResult,
  PaymentPreviewResult,
  PaymentExecutionInput,
  PaymentExecutionResult,
  PaymentReconciliationResult,
  ZavorthPaymentConnector,
} from '../../../../../contracts/transaction/ZavorthPaymentConnectorContract.js';
import { ZavorthTransactionApprovalLedgerService } from '../ZavorthTransactionApprovalLedgerService.js';
import { logger } from '../../../../../logger.js';
import { connectorCredentials } from '@zavorth/config/credentials';
import { UPIPaymentClient } from '../../../../ecosystem/infrastructure/connectors/upi-payment/upi-client.js';

export interface UPIConnectorConfig {
  merchantId?: string;
  merchantKey?: string;
  vpa?: string;
  baseUrl?: string;
  mode?: PaymentConnectorMode;
  ledgerService?: ZavorthTransactionApprovalLedgerService;
  now?: () => Date;
}

interface StoredUPIIntent {
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  payerVpa: string;
  payeeVpa: string;
  transactionRef: string;
  status: string;
  qrCode?: string;
  intentUrl?: string;
  gatewayTxnId?: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
}

interface StoredUPIExecution {
  executionId: string;
  intentId: string;
  amount: number;
  currency: string;
  payerVpa: string;
  payeeVpa: string;
  transactionId: string;
  status: string;
  executedAt: string;
  ledgerEntryId: string;
  receipt: string;
  refunded: boolean;
  gatewayTxnId?: string;
}

/**
 * Agnostic UPI Instant Payment Connector (NPCI).
 * Implements Indian Unified Payments Interface (UPI) via NPCI with VPA, QR codes, intent-based payments, and collect requests.
 */
export class UPIPaymentConnector implements ZavorthPaymentConnector {
  public readonly id = 'upi-payment';
  public readonly name = 'UPI Instant Payment (NPCI)';
  public readonly mode: PaymentConnectorMode;
  public readonly supportsLive = true;

  private readonly merchantId?: string;
  private readonly merchantKey?: string;
  private readonly vpa?: string;
  private readonly baseUrl: string;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly now: () => Date;
  private readonly intents = new Map<string, StoredUPIIntent>();
  private readonly executions = new Map<string, StoredUPIExecution>();

  constructor(config: UPIConnectorConfig = {}) {
    this.merchantId = config.merchantId || connectorCredentials.get('UPI_MERCHANT_ID');
    this.merchantKey = config.merchantKey || connectorCredentials.get('UPI_MERCHANT_KEY');
    this.vpa = config.vpa || connectorCredentials.get('UPI_VPA');
    this.baseUrl = config.baseUrl ?? 'https://api.npci.org.in/upi';
    this.mode = config.mode || (this.merchantId && this.merchantKey && this.vpa ? 'live' : 'paper');
    this.ledgerService = config.ledgerService || new ZavorthTransactionApprovalLedgerService();
    this.now = config.now || (() => new Date());
  }

  private ecosystemClient(): UPIPaymentClient {
    return new UPIPaymentClient({
      merchantId: this.merchantId,
      merchantKey: this.merchantKey,
      vpa: this.vpa,
      baseUrl: this.baseUrl,
    });
  }

  private isValidVPA(vpa: string): boolean {
    const vpaRegex = /^[a-zA-Z0-9.\-_]{1,50}@[a-zA-Z]{2,20}$/;
    return vpaRegex.test(vpa);
  }

  public async initIntent(input: PaymentIntentInput): Promise<PaymentIntentResult> {
    const now = this.now();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const transactionRef = `UPI${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const receiptId = `rcpt-upi-${createHash('sha256').update(`${input.intentId}:${transactionRef}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    const merchant = input.merchant;
    const payerVpa = (input.metadata?.payerVpa as string) || 'customer@bank';
    
    if (!this.isValidVPA(payerVpa)) {
      throw new Error('Invalid payer VPA format');
    }

    if (!this.vpa) {
      throw new Error('Payee VPA not configured');
    }

    if (this.mode === 'live') {
      try {
        const rail = await this.ecosystemClient().initPayment({
          intentId: input.intentId,
          amount: input.amount,
          currency: input.currency,
          payerVpa,
          merchantName: merchant,
          description: input.description,
        });
        const storedLive: StoredUPIIntent = {
          intentId: input.intentId,
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          merchant,
          payerVpa,
          payeeVpa: this.vpa!,
          transactionRef,
          status: 'initiated',
          qrCode: rail.qrCode,
          intentUrl: rail.upiUrl,
          gatewayTxnId: rail.gatewayTxnId,
          createdAt: now.toISOString(),
          expiresAt,
          receiptId,
        };
        this.intents.set(input.intentId, storedLive);
        logger.info(`[UPIConnector] Rail txn ${rail.gatewayTxnId} submitted for intent ${input.intentId}`);
        return {
          intentId: input.intentId,
          status: 'initiated',
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          merchant,
          connectorId: this.id,
          mode: this.mode,
          createdAt: storedLive.createdAt,
          expiresAt,
          receiptId,
        };
      } catch {
        return {
          intentId: input.intentId,
          status: 'failed',
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          merchant,
          connectorId: this.id,
          mode: this.mode,
          createdAt: now.toISOString(),
          expiresAt,
          receiptId,
        };
      }
    }

    const amount = input.amount.toFixed(2);
    const upiUrl = `upi://pay?pa=${this.vpa}&pn=${encodeURIComponent(merchant)}&am=${amount}&cu=${input.currency}&tn=${encodeURIComponent(input.description || 'Payment')}&tr=${transactionRef}`;
    const qrCode = Buffer.from(upiUrl).toString('base64');

    const stored: StoredUPIIntent = {
      intentId: input.intentId,
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      merchant,
      payerVpa,
      payeeVpa: this.vpa!,
      transactionRef,
      status: 'initiated',
      qrCode,
      intentUrl: upiUrl,
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
    this.intents.set(input.intentId, stored);

    logger.info(`[UPIConnector] Generated UPI intent ${input.intentId} txid=${transactionRef} amount=${input.amount} ${input.currency}`);

    return {
      intentId: input.intentId,
      status: 'initiated',
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      merchant,
      connectorId: this.id,
      mode: this.mode,
      createdAt: stored.createdAt,
      expiresAt,
      receiptId,
    };
  }

  public getStoredIntent(intentId: string): StoredUPIIntent | undefined {
    return this.intents.get(intentId);
  }

  public async preview(intentId: string): Promise<PaymentPreviewResult> {
    const intent = this.intents.get(intentId);
    if (!intent) {
      return {
        intentId,
        amount: 0,
        currency: 'INR',
        merchant: 'unknown',
        fees: 0,
        totalAmount: 0,
        mode: this.mode,
        approvalRequired: true,
        allowed: false,
        status: 'blocked',
        reason: `UPI intent ${intentId} was not found`,
      };
    }

    // UPI payments have 0 transaction fee for individuals
    return {
      intentId,
      amount: intent.amount,
      currency: 'INR',
      merchant: intent.merchant,
      fees: 0,
      totalAmount: intent.amount,
      mode: this.mode,
      approvalRequired: intent.amount > 0,
      allowed: true,
      status: 'ready',
    };
  }

  public async execute(input: PaymentExecutionInput): Promise<PaymentExecutionResult> {
    const intent = this.intents.get(input.intentId);
    if (!intent) {
      return {
        executionId: `exec-upi-failed-${randomUUID().slice(0, 8)}`,
        intentId: input.intentId,
        status: 'failed',
        mode: this.mode,
        amount: 0,
        currency: 'INR',
        merchant: 'unknown',
        ledgerEntryId: 'none',
        executedAt: this.now().toISOString(),
        receipt: '',
        error: `UPI intent ${input.intentId} not found`,
      };
    }

    if (this.mode === 'live' && input.allowLive) {
      if (!input.approvalToken || input.confirmedByOwner !== true) {
        return {
          executionId: `exec-upi-rejected-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'rejected',
          mode: this.mode,
          amount: intent.amount,
          currency: 'INR',
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: 'Missing signed consent artifact (approvalToken) from the unified decision card for live UPI execution',
        };
      }
    }

    let railReceipt: string | undefined;
    if (this.mode === 'live') {
      try {
        const gatewayTxnId = intent.gatewayTxnId;
        if (!gatewayTxnId) {
          throw new Error('UPI intent has no gateway transaction id (initIntent did not reach the gateway)');
        }
        const railStatus = await this.ecosystemClient().queryTransaction(gatewayTxnId);
        if (railStatus.status !== 'SUCCESS') {
          return {
            executionId: `exec-upi-failed-${randomUUID().slice(0, 8)}`,
            intentId: input.intentId,
            status: 'failed',
            mode: this.mode,
            amount: intent.amount,
            currency: 'INR',
            merchant: intent.merchant,
            ledgerEntryId: 'none',
            executedAt: this.now().toISOString(),
            receipt: '',
            error: `UPI payment ${gatewayTxnId} not settled (rail status ${railStatus.status})`,
          };
        }
        railReceipt = gatewayTxnId;
      } catch (error) {
        return {
          executionId: `exec-upi-failed-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'failed',
          mode: this.mode,
          amount: intent.amount,
          currency: 'INR',
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    const executionId = `exec-upi-${randomUUID()}`;
    const executedAt = this.now().toISOString();
    const receipt = railReceipt ?? `rcpt-upi-exec-${createHash('sha256').update(`${executionId}:${intent.transactionRef}:${executedAt}`).digest('hex')}`;

    const preview = this.ledgerService.buildPreviewFromText({
      text: `UPI instant payment of INR ${intent.amount.toFixed(2)} to ${intent.merchant} (txid: ${intent.transactionRef})`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    const ledgerEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: `UPI ${this.mode} transfer cleared`,
    });

    const storedExecution: StoredUPIExecution = {
      executionId,
      intentId: intent.intentId,
      amount: intent.amount,
      currency: 'INR',
      payerVpa: intent.payerVpa,
      payeeVpa: intent.payeeVpa,
      transactionId: intent.transactionRef,
      status: this.mode === 'live' ? 'executed' : 'paper_simulated',
      executedAt,
      ledgerEntryId: ledgerEntry.id,
      receipt,
      refunded: false,
      gatewayTxnId: intent.gatewayTxnId,
    };
    this.executions.set(executionId, storedExecution);

    return {
      executionId,
      intentId: intent.intentId,
      status: this.mode === 'live' ? 'executed' : 'paper_simulated',
      mode: this.mode,
      amount: intent.amount,
      currency: 'INR',
      merchant: intent.merchant,
      ledgerEntryId: ledgerEntry.id,
      executedAt,
      receipt,
    };
  }

  public async reconcile(executionId: string, refundAuditTest = false): Promise<PaymentReconciliationResult> {
    const execution = this.executions.get(executionId);
    if (!execution) {
      return {
        reconciliationId: `rec-upi-missing-${randomUUID().slice(0, 8)}`,
        executionId,
        status: 'discrepancy',
        amount: 0,
        currency: 'INR',
        ledgerConfirmed: false,
        receiptId: '',
      };
    }

    const reconciliationId = `rec-upi-${randomUUID()}`;

    if (this.mode === 'live' && execution.gatewayTxnId) {
      try {
        if (refundAuditTest) {
          const refund = await this.ecosystemClient().processRefund({
            transactionId: execution.gatewayTxnId,
            amount: execution.amount,
          });
          execution.refunded = true;
          return {
            reconciliationId,
            executionId,
            status: 'refunded',
            amount: execution.amount,
            currency: execution.currency,
            ledgerConfirmed: true,
            receiptId: execution.receipt,
            refunded: true,
            refundReceiptId: refund.refundId,
          };
        }

        const railStatus = await this.ecosystemClient().queryTransaction(execution.gatewayTxnId);
        if (railStatus.status === 'SUCCESS') {
          return {
            reconciliationId,
            executionId,
            status: 'reconciled',
            amount: execution.amount,
            currency: execution.currency,
            ledgerConfirmed: true,
            receiptId: execution.receipt,
            refunded: false,
          };
        }
        return {
          reconciliationId,
          executionId,
          status: 'discrepancy',
          amount: execution.amount,
          currency: execution.currency,
          ledgerConfirmed: false,
          receiptId: execution.receipt,
          refunded: false,
        };
      } catch {
        return {
          reconciliationId,
          executionId,
          status: 'discrepancy',
          amount: execution.amount,
          currency: execution.currency,
          ledgerConfirmed: false,
          receiptId: execution.receipt,
          refunded: false,
        };
      }
    }

    if (refundAuditTest) {
      execution.refunded = true;
      const refundReceiptId = `rcpt-upi-med-${createHash('sha256').update(`${executionId}:med:${this.now().toISOString()}`).digest('hex').slice(0, 16)}`;
      return {
        reconciliationId,
        executionId,
        status: 'refunded',
        amount: execution.amount,
        currency: 'INR',
        ledgerConfirmed: true,
        receiptId: execution.receipt,
        refunded: true,
        refundReceiptId,
      };
    }

    return {
      reconciliationId,
      executionId,
      status: 'reconciled',
      amount: execution.amount,
      currency: 'INR',
      ledgerConfirmed: true,
      receiptId: execution.receipt,
      refunded: false,
    };
  }

  public handleWebhook(payload: { upi?: Array<{ txid?: string; valor?: string }> }): { reconciled: boolean; count: number } {
    const count = payload.upi?.length || 0;
    logger.info(`[UPIConnector] Received NPCI webhook notification for ${count} transaction(s)`);
    return { reconciled: true, count };
  }
}
