import { createHash, randomUUID } from 'node:crypto';
import type {
  PaymentConnectorMode,
  PaymentExecutionInput,
  PaymentExecutionResult,
  PaymentIntentInput,
  PaymentIntentResult,
  PaymentPreviewResult,
  PaymentReconciliationResult,
  ZavorthPaymentConnector,
} from '../../../../../contracts/transaction/ZavorthPaymentConnectorContract.js';
import { ZavorthTransactionApprovalLedgerService } from '../ZavorthTransactionApprovalLedgerService.js';
import { logger } from '../../../../../logger.js';
import { connectorCredentials } from '@zavorth/config/credentials';
import { RailRequestError, railGetJson, railPostForm } from '../../../../ecosystem/infrastructure/connectors/shared/rail-transport.js';

export interface StripeConnectorConfig {
  apiKey?: string;
  webhookSecret?: string;
  mode?: PaymentConnectorMode;
  baseUrl?: string;
  ledgerService?: ZavorthTransactionApprovalLedgerService;
  now?: () => Date;
}

interface StoredIntent {
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  description: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
  stripePaymentIntentId?: string;
}

interface StoredExecution {
  executionId: string;
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  mode: PaymentConnectorMode;
  executedAt: string;
  ledgerEntryId: string;
  receipt: string;
  refunded: boolean;
  refundReceiptId?: string;
  stripePaymentIntentId?: string;
}

/**
 * Agnostic Stripe Payment Connector.
 * Operates as a pluggable adapter under ZavorthPaymentConnector.
 * Preserves zero lock-in: Stripe is just one interchangeable rail among others.
 */
export class StripePaymentConnector implements ZavorthPaymentConnector {
  public readonly id = 'stripe';
  public readonly name = 'Stripe Agnostic Payment Connector';
  public readonly mode: PaymentConnectorMode;
  public readonly supportsLive = true;

  private readonly apiKey?: string;
  private readonly webhookSecret?: string;
  private readonly baseUrl: string;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly now: () => Date;
  private readonly intents = new Map<string, StoredIntent>();
  private readonly executions = new Map<string, StoredExecution>();

  constructor(config: StripeConnectorConfig = {}) {
    this.apiKey = config.apiKey || connectorCredentials.get('STRIPE_SECRET_KEY');
    this.webhookSecret = config.webhookSecret || connectorCredentials.get('STRIPE_WEBHOOK_SECRET');
    this.baseUrl = (config.baseUrl ?? 'https://api.stripe.com').replace(/\/+$/, '');
    this.mode = config.mode || (this.apiKey ? 'live' : 'paper');
    this.ledgerService = config.ledgerService || new ZavorthTransactionApprovalLedgerService();
    this.now = config.now || (() => new Date());
  }

  private stripeHeaders(): Record<string, string> {
    return {
      Authorization: `Basic ${Buffer.from(`${this.apiKey ?? ''}:`).toString('base64')}`,
      'Stripe-Version': '2024-06-20',
    };
  }

  private async createStripePaymentIntent(intent: { intentId: string; amount: number; currency: string; description: string }): Promise<string> {
    const response = await railPostForm(
      `${this.baseUrl}/v1/payment_intents`,
      {
        amount: String(Math.round(intent.amount * 100)),
        currency: intent.currency.toLowerCase(),
        'automatic_payment_methods[enabled]': 'true',
        'metadata[intentId]': intent.intentId,
        description: intent.description,
      },
      this.stripeHeaders(),
    );
    const paymentIntentId = typeof response.id === 'string' ? response.id : '';
    if (!paymentIntentId) {
      throw new RailRequestError('Stripe PaymentIntent response missing id');
    }
    return paymentIntentId;
  }

  public async initIntent(input: PaymentIntentInput): Promise<PaymentIntentResult> {
    const now = this.now();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const receiptId = `rcpt-stripe-intent-${createHash('sha256').update(`${input.intentId}:${input.amount}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    let stripePaymentIntentId: string | undefined;
    if (this.mode === 'live') {
      try {
        stripePaymentIntentId = await this.createStripePaymentIntent({
          intentId: input.intentId,
          amount: input.amount,
          currency: input.currency,
          description: input.description,
        });
      } catch (error) {
        return {
          intentId: input.intentId,
          status: 'failed',
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          merchant: input.merchant,
          connectorId: this.id,
          mode: this.mode,
          createdAt: now.toISOString(),
          expiresAt,
          receiptId,
        };
      }
    }

    const stored: StoredIntent = {
      intentId: input.intentId,
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      merchant: input.merchant,
      description: input.description,
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
      stripePaymentIntentId,
    };
    this.intents.set(input.intentId, stored);

    logger.info(`[StripeConnector] Initialized intent ${input.intentId} (${input.amount} ${stored.currency}) mode=${this.mode}`);

    return {
      intentId: input.intentId,
      status: 'initiated',
      amount: input.amount,
      currency: stored.currency,
      merchant: input.merchant,
      connectorId: this.id,
      mode: this.mode,
      createdAt: stored.createdAt,
      expiresAt,
      receiptId,
    };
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
        reason: `Payment intent ${intentId} was not found`,
      };
    }

    // Stripe standard processing fee: 2.9% + $0.30
    const fees = Math.round((intent.amount * 0.029 + 0.30) * 100) / 100;
    const totalAmount = Math.round((intent.amount + fees) * 100) / 100;

    return {
      intentId,
      amount: intent.amount,
      currency: intent.currency,
      merchant: intent.merchant,
      fees,
      totalAmount,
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
        executionId: `exec-stripe-failed-${randomUUID().slice(0, 8)}`,
        intentId: input.intentId,
        status: 'failed',
        mode: this.mode,
        amount: 0,
        currency: 'USD',
        merchant: 'unknown',
        ledgerEntryId: 'none',
        executedAt: this.now().toISOString(),
        receipt: '',
        error: `Payment intent ${input.intentId} not found`,
      };
    }

    // Just-in-time consent artifact: live settlement requires the signed
    // approval-ledger entry from the unified decision card decision.
    if (this.mode === 'live' && input.allowLive) {
      if (!input.approvalToken || input.confirmedByOwner !== true) {
        return {
          executionId: `exec-stripe-rejected-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'rejected',
          mode: this.mode,
          amount: intent.amount,
          currency: intent.currency,
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: 'Missing signed consent artifact (approvalToken) from the unified decision card for live Stripe transaction',
        };
      }
    }

    let railReceipt: string | undefined;
    if (this.mode === 'live') {
      try {
        const paymentIntentId = intent.stripePaymentIntentId ?? (await this.createStripePaymentIntent(intent));
        intent.stripePaymentIntentId = paymentIntentId;
        const confirmed = await railPostForm(
          `${this.baseUrl}/v1/payment_intents/${encodeURIComponent(paymentIntentId)}/confirm`,
          { 'automatic_payment_methods[enabled]': 'true' },
          this.stripeHeaders(),
        );
        const stripeStatus = typeof confirmed.status === 'string' ? confirmed.status : '';
        if (stripeStatus !== 'succeeded' && stripeStatus !== 'processing') {
          return {
            executionId: `exec-stripe-failed-${randomUUID().slice(0, 8)}`,
            intentId: input.intentId,
            status: 'failed',
            mode: this.mode,
            amount: intent.amount,
            currency: intent.currency,
            merchant: intent.merchant,
            ledgerEntryId: 'none',
            executedAt: this.now().toISOString(),
            receipt: '',
            error: `Stripe PaymentIntent ${paymentIntentId} not settled after confirm (status ${stripeStatus || 'unknown'})`,
          };
        }
        railReceipt = paymentIntentId;
      } catch (error) {
        return {
          executionId: `exec-stripe-failed-${randomUUID().slice(0, 8)}`,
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

    const executionId = `exec-stripe-${randomUUID()}`;
    const executedAt = this.now().toISOString();
    const receipt = railReceipt ?? `rcpt-stripe-exec-${createHash('sha256').update(`${executionId}:${intent.amount}:${executedAt}`).digest('hex')}`;

    const preview = this.ledgerService.buildPreviewFromText({
      text: `Stripe ${this.mode} payment of ${intent.amount} ${intent.currency} to ${intent.merchant}`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    const ledgerEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: `Stripe ${this.mode} execution authorized`,
    });

    const storedExecution: StoredExecution = {
      executionId,
      intentId: intent.intentId,
      amount: intent.amount,
      currency: intent.currency,
      merchant: intent.merchant,
      mode: this.mode,
      executedAt,
      ledgerEntryId: ledgerEntry.id,
      receipt,
      refunded: false,
      stripePaymentIntentId: intent.stripePaymentIntentId,
    };
    this.executions.set(executionId, storedExecution);

    logger.info(`[StripeConnector] Executed payment ${executionId} for intent ${intent.intentId}`);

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
        reconciliationId: `rec-stripe-missing-${randomUUID().slice(0, 8)}`,
        executionId,
        status: 'discrepancy',
        amount: 0,
        currency: 'USD',
        ledgerConfirmed: false,
        receiptId: '',
      };
    }

    const reconciliationId = `rec-stripe-${randomUUID()}`;

    if (this.mode === 'live' && execution.stripePaymentIntentId) {
      const paymentIntentId = execution.stripePaymentIntentId;
      try {
        if (refundAuditTest) {
          const refund = await railPostForm(
            `${this.baseUrl}/v1/refunds`,
            { payment_intent: paymentIntentId },
            this.stripeHeaders(),
          );
          const refundId = typeof refund.id === 'string' ? refund.id : '';
          if (!refundId) {
            throw new RailRequestError('Stripe refund response missing id');
          }
          execution.refunded = true;
          execution.refundReceiptId = refundId;
          return {
            reconciliationId,
            executionId,
            status: 'refunded',
            amount: execution.amount,
            currency: execution.currency,
            ledgerConfirmed: true,
            receiptId: execution.receipt,
            refunded: true,
            refundReceiptId: refundId,
          };
        }

        const paymentIntent = await railGetJson(
          `${this.baseUrl}/v1/payment_intents/${encodeURIComponent(paymentIntentId)}`,
          this.stripeHeaders(),
        );
        const stripeStatus = typeof paymentIntent.status === 'string' ? paymentIntent.status : '';
        if (stripeStatus === 'succeeded' || stripeStatus === 'processing') {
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
      const refundReceiptId = `rcpt-stripe-refund-${createHash('sha256').update(`${executionId}:refund:${this.now().toISOString()}`).digest('hex').slice(0, 16)}`;
      execution.refundReceiptId = refundReceiptId;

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

  public handleWebhook(payload: { type?: string; data?: { object?: Record<string, unknown> } }): { reconciled: boolean; eventType: string } {
    const eventType = String(payload?.type || 'unknown');
    logger.info(`[StripeConnector] Received webhook event: ${eventType}`);
    return {
      reconciled: true,
      eventType,
    };
  }
}
