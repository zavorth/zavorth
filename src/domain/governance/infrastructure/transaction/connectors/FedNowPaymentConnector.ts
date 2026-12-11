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
import { FedNowPaymentClient } from '../../../../ecosystem/infrastructure/connectors/fednow-payment/fednow-client.js';

export interface FedNowConnectorConfig {
  participantId?: string;
  certificate?: string;
  privateKey?: string;
  routingNumber?: string;
  baseUrl?: string;
  mode?: PaymentConnectorMode;
  ledgerService?: ZavorthTransactionApprovalLedgerService;
  now?: () => Date;
}

interface StoredFedNowIntent {
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  senderRoutingNumber: string;
  senderAccountNumber: string;
  receiverRoutingNumber: string;
  receiverAccountNumber: string;
  transactionId: string;
  messageId: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
}

interface StoredFedNowExecution {
  executionId: string;
  intentId: string;
  amount: number;
  currency: string;
  senderRoutingNumber: string;
  senderAccountNumber: string;
  receiverRoutingNumber: string;
  receiverAccountNumber: string;
  transactionId: string;
  status: string;
  executedAt: string;
  ledgerEntryId: string;
  receipt: string;
  refunded: boolean;
}

/**
 * Agnostic FedNow Instant Payment Connector (Federal Reserve).
 * Implements US Federal Reserve FedNow Service with ISO 20022 messaging.
 */
export class FedNowPaymentConnector {
  public readonly id = 'fednow-payment';
  public readonly name = 'FedNow Instant Payment (Federal Reserve)';
  public readonly mode: PaymentConnectorMode;
  public readonly supportsLive = true;

  private readonly participantId?: string;
  private readonly certificate?: string;
  private readonly privateKey?: string;
  private readonly routingNumber?: string;
  private readonly baseUrl: string;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly now: () => Date;
  private readonly intents = new Map<string, StoredFedNowIntent>();
  private readonly executions = new Map<string, StoredFedNowExecution>();

  constructor(config: FedNowConnectorConfig = {}) {
    this.participantId = config.participantId || connectorCredentials.get('FEDNOW_PARTICIPANT_ID');
    this.certificate = config.certificate || connectorCredentials.get('FEDNOW_CERTIFICATE');
    this.privateKey = config.privateKey || connectorCredentials.get('FEDNOW_PRIVATE_KEY');
    this.routingNumber = config.routingNumber || connectorCredentials.get('FEDNOW_ROUTING_NUMBER');
    this.baseUrl = config.baseUrl ?? 'https://fednow.frbservices.org';
    this.mode = config.mode || (this.participantId && this.certificate && this.privateKey && this.routingNumber ? 'live' : 'paper');
    this.ledgerService = config.ledgerService || new ZavorthTransactionApprovalLedgerService();
    this.now = config.now || (() => new Date());
  }

  private ecosystemClient(): FedNowPaymentClient {
    return new FedNowPaymentClient({
      participantId: this.participantId,
      certificate: this.certificate,
      privateKey: this.privateKey,
      routingNumber: this.routingNumber,
      baseUrl: this.baseUrl,
    });
  }

  public async initIntent(input: PaymentIntentInput): Promise<PaymentIntentResult> {
    if (this.mode === 'live') {
      try {
        const rail = await this.ecosystemClient().initPayment({
          amount: input.amount,
          currency: input.currency,
          senderAccountNumber: (input.metadata?.senderAccountNumber as string | undefined) || '',
          receiverRoutingNumber: (input.metadata?.receiverRoutingNumber as string | undefined) || '',
          receiverAccountNumber: (input.metadata?.receiverAccountNumber as string | undefined) || '',
          description: input.description,
        });
        const liveNow = this.now();
        const liveExpiresAt = new Date(liveNow.getTime() + 15 * 60 * 1000).toISOString();
        const liveReceiptId = `rcpt-fdn-${createHash('sha256').update(`${input.intentId}:${rail.transactionId}:${liveNow.toISOString()}`).digest('hex').slice(0, 16)}`;
        const storedLive: StoredFedNowIntent = {
          intentId: input.intentId,
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          merchant: input.merchant,
          senderRoutingNumber: this.routingNumber || 'DEFAULT',
          senderAccountNumber: (input.metadata?.senderAccountNumber as string) || 'DEFAULT',
          receiverRoutingNumber: (input.metadata?.receiverRoutingNumber as string) || 'DEFAULT',
          receiverAccountNumber: (input.metadata?.receiverAccountNumber as string) || 'DEFAULT',
          transactionId: rail.transactionId,
          messageId: rail.iso20022MessageId,
          status: 'initiated',
          createdAt: liveNow.toISOString(),
          expiresAt: liveExpiresAt,
          receiptId: liveReceiptId,
        };
        this.intents.set(input.intentId, storedLive);
        logger.info(`[FedNowConnector] Rail pacs.008 ${rail.transactionId} submitted for intent ${input.intentId}`);
        return {
          intentId: input.intentId,
          status: 'initiated',
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          merchant: input.merchant,
          connectorId: this.id,
          mode: this.mode,
          createdAt: storedLive.createdAt,
          expiresAt: liveExpiresAt,
          receiptId: liveReceiptId,
        };
      } catch (error) {
        const failedNow = this.now();
        return {
          intentId: input.intentId,
          status: 'failed',
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          merchant: input.merchant,
          connectorId: this.id,
          mode: this.mode,
          createdAt: failedNow.toISOString(),
          expiresAt: new Date(failedNow.getTime() + 15 * 60 * 1000).toISOString(),
          receiptId: `rcpt-fdn-failed-${createHash('sha256').update(`${input.intentId}:${failedNow.toISOString()}`).digest('hex').slice(0, 16)}`,
        };
      }
    }

    const now = this.now();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const transactionId = `FDN${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const receiptId = `rcpt-fdn-${createHash('sha256').update(`${input.intentId}:${transactionId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    // Create ISO 20022 pacs.008 message (simplified)
    const messageId = `MSG${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;

    const stored: StoredFedNowIntent = {
      intentId: input.intentId,
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      merchant: input.merchant,
      senderRoutingNumber: this.routingNumber || 'DEFAULT',
      senderAccountNumber: (input.metadata?.senderAccountNumber as string) || 'DEFAULT',
      receiverRoutingNumber: (input.metadata?.receiverRoutingNumber as string) || 'DEFAULT',
      receiverAccountNumber: (input.metadata?.receiverAccountNumber as string) || 'DEFAULT',
      transactionId,
      messageId,
      status: 'initiated',
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
    this.intents.set(input.intentId, stored);

    logger.info(`[FedNowConnector] Generated FedNow intent ${input.intentId} txid=${transactionId} amount=${input.amount} ${input.currency}`);

    return {
      intentId: input.intentId,
      status: 'initiated',
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      merchant: input.merchant,
      connectorId: this.id,
      mode: this.mode,
      createdAt: stored.createdAt,
      expiresAt,
      receiptId,
    };
  }

  public getStoredIntent(intentId: string): StoredFedNowIntent | undefined {
    return this.intents.get(intentId);
  }

  public async preview(intentId: string): Promise<PaymentPreviewResult> {
    const intent = this.intents.get(intentId);
    if (!intent) {
      return {
        intentId,
        amount: 0,
        currency: 'USD',
        merchant: 'unknown',
        fees: 0,
        totalAmount: 0,
        mode: this.mode,
        approvalRequired: true,
        allowed: false,
        status: 'blocked',
        reason: `FedNow intent ${intentId} was not found`,
      };
    }

    // FedNow has no fees for instant payments
    return {
      intentId,
      amount: intent.amount,
      currency: intent.currency,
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
        executionId: `exec-fdn-failed-${randomUUID().slice(0, 8)}`,
        intentId: input.intentId,
        status: 'failed',
        mode: this.mode,
        amount: 0,
        currency: 'USD',
        merchant: 'unknown',
        ledgerEntryId: 'none',
        executedAt: this.now().toISOString(),
        receipt: '',
        error: `FedNow intent ${input.intentId} not found`,
      };
    }

    if (this.mode === 'live' && input.allowLive) {
      if (!input.approvalToken || input.confirmedByOwner !== true) {
        return {
          executionId: `exec-fdn-rejected-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'rejected',
          mode: this.mode,
          amount: intent.amount,
          currency: intent.currency,
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: 'Missing signed consent artifact (approvalToken) from the unified decision card for live FedNow transaction',
        };
      }
    }

    let railReceipt: string | undefined;
    if (this.mode === 'live') {
      try {
        const railStatus = await this.ecosystemClient().queryTransaction({ transactionId: intent.transactionId });
        if (railStatus.status !== 'ACSP' && railStatus.status !== 'ACCC') {
          return {
            executionId: `exec-fdn-failed-${randomUUID().slice(0, 8)}`,
            intentId: input.intentId,
            status: 'failed',
            mode: this.mode,
            amount: intent.amount,
            currency: intent.currency,
            merchant: intent.merchant,
            ledgerEntryId: 'none',
            executedAt: this.now().toISOString(),
            receipt: '',
            error: `FedNow payment ${intent.transactionId} not settled (rail status ${railStatus.status})`,
          };
        }
        railReceipt = intent.transactionId;
      } catch (error) {
        return {
          executionId: `exec-fdn-failed-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'failed',
          mode: this.mode,
          amount: intent.amount,
          currency: intent.currency,
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    const executionId = `exec-fdn-${randomUUID()}`;
    const executedAt = this.now().toISOString();
    const receipt = railReceipt ?? `rcpt-fdn-exec-${createHash('sha256').update(`${executionId}:${intent.transactionId}:${executedAt}`).digest('hex')}`;

    const preview = this.ledgerService.buildPreviewFromText({
      text: `FedNow instant payment of ${intent.amount} ${intent.currency} to ${intent.merchant}`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    const ledgerEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: `FedNow ${this.mode} execution authorized`,
    });

    const storedExecution = {
      executionId,
      intentId: intent.intentId,
      amount: intent.amount,
      currency: intent.currency,
      senderRoutingNumber: intent.senderRoutingNumber,
      senderAccountNumber: intent.senderAccountNumber,
      receiverRoutingNumber: intent.receiverRoutingNumber,
      receiverAccountNumber: intent.receiverAccountNumber,
      transactionId: intent.transactionId,
      status: this.mode === 'live' ? 'executed' : 'paper_simulated',
      executedAt,
      ledgerEntryId: ledgerEntry.id,
      receipt,
      refunded: false,
    };
    this.executions.set(executionId, storedExecution);

    return {
      executionId,
      intentId: intent.intentId,
      status: this.mode === 'live' ? 'executed' : 'paper_simulated',
      mode: this.mode,
      amount: intent.amount,
      currency: intent.currency,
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
        reconciliationId: `rec-fdn-missing-${randomUUID().slice(0, 8)}`,
        executionId,
        status: 'discrepancy',
        amount: 0,
        currency: 'USD',
        ledgerConfirmed: false,
        receiptId: '',
      };
    }

    const reconciliationId = `rec-fdn-${randomUUID()}`;

    if (this.mode === 'live') {
      try {
        if (refundAuditTest) {
          const refund = await this.ecosystemClient().processRefund({
            originalTransactionId: execution.transactionId,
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

        const railStatus = await this.ecosystemClient().queryTransaction({ transactionId: execution.transactionId });
        if (railStatus.status === 'ACSP' || railStatus.status === 'ACCC') {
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
      const refundReceiptId = `rcpt-fdn-refund-${createHash('sha256').update(`${executionId}:refund:${this.now().toISOString()}`).digest('hex').slice(0, 16)}`;
      return {
        reconciliationId,
        executionId,
        status: 'refunded',
        amount: execution.amount,
        currency: execution.currency,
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
      currency: execution.currency,
      ledgerConfirmed: true,
      receiptId: execution.receipt,
      refunded: false,
    };
  }

  public handleWebhook(payload: { eventType?: string }): { reconciled: boolean; eventType: string } {
    logger.info(`[FedNowConnector] Received webhook: ${payload.eventType || 'unknown'}`);
    return { reconciled: true, eventType: payload.eventType || 'unknown' };
  }
}
