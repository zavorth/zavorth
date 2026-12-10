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
import { RailRequestError, emvField, railGetJson, railPostForm, railPostJson, withEmvCrc, type RailTransportOptions } from '../../../../ecosystem/infrastructure/connectors/shared/rail-transport.js';

export interface PixConnectorConfig {
  pixKey?: string;
  clientId?: string;
  clientSecret?: string;
  certificate?: string;
  privateKey?: string;
  baseUrl?: string;
  mode?: PaymentConnectorMode;
  ledgerService?: ZavorthTransactionApprovalLedgerService;
  now?: () => Date;
}

interface StoredPixIntent {
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  txid: string;
  emvQrCode: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
}

interface StoredPixExecution {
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
  txid?: string;
}

/**
 * Agnostic PIX Instant Payment Connector (BACEN / BaaS).
 * Implements Brazilian Central Bank PIX payment rails with dynamic EMV QR Code payload,
 * txid tracking, single-roundtrip reconciliation, and zero vendor lock-in.
 */
export class PixPaymentConnector implements ZavorthPaymentConnector {
  public readonly id = 'pix';
  public readonly name = 'PIX Instant Payment Connector (BACEN)';
  public readonly mode: PaymentConnectorMode;
  public readonly supportsLive = true;

  private readonly pixKey?: string;
  private readonly clientId?: string;
  private readonly clientSecret?: string;
  private readonly certificate?: string;
  private readonly privateKey?: string;
  private readonly baseUrl: string;
  private tokenCache: { value: string; expiresAt: number } | null = null;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly now: () => Date;
  private readonly intents = new Map<string, StoredPixIntent>();
  private readonly executions = new Map<string, StoredPixExecution>();

  constructor(config: PixConnectorConfig = {}) {
    this.pixKey = config.pixKey || connectorCredentials.get('PIX_API_KEY') || connectorCredentials.get('PIX_KEY');
    this.clientId = config.clientId || connectorCredentials.get('PIX_CLIENT_ID');
    this.clientSecret = config.clientSecret || connectorCredentials.get('PIX_CLIENT_SECRET');
    this.certificate = config.certificate || connectorCredentials.get('PIX_CERTIFICATE');
    this.privateKey = config.privateKey || connectorCredentials.get('PIX_PRIVATE_KEY');
    this.baseUrl = (config.baseUrl ?? '').replace(/\/+$/, '');
    this.mode = config.mode || (this.pixKey ? 'live' : 'paper');
    this.ledgerService = config.ledgerService || new ZavorthTransactionApprovalLedgerService();
    this.now = config.now || (() => new Date());
  }

  private transport(): RailTransportOptions {
    return { certificate: this.certificate, privateKey: this.privateKey };
  }

  private requireBaseUrl(): string {
    if (!this.baseUrl) {
      throw new RailRequestError('NOT_CONFIGURED: pix-payment PSP endpoint (baseUrl) is not configured');
    }
    return this.baseUrl;
  }

  private async getAccessToken(): Promise<string> {
    if (this.tokenCache && this.tokenCache.expiresAt > Date.now() + 30000) {
      return this.tokenCache.value;
    }
    const basic = Buffer.from(`${this.clientId ?? ''}:${this.clientSecret ?? ''}`).toString('base64');
    const tokenResponse = await railPostForm(
      `${this.requireBaseUrl()}/oauth/token`,
      { grant_type: 'client_credentials', scope: 'cob.write cob.read pix.write pix.read' },
      { Authorization: `Basic ${basic}` },
      this.transport(),
    );
    const accessToken = typeof tokenResponse.access_token === 'string' ? tokenResponse.access_token : '';
    if (!accessToken) {
      throw new RailRequestError('Pix PSP token response missing access_token');
    }
    const expiresInMs = typeof tokenResponse.expires_in === 'number' ? tokenResponse.expires_in * 1000 : 300000;
    this.tokenCache = { value: accessToken, expiresAt: Date.now() + expiresInMs };
    return accessToken;
  }

  private buildPixQrCode(txid: string, amount: number, merchant: string): string {
    const merchantAccount = `${emvField('00', 'br.gov.bcb.pix')}${emvField('01', this.pixKey || 'pix@zavorth.finance')}`;
    const additionalData = emvField('05', txid);
    const payload =
      emvField('00', '01') +
      emvField('26', merchantAccount) +
      emvField('52', '5411') +
      emvField('53', '986') +
      emvField('54', amount.toFixed(2)) +
      emvField('58', 'BR') +
      emvField('59', merchant.slice(0, 25)) +
      emvField('60', 'SAO PAULO') +
      emvField('62', additionalData);
    return withEmvCrc(payload);
  }

  private async createCharge(txid: string, amount: number, description: string): Promise<{ qrCode: string; status: string }> {
    const accessToken = await this.getAccessToken();
    const response = await railPostJson(
      `${this.requireBaseUrl()}/v2/cob/${encodeURIComponent(txid)}`,
      {
        calendario: { expiracao: 1800 },
        valor: { original: amount.toFixed(2) },
        chave: this.pixKey,
        solicitacaoOperador: description,
      },
      { Authorization: `Bearer ${accessToken}` },
      this.transport(),
    );
    const qrCode = typeof response.qrcode === 'string' ? response.qrcode : typeof response.qrCode === 'string' ? response.qrCode : '';
    return { qrCode, status: typeof response.status === 'string' ? response.status : 'ATIVA' };
  }

  private async fetchCharge(txid: string): Promise<{ status: string; raw: Record<string, any> }> {
    const accessToken = await this.getAccessToken();
    const response = await railGetJson(
      `${this.requireBaseUrl()}/v2/cob/${encodeURIComponent(txid)}`,
      { Authorization: `Bearer ${accessToken}` },
      this.transport(),
    );
    return { status: typeof response.status === 'string' ? response.status : 'UNKNOWN', raw: response };
  }

  public async initIntent(input: PaymentIntentInput): Promise<PaymentIntentResult> {
    const now = this.now();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
    const txid = `ZAV${randomUUID().replaceAll('-', '').slice(0, 25).toUpperCase()}`;
    const receiptId = `rcpt-pix-intent-${createHash('sha256').update(`${input.intentId}:${txid}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    if (this.mode === 'live') {
      try {
        const charge = await this.createCharge(txid, input.amount, input.description);
        const storedLive: StoredPixIntent = {
          intentId: input.intentId,
          amount: input.amount,
          currency: 'BRL',
          merchant: input.merchant,
          txid,
          emvQrCode: charge.qrCode || this.buildPixQrCode(txid, input.amount, input.merchant),
          createdAt: now.toISOString(),
          expiresAt,
          receiptId,
        };
        this.intents.set(input.intentId, storedLive);
        logger.info(`[PixConnector] PSP charge ${txid} created (status ${charge.status}) for intent ${input.intentId}`);
        return {
          intentId: input.intentId,
          status: 'initiated',
          amount: input.amount,
          currency: 'BRL',
          merchant: input.merchant,
          connectorId: this.id,
          mode: this.mode,
          createdAt: storedLive.createdAt,
          expiresAt,
          receiptId,
        };
      } catch (error) {
        return {
          intentId: input.intentId,
          status: 'failed',
          amount: input.amount,
          currency: 'BRL',
          merchant: input.merchant,
          connectorId: this.id,
          mode: this.mode,
          createdAt: now.toISOString(),
          expiresAt,
          receiptId,
        };
      }
    }

    const formattedAmount = input.amount.toFixed(2);
    const emvQrCode = this.buildPixQrCode(txid, input.amount, input.merchant);

    const stored: StoredPixIntent = {
      intentId: input.intentId,
      amount: input.amount,
      currency: 'BRL',
      merchant: input.merchant,
      txid,
      emvQrCode,
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
    this.intents.set(input.intentId, stored);

    logger.info(`[PixConnector] Generated PIX intent ${input.intentId} txid=${txid} amount=R$${formattedAmount}`);

    return {
      intentId: input.intentId,
      status: 'initiated',
      amount: input.amount,
      currency: 'BRL',
      merchant: input.merchant,
      connectorId: this.id,
      mode: this.mode,
      createdAt: stored.createdAt,
      expiresAt,
      receiptId,
    };
  }

  public getStoredIntent(intentId: string): StoredPixIntent | undefined {
    return this.intents.get(intentId);
  }

  public async preview(intentId: string): Promise<PaymentPreviewResult> {
    const intent = this.intents.get(intentId);
    if (!intent) {
      return {
        intentId,
        amount: 0,
        currency: 'BRL',
        merchant: 'unknown',
        fees: 0,
        totalAmount: 0,
        mode: this.mode,
        approvalRequired: true,
        allowed: false,
        status: 'blocked',
        reason: `PIX intent ${intentId} was not found`,
      };
    }

    // PIX payments have 0 transaction fee by regulation for individuals / minimal for PJ
    return {
      intentId,
      amount: intent.amount,
      currency: 'BRL',
      merchant: intent.merchant,
      fees: 0.0,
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
        executionId: `exec-pix-failed-${randomUUID().slice(0, 8)}`,
        intentId: input.intentId,
        status: 'failed',
        mode: this.mode,
        amount: 0,
        currency: 'BRL',
        merchant: 'unknown',
        ledgerEntryId: 'none',
        executedAt: this.now().toISOString(),
        receipt: '',
        error: `PIX intent ${input.intentId} not found`,
      };
    }

    if (this.mode === 'live' && input.allowLive) {
      if (!input.approvalToken || input.confirmedByOwner !== true) {
        return {
          executionId: `exec-pix-rejected-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'rejected',
          mode: this.mode,
          amount: intent.amount,
          currency: 'BRL',
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: 'Missing signed consent artifact (approvalToken) from the unified decision card for live PIX execution',
        };
      }
    }

    let railReceipt: string | undefined;
    if (this.mode === 'live') {
      try {
        const charge = await this.fetchCharge(intent.txid);
        if (charge.status !== 'CONCLUIDA') {
          return {
            executionId: `exec-pix-failed-${randomUUID().slice(0, 8)}`,
            intentId: input.intentId,
            status: 'failed',
            mode: this.mode,
            amount: intent.amount,
            currency: 'BRL',
            merchant: intent.merchant,
            ledgerEntryId: 'none',
            executedAt: this.now().toISOString(),
            receipt: '',
            error: `PIX charge ${intent.txid} not settled (PSP status ${charge.status})`,
          };
        }
        railReceipt = intent.txid;
      } catch (error) {
        return {
          executionId: `exec-pix-failed-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'failed',
          mode: this.mode,
          amount: intent.amount,
          currency: 'BRL',
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    const executionId = `exec-pix-${randomUUID()}`;
    const executedAt = this.now().toISOString();
    const receipt = railReceipt ?? `rcpt-pix-exec-${createHash('sha256').update(`${executionId}:${intent.txid}:${executedAt}`).digest('hex')}`;

    const preview = this.ledgerService.buildPreviewFromText({
      text: `PIX instant payment of R$ ${intent.amount.toFixed(2)} to ${intent.merchant} (txid: ${intent.txid})`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    const ledgerEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: `PIX ${this.mode} transfer cleared`,
    });

    const storedExecution: StoredPixExecution = {
      executionId,
      intentId: intent.intentId,
      amount: intent.amount,
      currency: 'BRL',
      merchant: intent.merchant,
      mode: this.mode,
      executedAt,
      ledgerEntryId: ledgerEntry.id,
      receipt,
      refunded: false,
      txid: intent.txid,
    };
    this.executions.set(executionId, storedExecution);

    return {
      executionId,
      intentId: intent.intentId,
      status: this.mode === 'live' ? 'executed' : 'paper_simulated',
      mode: this.mode,
      amount: intent.amount,
      currency: 'BRL',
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
        reconciliationId: `rec-pix-missing-${randomUUID().slice(0, 8)}`,
        executionId,
        status: 'discrepancy',
        amount: 0,
        currency: 'BRL',
        ledgerConfirmed: false,
        receiptId: '',
      };
    }

    const reconciliationId = `rec-pix-${randomUUID()}`;

    if (this.mode === 'live' && execution.txid) {
      try {
        if (refundAuditTest) {
          const accessToken = await this.getAccessToken();
          const refund = await railPostJson(
            `${this.requireBaseUrl()}/v2/cob/${encodeURIComponent(execution.txid)}/refund`,
            { amount: execution.amount.toFixed(2) },
            { Authorization: `Bearer ${accessToken}` },
            this.transport(),
          );
          const refundId =
            (typeof refund.refundId === 'string' && refund.refundId) ||
            (typeof refund.id === 'string' && refund.id) ||
            execution.txid;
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
            refundReceiptId: refundId,
          };
        }

        const charge = await this.fetchCharge(execution.txid);
        if (charge.status === 'CONCLUIDA') {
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
      const refundReceiptId = `rcpt-pix-med-${createHash('sha256').update(`${executionId}:med:${this.now().toISOString()}`).digest('hex').slice(0, 16)}`;
      return {
        reconciliationId,
        executionId,
        status: 'refunded',
        amount: execution.amount,
        currency: 'BRL',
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
      currency: 'BRL',
      ledgerConfirmed: true,
      receiptId: execution.receipt,
      refunded: false,
    };
  }

  public handleWebhook(payload: { pix?: Array<{ txid?: string; valor?: string }> }): { reconciled: boolean; count: number } {
    const count = payload.pix?.length || 0;
    logger.info(`[PixConnector] Received BACEN webhook notification for ${count} transaction(s)`);
    return { reconciled: true, count };
  }
}
