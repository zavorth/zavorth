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
import { OpenBankingPaymentClient } from '../../../../ecosystem/infrastructure/connectors/openbanking-payment/openbanking-client.js';

export interface OpenBankingConnectorConfig {
  clientId?: string;
  clientSecret?: string;
  certificate?: string;
  privateKey?: string;
  baseUrl?: string;
  mode?: PaymentConnectorMode;
  ledgerService?: ZavorthTransactionApprovalLedgerService;
  now?: () => Date;
}

interface StoredOpenBankingIntent {
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  consentId: string;
  authorizationUrl: string;
  paymentId?: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
}

interface StoredOpenBankingExecution {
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
  paymentId?: string;
}

/**
 * Agnostic Open Banking / Open Finance Payment Connector.
 * Supports Payment Initiation Services (PISP), consent authorization tokens,
 * cryptographic signing, and bank-direct settlement.
 */
export class OpenBankingPaymentConnector implements ZavorthPaymentConnector {
  public readonly id = 'openbanking';
  public readonly name = 'Open Banking / Open Finance Connector';
  public readonly mode: PaymentConnectorMode;
  public readonly supportsLive = true;

  private readonly clientId?: string;
  private readonly clientSecret?: string;
  private readonly certificate?: string;
  private readonly privateKey?: string;
  private readonly baseUrl: string;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly now: () => Date;
  private readonly intents = new Map<string, StoredOpenBankingIntent>();
  private readonly executions = new Map<string, StoredOpenBankingExecution>();

  constructor(config: OpenBankingConnectorConfig = {}) {
    this.clientId = config.clientId || connectorCredentials.get('OPEN_BANKING_CLIENT_ID') || connectorCredentials.get('OPEN_BANKING_KEY');
    this.clientSecret = config.clientSecret || connectorCredentials.get('OPEN_BANKING_CLIENT_SECRET');
    this.certificate = config.certificate || connectorCredentials.get('OPEN_BANKING_CERTIFICATE');
    this.privateKey = config.privateKey || connectorCredentials.get('OPEN_BANKING_PRIVATE_KEY');
    this.baseUrl = config.baseUrl ?? 'https://api.openbankingbrasil.org.br';
    this.mode = config.mode || (this.clientId ? 'live' : 'paper');
    this.ledgerService = config.ledgerService || new ZavorthTransactionApprovalLedgerService();
    this.now = config.now || (() => new Date());
  }

  private ecosystemClient(): OpenBankingPaymentClient {
    return new OpenBankingPaymentClient({
      clientId: this.clientId,
      clientSecret: this.clientSecret,
      certificate: this.certificate,
      privateKey: this.privateKey,
      baseUrl: this.baseUrl,
    });
  }

  public async initIntent(input: PaymentIntentInput): Promise<PaymentIntentResult> {
    if (this.mode === 'live') {
      try {
        const rail = await this.ecosystemClient().initIntent({
          intentId: input.intentId,
          amount: input.amount,
          currency: input.currency,
          merchant: input.merchant,
          description: input.description,
          merchantPixKey: (input.metadata?.merchantPixKey as string | undefined) ?? input.merchant,
          consentId: input.metadata?.consentId as string | undefined,
        });
        const liveNow = this.now();
        const liveExpiresAt = new Date(liveNow.getTime() + 60 * 60 * 1000).toISOString();
        const liveReceiptId = `rcpt-ob-intent-${createHash('sha256').update(`${input.intentId}:${rail.paymentId}:${liveNow.toISOString()}`).digest('hex').slice(0, 16)}`;
        const storedLive: StoredOpenBankingIntent = {
          intentId: input.intentId,
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          merchant: input.merchant,
          consentId: rail.consentId,
          authorizationUrl: rail.authorizationUrl,
          paymentId: rail.paymentId,
          createdAt: liveNow.toISOString(),
          expiresAt: liveExpiresAt,
          receiptId: liveReceiptId,
        };
        this.intents.set(input.intentId, storedLive);
        logger.info(`[OpenBankingConnector] Rail payment ${rail.paymentId} initiated for intent ${input.intentId}`);
        return {
          intentId: input.intentId,
          status: 'initiated',
          amount: input.amount,
          currency: storedLive.currency,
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
          expiresAt: new Date(failedNow.getTime() + 60 * 60 * 1000).toISOString(),
          receiptId: `rcpt-ob-intent-failed-${createHash('sha256').update(`${input.intentId}:${failedNow.toISOString()}`).digest('hex').slice(0, 16)}`,
        };
      }
    }

    const now = this.now();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
    const consentId = `urn:zavorth:consent:${randomUUID()}`;
    const authorizationUrl = `https://auth.openbanking.zavorth.local/consent/${encodeURIComponent(consentId)}`;
    const receiptId = `rcpt-ob-intent-${createHash('sha256').update(`${input.intentId}:${consentId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    const stored: StoredOpenBankingIntent = {
      intentId: input.intentId,
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      merchant: input.merchant,
      consentId,
      authorizationUrl,
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
    this.intents.set(input.intentId, stored);

    logger.info(`[OpenBankingConnector] Created payment initiation consent ${consentId} for intent ${input.intentId}`);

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

  public getStoredIntent(intentId: string): StoredOpenBankingIntent | undefined {
    return this.intents.get(intentId);
  }

  public async preview(intentId: string): Promise<PaymentPreviewResult> {
    const intent = this.intents.get(intentId);
    if (!intent) {
      return {
        intentId,
        amount: 0,
        currency: 'EUR',
        merchant: 'unknown',
        fees: 0,
        totalAmount: 0,
        mode: this.mode,
        approvalRequired: true,
        allowed: false,
        status: 'blocked',
        reason: `Open Banking intent ${intentId} was not found`,
      };
    }

    return {
      intentId,
      amount: intent.amount,
      currency: intent.currency,
      merchant: intent.merchant,
      fees: 0.05,
      totalAmount: Math.round((intent.amount + 0.05) * 100) / 100,
      mode: this.mode,
      approvalRequired: true,
      allowed: true,
      status: 'ready',
    };
  }

  public async execute(input: PaymentExecutionInput): Promise<PaymentExecutionResult> {
    const intent = this.intents.get(input.intentId);
    if (!intent) {
      return {
        executionId: `exec-ob-failed-${randomUUID().slice(0, 8)}`,
        intentId: input.intentId,
        status: 'failed',
        mode: this.mode,
        amount: 0,
        currency: 'EUR',
        merchant: 'unknown',
        ledgerEntryId: 'none',
        executedAt: this.now().toISOString(),
        receipt: '',
        error: `Open Banking intent ${input.intentId} not found`,
      };
    }

    if (this.mode === 'live' && input.allowLive) {
      if (!input.approvalToken || input.confirmedByOwner !== true) {
        return {
          executionId: `exec-ob-rejected-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'rejected',
          mode: this.mode,
          amount: intent.amount,
          currency: intent.currency,
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: 'Missing signed consent artifact (approvalToken) from the unified decision card for live Open Banking settlement',
        };
      }
    }

    let railReceipt: string | undefined;
    if (this.mode === 'live') {
      try {
        const paymentId = intent.paymentId;
        if (!paymentId) {
          throw new Error('Open Banking intent has no rail paymentId (initIntent did not reach the bank)');
        }
        const railStatus = await this.ecosystemClient().getPaymentStatus(paymentId);
        if (!['ACSP', 'ACCC', 'ACPT'].includes(railStatus.status)) {
          return {
            executionId: `exec-ob-failed-${randomUUID().slice(0, 8)}`,
            intentId: input.intentId,
            status: 'failed',
            mode: this.mode,
            amount: intent.amount,
            currency: intent.currency,
            merchant: intent.merchant,
            ledgerEntryId: 'none',
            executedAt: this.now().toISOString(),
            receipt: '',
            error: `Open Banking payment ${paymentId} not settled (rail status ${railStatus.status})`,
          };
        }
        railReceipt = paymentId;
      } catch (error) {
        return {
          executionId: `exec-ob-failed-${randomUUID().slice(0, 8)}`,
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

    const executionId = `exec-ob-${randomUUID()}`;
    const executedAt = this.now().toISOString();
    const receipt = railReceipt ?? `rcpt-ob-exec-${createHash('sha256').update(`${executionId}:${intent.consentId}:${executedAt}`).digest('hex')}`;

    const preview = this.ledgerService.buildPreviewFromText({
      text: `Open Banking PISP initiation of ${intent.amount} ${intent.currency} to ${intent.merchant}`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    const ledgerEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: `Open Banking payment consent ${intent.consentId} settled`,
    });

    const storedExecution: StoredOpenBankingExecution = {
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
      paymentId: intent.paymentId,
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
        reconciliationId: `rec-ob-missing-${randomUUID().slice(0, 8)}`,
        executionId,
        status: 'discrepancy',
        amount: 0,
        currency: 'EUR',
        ledgerConfirmed: false,
        receiptId: '',
      };
    }

    const reconciliationId = `rec-ob-${randomUUID()}`;

    if (this.mode === 'live' && execution.paymentId) {
      try {
        if (refundAuditTest) {
          const compensation = await this.ecosystemClient().compensate(
            { actionKind: 'pay', payload: { paymentId: execution.paymentId, amount: execution.amount }, metadata: {} },
            {
              success: true,
              actionId: 'audit-compensation',
              executionId: `exec_compensate_${Date.now()}`,
              startedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
              durationMs: 0,
              data: { paymentId: execution.paymentId },
            },
          );
          if (!compensation.success) {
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
            refundReceiptId: execution.paymentId,
          };
        }

        const railStatus = await this.ecosystemClient().getPaymentStatus(execution.paymentId);
        if (['ACSP', 'ACCC', 'ACPT'].includes(railStatus.status)) {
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
      const refundReceiptId = `rcpt-ob-reversal-${createHash('sha256').update(`${executionId}:reversal:${this.now().toISOString()}`).digest('hex').slice(0, 16)}`;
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

  public handleWebhook(payload: { consentId?: string; status?: string }): { reconciled: boolean; consentId?: string; status?: string } {
    logger.info(`[OpenBankingConnector] Received webhook update for consent ${payload.consentId}: ${payload.status}`);
    return {
      reconciled: true,
      consentId: payload.consentId,
      status: payload.status,
    };
  }
}
