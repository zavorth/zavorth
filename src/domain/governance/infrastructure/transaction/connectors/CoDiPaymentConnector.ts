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
import { RailRequestError, emvField, railGetJson, railPostJson, withEmvCrc, type RailTransportOptions } from '../../../../ecosystem/infrastructure/connectors/shared/rail-transport.js';

export interface CoDiConnectorConfig {
  institutionId?: string;
  certificate?: string;
  privateKey?: string;
  clabe?: string;
  baseUrl?: string;
  chargePath?: string;
  refundPath?: string;
  statusPath?: string;
  mode?: PaymentConnectorMode;
  ledgerService?: ZavorthTransactionApprovalLedgerService;
  now?: () => Date;
}

interface StoredCoDiIntent {
  intentId: string;
  amount: number;
  currency: string;
  clabe: string;
  merchantName: string;
  reference: string;
  transactionId: string;
  status: string;
  qrCode: string;
  railFolio?: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
}

interface StoredCoDiExecution {
  executionId: string;
  intentId: string;
  amount: number;
  currency: string;
  clabe: string;
  transactionId: string;
  status: string;
  executedAt: string;
  ledgerEntryId: string;
  receipt: string;
  refunded: boolean;
  railFolio?: string;
}

/**
 * Agnostic CoDi Digital Collection Connector (Banxico).
 * Implements Mexican CoDi (Cobro Digital) via Banxico with QR codes, instant settlement, and SPEI interoperability.
 */
export class CoDiPaymentConnector {
  public readonly id = 'codi-payment';
  public readonly name = 'CoDi Digital Collection (Banxico)';
  public readonly mode: PaymentConnectorMode;
  public readonly supportsLive = true;

  private readonly institutionId?: string;
  private readonly certificate?: string;
  private readonly privateKey?: string;
  private readonly clabe?: string;
  private readonly baseUrl: string;
  private readonly chargePath: string;
  private readonly refundPath: string;
  private readonly statusPath: string;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly now: () => Date;
  private readonly intents = new Map<string, StoredCoDiIntent>();
  private readonly executions = new Map<string, StoredCoDiExecution>();

  constructor(config: CoDiConnectorConfig = {}) {
    this.institutionId = config.institutionId || connectorCredentials.get('CODI_INSTITUTION_ID');
    this.certificate = config.certificate || connectorCredentials.get('CODI_CERTIFICATE');
    this.privateKey = config.privateKey || connectorCredentials.get('CODI_PRIVATE_KEY');
    this.clabe = config.clabe || connectorCredentials.get('CODI_CLABE');
    this.baseUrl = (config.baseUrl ?? '').replace(/\/+$/, '');
    this.chargePath = config.chargePath ?? '/codi/charge';
    this.refundPath = config.refundPath ?? '/codi/refund';
    this.statusPath = config.statusPath ?? '/codi/charge';
    this.mode = config.mode || (this.institutionId && this.certificate && this.privateKey && this.clabe ? 'live' : 'paper');
    this.ledgerService = config.ledgerService || new ZavorthTransactionApprovalLedgerService();
    this.now = config.now || (() => new Date());
  }

  private isValidCLABE(clabe: string): boolean {
    const clabeRegex = /^\d{18}$/;
    if (!clabeRegex.test(clabe)) return false;

    const weights = [3, 7, 1, 3, 7, 1, 3, 7, 1, 3, 7, 1, 3, 7, 1, 3, 7];
    let sum = 0;
    for (let i = 0; i < 17; i++) {
      sum += parseInt(clabe[i], 10) * weights[i];
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    return checkDigit === parseInt(clabe[17], 10);
  }

  private transport(): RailTransportOptions {
    return { certificate: this.certificate, privateKey: this.privateKey };
  }

  private requireBaseUrl(): string {
    if (!this.baseUrl) {
      throw new RailRequestError('NOT_CONFIGURED: codi-payment endpoint (baseUrl) is not configured');
    }
    return this.baseUrl;
  }

  private buildCodiQr(transactionId: string, amount: number, merchant: string): string {
    const merchantAccount = `${emvField('00', 'co.codi.banxico')}${emvField('01', this.clabe || '000000000000000000')}`;
    const payload =
      emvField('00', '01') +
      emvField('26', merchantAccount) +
      emvField('52', '5411') +
      emvField('53', '484') +
      emvField('54', amount.toFixed(2)) +
      emvField('58', 'MX') +
      emvField('59', (merchant || 'Zavorth').slice(0, 25)) +
      emvField('60', 'MEXICO') +
      emvField('62', emvField('05', transactionId));
    return withEmvCrc(payload);
  }

  private async submitCharge(intent: { transactionId: string; reference: string; amount: number; clabe: string }): Promise<{ folio: string; status: string }> {
    const response = await railPostJson(
      `${this.requireBaseUrl()}${this.chargePath}`,
      {
        transactionId: intent.transactionId,
        reference: intent.reference,
        institutionId: this.institutionId,
        clabe: intent.clabe,
        amount: intent.amount.toFixed(2),
        currency: 'MXN',
      },
      {},
      this.transport(),
    );
    const folio =
      (typeof response.folio === 'string' && response.folio) ||
      (typeof response.id === 'string' && response.id) ||
      '';
    if (!folio) {
      throw new RailRequestError('CoDi charge response missing folio');
    }
    return { folio, status: typeof response.status === 'string' ? response.status : 'PENDING' };
  }

  private async fetchChargeStatus(transactionId: string): Promise<{ folio: string; status: string }> {
    const response = await railGetJson(
      `${this.requireBaseUrl()}${this.statusPath}/${encodeURIComponent(transactionId)}`,
      {},
      this.transport(),
    );
    return {
      folio: typeof response.folio === 'string' ? response.folio : '',
      status: typeof response.status === 'string' ? response.status : 'UNKNOWN',
    };
  }

  private isSettledStatus(status: string): boolean {
    return ['SETTLED', 'COMPLETED', 'PAID', 'ACCEPTED', 'SUCCESS'].includes(status.toUpperCase());
  }

  public async initIntent(input: PaymentIntentInput): Promise<any> {
    const now = this.now();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const transactionId = `COD${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const reference = `REF${randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
    const receiptId = `rcpt-codi-${createHash('sha256').update(`${input.intentId}:${transactionId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    const amount = input.amount.toFixed(2);
    const qrCode = this.buildCodiQr(transactionId, input.amount, input.merchant || 'Zavorth');

    if (this.mode === 'live') {
      try {
        const charge = await this.submitCharge({
          transactionId,
          reference,
          amount: input.amount,
          clabe: this.clabe || '',
        });
        const storedLive: StoredCoDiIntent = {
          intentId: input.intentId,
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          clabe: this.clabe || '',
          merchantName: input.merchant,
          reference,
          transactionId,
          status: 'initiated',
          qrCode,
          railFolio: charge.folio,
          createdAt: now.toISOString(),
          expiresAt,
          receiptId,
        };
        this.intents.set(input.intentId, storedLive);
        logger.info(`[CoDiConnector] Rail charge ${charge.folio} created for intent ${input.intentId}`);
        return {
          intentId: input.intentId,
          status: 'initiated',
          amount: input.amount,
          currency: input.currency.toUpperCase(),
          merchant: input.merchant,
          connectorId: this.id,
          mode: this.mode,
          createdAt: storedLive.createdAt,
          expiresAt,
          receiptId: storedLive.receiptId,
        };
      } catch {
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

    const stored: StoredCoDiIntent = {
      intentId: input.intentId,
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      clabe: this.clabe || '',
      merchantName: input.merchant,
      reference,
      transactionId,
      status: 'initiated',
      qrCode,
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
    this.intents.set(input.intentId, stored);

    logger.info(`[CoDiConnector] Generated CoDi intent ${input.intentId} txid=${transactionId} amount=${input.amount} ${input.currency}`);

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
      receiptId: stored.receiptId,
    };
  }

  public getStoredIntent(intentId: string): StoredCoDiIntent | undefined {
    return this.intents.get(intentId);
  }

  public async preview(intentId: string): Promise<PaymentPreviewResult> {
    const intent = this.intents.get(intentId);
    if (!intent) {
      return {
        intentId,
        amount: 0,
        currency: 'MXN',
        merchant: 'unknown',
        fees: 0,
        totalAmount: 0,
        mode: this.mode,
        approvalRequired: true,
        allowed: false,
        status: 'blocked',
        reason: `CoDi intent ${intentId} was not found`,
      };
    }

    // CoDi payments have 0 transaction fee for individuals
    return {
      intentId,
      amount: intent.amount,
      currency: 'MXN',
      merchant: intent.merchantName,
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
        executionId: `exec-codi-failed-${randomUUID().slice(0, 8)}`,
        intentId: input.intentId,
        status: 'failed',
        mode: this.mode,
        amount: 0,
        currency: 'MXN',
        merchant: 'unknown',
        ledgerEntryId: 'none',
        executedAt: this.now().toISOString(),
        receipt: '',
        error: `CoDi intent ${input.intentId} not found`,
      };
    }

    if (this.mode === 'live' && input.allowLive) {
      if (!input.approvalToken || input.confirmedByOwner !== true) {
        return {
          executionId: `exec-codi-rejected-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'rejected',
          mode: this.mode,
          amount: intent.amount,
          currency: 'MXN',
          merchant: intent.merchantName,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: 'Missing signed consent artifact (approvalToken) from the unified decision card for live CoDi execution',
        };
      }
    }

    let railReceipt: string | undefined;
    if (this.mode === 'live') {
      try {
        const charge = await this.fetchChargeStatus(intent.transactionId);
        if (!this.isSettledStatus(charge.status)) {
          return {
            executionId: `exec-codi-failed-${randomUUID().slice(0, 8)}`,
            intentId: input.intentId,
            status: 'failed',
            mode: this.mode,
            amount: intent.amount,
            currency: 'MXN',
            merchant: intent.merchantName,
            ledgerEntryId: 'none',
            executedAt: this.now().toISOString(),
            receipt: '',
            error: `CoDi charge ${intent.transactionId} not settled (rail status ${charge.status})`,
          };
        }
        railReceipt = charge.folio || intent.railFolio || intent.transactionId;
      } catch (error) {
        return {
          executionId: `exec-codi-failed-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'failed',
          mode: this.mode,
          amount: intent.amount,
          currency: 'MXN',
          merchant: intent.merchantName,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    const executionId = `exec-codi-${randomUUID()}`;
    const executedAt = this.now().toISOString();
    const receipt = railReceipt ?? `rcpt-codi-exec-${createHash('sha256').update(`${executionId}:${intent.transactionId}:${executedAt}`).digest('hex')}`;

    const preview = this.ledgerService.buildPreviewFromText({
      text: `CoDi instant payment of MXN ${intent.amount.toFixed(2)} to ${intent.merchantName} (ref: ${intent.reference})`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    const ledgerEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: `CoDi ${this.mode} transfer cleared`,
    });

    const storedExecution = {
      executionId,
      intentId: intent.intentId,
      amount: intent.amount,
      currency: 'MXN',
      clabe: this.clabe || '',
      transactionId: intent.transactionId || `COD${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`,
      status: this.mode === 'live' ? 'executed' : 'paper_simulated',
      executedAt: this.now().toISOString(),
      ledgerEntryId: ledgerEntry.id,
      receipt,
      refunded: false,
      railFolio: intent.railFolio,
    };
    this.executions.set(executionId, storedExecution);

    return {
      executionId,
      intentId: intent.intentId,
      status: this.mode === 'live' ? 'executed' : 'paper_simulated',
      mode: this.mode,
      amount: intent.amount,
      currency: 'MXN',
      merchant: intent.merchantName,
      ledgerEntryId: ledgerEntry.id,
      executedAt: this.now().toISOString(),
      receipt,
    };
  }

  public async reconcile(executionId: string, refundAuditTest = false): Promise<PaymentReconciliationResult> {
    const execution = this.executions.get(executionId);
    if (!execution) {
      return {
        reconciliationId: `rec-codi-missing-${randomUUID().slice(0, 8)}`,
        executionId,
        status: 'discrepancy',
        amount: 0,
        currency: 'MXN',
        ledgerConfirmed: false,
        receiptId: '',
      };
    }

    const reconciliationId = `rec-codi-${randomUUID()}`;

    if (this.mode === 'live') {
      try {
        if (refundAuditTest) {
          const refund = await railPostJson(
            `${this.requireBaseUrl()}${this.refundPath}`,
            {
              transactionId: execution.transactionId,
              folio: execution.railFolio,
              amount: execution.amount.toFixed(2),
              currency: 'MXN',
            },
            {},
            this.transport(),
          );
          const refundId =
            (typeof refund.refundId === 'string' && refund.refundId) ||
            (typeof refund.folio === 'string' && refund.folio) ||
            (typeof refund.id === 'string' && refund.id) ||
            '';
          if (!refundId) {
            throw new RailRequestError('CoDi refund response missing refund identifier');
          }
          execution.refunded = true;
          return {
            reconciliationId,
            executionId,
            status: 'refunded',
            amount: execution.amount,
            currency: 'MXN',
            ledgerConfirmed: true,
            receiptId: execution.receipt,
            refunded: true,
            refundReceiptId: refundId,
          };
        }

        const charge = await this.fetchChargeStatus(execution.transactionId);
        if (this.isSettledStatus(charge.status)) {
          return {
            reconciliationId,
            executionId,
            status: 'reconciled',
            amount: execution.amount,
            currency: 'MXN',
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
          currency: 'MXN',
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
          currency: 'MXN',
          ledgerConfirmed: false,
          receiptId: execution.receipt,
          refunded: false,
        };
      }
    }

    if (refundAuditTest) {
      execution.refunded = true;
      const refundReceiptId = `rcpt-codi-med-${createHash('sha256').update(`${executionId}:med:${this.now().toISOString()}`).digest('hex').slice(0, 16)}`;
      return {
        reconciliationId,
        executionId,
        status: 'refunded',
        amount: execution.amount,
        currency: 'MXN',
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
      currency: 'MXN',
      ledgerConfirmed: true,
      receiptId: execution.receipt,
      refunded: false,
    };
  }

  public handleWebhook(payload: { codi?: unknown[] }): { reconciled: boolean; count: number } {
    const count = payload.codi?.length || 0;
    logger.info(`[CoDiConnector] Received Banxico webhook notification for ${count} transaction(s)`);
    return { reconciled: true, count };
  }

  private validateRequiredFields(payload: Record<string, unknown>, requiredFields: string[]): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    for (const field of requiredFields) {
      if (payload[field] === undefined || payload[field] === null || payload[field] === '') {
        errors.push(`Required field '${field}' is missing`);
      }
    }
    return { valid: errors.length === 0, errors };
  }
}
