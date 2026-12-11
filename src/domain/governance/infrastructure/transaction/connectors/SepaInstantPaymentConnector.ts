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
import { RailRequestError, railPostXml, type RailTransportOptions } from '../../../../ecosystem/infrastructure/connectors/shared/rail-transport.js';

export interface SepaInstantConnectorConfig {
  bic?: string;
  iban?: string;
  certificate?: string;
  privateKey?: string;
  baseUrl?: string;
  creditTransferPath?: string;
  returnPath?: string;
  statusRequestPath?: string;
  mode?: PaymentConnectorMode;
  ledgerService?: ZavorthTransactionApprovalLedgerService;
  now?: () => Date;
}

interface StoredSepaIntent {
  intentId: string;
  amount: number;
  currency: string;
  senderBic: string;
  senderIban: string;
  receiverBic: string;
  receiverIban: string;
  endToEndId: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
}

interface StoredSepaExecution {
  executionId: string;
  intentId: string;
  amount: number;
  currency: string;
  senderBic: string;
  senderIban: string;
  receiverBic: string;
  receiverIban: string;
  endToEndId: string;
  transactionId: string;
  status: string;
  executedAt: string;
  ledgerEntryId: string;
  receipt: string;
  refunded: boolean;
}

/**
 * Agnostic SEPA Instant Credit Transfer Connector (EBA).
 * Implements SEPA Instant Credit Transfer (SCT Inst) via EBA with ISO 20022 messaging.
 */
export class SepaInstantPaymentConnector {
  public readonly id = 'sepa-instant-payment';
  public readonly name = 'SEPA Instant Credit Transfer (EBA)';
  public readonly mode: PaymentConnectorMode;
  public readonly supportsLive = true;

  private readonly bic?: string;
  private readonly iban?: string;
  private readonly certificate?: string;
  private readonly privateKey?: string;
  private readonly baseUrl: string;
  private readonly creditTransferPath: string;
  private readonly returnPath: string;
  private readonly statusRequestPath: string;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly now: () => Date;
  private readonly intents = new Map<string, StoredSepaIntent>();
  private readonly executions = new Map<string, StoredSepaExecution>();

  constructor(config: SepaInstantConnectorConfig = {}) {
    this.bic = config.bic || connectorCredentials.get('SEPA_BIC');
    this.iban = config.iban || connectorCredentials.get('SEPA_IBAN');
    this.certificate = config.certificate || connectorCredentials.get('SEPA_CERTIFICATE');
    this.privateKey = config.privateKey || connectorCredentials.get('SEPA_PRIVATE_KEY');
    this.baseUrl = (config.baseUrl ?? '').replace(/\/+$/, '');
    this.creditTransferPath = config.creditTransferPath ?? '/pacs.008.001.08';
    this.returnPath = config.returnPath ?? '/pacs.004.001.09';
    this.statusRequestPath = config.statusRequestPath ?? '/pacs.028.001.03';
    this.mode = config.mode || (this.bic && this.iban && this.certificate && this.privateKey ? 'live' : 'paper');
    this.ledgerService = config.ledgerService || new ZavorthTransactionApprovalLedgerService();
    this.now = config.now || (() => new Date());
  }

  private isValidIBAN(iban: string): boolean {
    iban = iban.replace(/\s/g, '').toUpperCase();
    if (iban.length < 15 || iban.length > 34) return false;
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false;
    
    const rearranged = iban.slice(4) + iban.slice(0, 4);
    let numeric = '';
    for (const char of rearranged) {
      if (char >= '0' && char <= '9') {
        numeric += char;
      } else {
        numeric += (char.charCodeAt(0) - 55).toString();
      }
    }
    
    let remainder = 0;
    for (const digit of numeric) {
      remainder = (remainder * 10 + parseInt(digit, 10)) % 97;
    }
    
    return remainder === 1;
  }

  private isValidBIC(bic: string): boolean {
    const bicRegex = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
    return bicRegex.test(bic.toUpperCase());
  }

  public async initIntent(input: PaymentIntentInput): Promise<any> {
    const now = this.now();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
    const endToEndId = `E2E${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const messageId = `MSG${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const receiptId = `rcpt-sepa-${createHash('sha256').update(`${input.intentId}:${endToEndId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    const stored = {
      intentId: input.intentId,
      amount: input.amount,
      currency: input.currency.toUpperCase(),
      senderBic: this.bic!,
      senderIban: this.iban!,
      receiverBic: (input.metadata?.receiverBic as string) || '',
      receiverIban: (input.metadata?.receiverIban as string) || '',
      endToEndId,
      status: 'initiated',
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
    this.intents.set(input.intentId, stored);

    logger.info(`[SEPAInstantConnector] Created payment initiation ${input.intentId} endToEndId=${stored.endToEndId} amount=${input.amount} ${input.currency}`);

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
      endToEndId: stored.endToEndId,
      messageId,
    };
  }

  public getStoredIntent(intentId: string): StoredSepaIntent | undefined {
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
        reason: `SEPA Instant intent ${intentId} was not found`,
      };
    }

    // SEPA Instant has a small fee (€0.05 typically)
    const fees = 0.05;
    return {
      intentId,
      amount: intent.amount,
      currency: intent.currency,
      merchant: 'SEPA Instant',
      fees,
      totalAmount: Math.round((intent.amount + fees) * 100) / 100,
      mode: this.mode,
      approvalRequired: true,
      allowed: true,
      status: 'ready',
    };
  }

  private transport(): RailTransportOptions {
    return { certificate: this.certificate, privateKey: this.privateKey };
  }

  private requireBaseUrl(): string {
    if (!this.baseUrl) {
      throw new RailRequestError('NOT_CONFIGURED: sepa-instant-payment endpoint (baseUrl) is not configured');
    }
    return this.baseUrl;
  }

  private escapeXml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  private parsePacs002Status(xml: string): string | null {
    const match = xml.match(/<Sts>([^<]+)<\/Sts>/);
    return match ? match[1]!.trim() : null;
  }

  private buildSepa008(intent: StoredSepaIntent, messageId: string): string {
    const amount = intent.amount.toFixed(2);
    return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08">
  <FIToFICstmrCdtTrf>
    <GrpHdr>
      <MsgId>${messageId}</MsgId>
      <CreDtTm>${new Date().toISOString()}</CreDtTm>
      <NbOfTxs>1</NbOfTxs>
      <CtrlSum>${amount}</CtrlSum>
      <InitgPty><Id><OrgId><Othr><Id>${this.escapeXml(intent.senderBic)}</Id></Othr></OrgId></Id></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${messageId}</PmtInfId>
      <PmtMtd>TRA</PmtMtd>
      <NbOfTxs>1</NbOfTxs>
      <CtrlSum>${amount}</CtrlSum>
      <DbtrAcct><Id><IBAN>${this.escapeXml(intent.senderIban.replace(/\s/g, ''))}</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId><BICFI>${this.escapeXml(intent.senderBic)}</BICFI></FinInstnId></DbtrAgt>
      <CdtTrfTxInf>
        <PmtId><EndToEndId>${this.escapeXml(intent.endToEndId)}</EndToEndId></PmtId>
        <Amt Ccy="EUR">${amount}</Amt>
        <CdtrAgt><FinInstnId><BICFI>${this.escapeXml(intent.receiverBic)}</BICFI></FinInstnId></CdtrAgt>
        <CdtrAcct><Id><IBAN>${this.escapeXml(intent.receiverIban.replace(/\s/g, ''))}</IBAN></Id></CdtrAcct>
        <SvcLvl><Cd>SEPA</Cd></SvcLvl>
        <ChrgBr>SLEV</ChrgBr>
        <RmtInf><Ustrd>SEPA Instant payment</Ustrd></RmtInf>
      </CdtTrfTxInf>
    </PmtInf>
  </FIToFICstmrCdtTrf>
</Document>`;
  }

  private buildSepa004(execution: StoredSepaExecution, messageId: string): string {
    const amount = execution.amount.toFixed(2);
    return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.004.001.09">
  <PmtRtr>
    <GrpHdr>
      <MsgId>${messageId}</MsgId>
      <CreDtTm>${new Date().toISOString()}</CreDtTm>
      <InitgPty><Id><OrgId><Othr><Id>${this.escapeXml(execution.senderBic)}</Id></Othr></OrgId></Id></InitgPty>
    </GrpHdr>
    <OrgnlGrpInfAndSts>
      <OrgnlMsgId>${this.escapeXml(execution.transactionId)}</OrgnlMsgId>
      <OrgnlMsgNmId>pacs.008.001.08</OrgnlMsgNmId>
    </OrgnlGrpInfAndSts>
    <TxInf>
      <OrgnlEndToEndId>${this.escapeXml(execution.endToEndId)}</OrgnlEndToEndId>
      <RtrdAmt Ccy="EUR">${amount}</RtrdAmt>
    </TxInf>
  </PmtRtr>
</Document>`;
  }

  private async requestStatus(endToEndId: string): Promise<string | null> {
    const messageId = `MSG${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.028.001.03">
  <FIToFIPmtStsReq>
    <GrpHdr>
      <MsgId>${messageId}</MsgId>
      <CreDtTm>${new Date().toISOString()}</CreDtTm>
      <InitgPty><Id><OrgId><Othr><Id>${this.escapeXml(this.bic ?? '')}</Id></Othr></OrgId></Id></InitgPty>
    </GrpHdr>
    <OrgnlGrpInfAndSts>
      <OrgnlMsgId>${this.escapeXml(endToEndId)}</OrgnlMsgId>
      <OrgnlMsgNmId>pacs.008.001.08</OrgnlMsgNmId>
    </OrgnlGrpInfAndSts>
  </FIToFIPmtStsReq>
</Document>`;
    const responseXml = await railPostXml(`${this.requireBaseUrl()}${this.statusRequestPath}`, xml, {}, this.transport());
    return this.parsePacs002Status(responseXml);
  }

  public async execute(input: PaymentExecutionInput): Promise<PaymentExecutionResult> {
    const intent = this.intents.get(input.intentId);
    if (!intent) {
      return {
        executionId: `exec-sepa-failed-${randomUUID().slice(0, 8)}`,
        intentId: input.intentId,
        status: 'failed',
        mode: this.mode,
        amount: 0,
        currency: 'EUR',
        merchant: 'unknown',
        ledgerEntryId: 'none',
        executedAt: this.now().toISOString(),
        receipt: '',
        error: `SEPA Instant intent ${input.intentId} not found`,
      };
    }

    if (this.mode === 'live' && input.allowLive) {
      if (!input.approvalToken || input.confirmedByOwner !== true) {
        return {
          executionId: `exec-sepa-rejected-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'rejected',
          mode: this.mode,
          amount: intent.amount,
          currency: intent.currency,
          merchant: 'SEPA',
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: 'Missing signed consent artifact (approvalToken) from the unified decision card for live SEPA Instant settlement',
        };
      }
    }

    let railReceipt: string | undefined;
    let railMessageId: string | undefined;
    if (this.mode === 'live') {
      try {
        railMessageId = `MSG${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
        const responseXml = await railPostXml(
          `${this.requireBaseUrl()}${this.creditTransferPath}`,
          this.buildSepa008(intent, railMessageId),
          {},
          this.transport(),
        );
        const railStatus = this.parsePacs002Status(responseXml);
        if (railStatus === 'RJCT') {
          return {
            executionId: `exec-sepa-failed-${randomUUID().slice(0, 8)}`,
            intentId: input.intentId,
            status: 'failed',
            mode: this.mode,
            amount: intent.amount,
            currency: intent.currency,
            merchant: 'SEPA',
            ledgerEntryId: 'none',
            executedAt: this.now().toISOString(),
            receipt: '',
            error: `SEPA Instant payment ${intent.endToEndId} rejected by the rail (pacs.002 Sts=RJCT)`,
          };
        }
        railReceipt = intent.endToEndId;
      } catch (error) {
        return {
          executionId: `exec-sepa-failed-${randomUUID().slice(0, 8)}`,
          intentId: input.intentId,
          status: 'failed',
          mode: this.mode,
          amount: intent.amount,
          currency: intent.currency,
          merchant: 'SEPA',
          ledgerEntryId: 'none',
          executedAt: this.now().toISOString(),
          receipt: '',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    const executionId = `exec-sepa-${randomUUID()}`;
    const executedAt = this.now().toISOString();
    const receipt = railReceipt ?? `rcpt-sepa-exec-${createHash('sha256').update(`${executionId}:${intent.endToEndId}:${executedAt}`).digest('hex')}`;

    const preview = this.ledgerService.buildPreviewFromText({
      text: `SEPA Instant credit transfer of ${intent.amount} ${intent.currency} to ${intent.receiverIban}`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    const ledgerEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: `SEPA Instant ${this.mode} execution authorized`,
    });

    const storedExecution = {
      executionId,
      intentId: intent.intentId,
      amount: intent.amount,
      currency: intent.currency,
      senderBic: intent.senderBic,
      senderIban: intent.senderIban,
      receiverBic: intent.receiverBic,
      receiverIban: intent.receiverIban,
      endToEndId: intent.endToEndId,
      transactionId: railMessageId ?? `TXN${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`,
      status: this.mode === 'live' ? 'executed' : 'paper_simulated',
      executedAt: this.now().toISOString(),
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
      merchant: 'SEPA Instant',
      ledgerEntryId: ledgerEntry.id,
      executedAt: this.now().toISOString(),
      receipt,
    };
  }

  public async reconcile(executionId: string, refundAuditTest = false): Promise<PaymentReconciliationResult> {
    const execution = this.executions.get(executionId);
    if (!execution) {
      return {
        reconciliationId: `rec-sepa-missing-${randomUUID().slice(0, 8)}`,
        executionId,
        status: 'discrepancy',
        amount: 0,
        currency: 'EUR',
        ledgerConfirmed: false,
        receiptId: '',
      };
    }

    const reconciliationId = `rec-sepa-${randomUUID()}`;

    if (this.mode === 'live') {
      try {
        if (refundAuditTest) {
          const refundMessageId = `REF${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
          const responseXml = await railPostXml(
            `${this.requireBaseUrl()}${this.returnPath}`,
            this.buildSepa004(execution, refundMessageId),
            {},
            this.transport(),
          );
          const railStatus = this.parsePacs002Status(responseXml);
          if (railStatus === 'RJCT') {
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
            refundReceiptId: refundMessageId,
          };
        }

        const railStatus = await this.requestStatus(execution.endToEndId);
        if (railStatus === 'ACSP' || railStatus === 'ACCC') {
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
      const refundReceiptId = `rcpt-sepa-refund-${createHash('sha256').update(`${executionId}:refund:${this.now().toISOString()}`).digest('hex').slice(0, 16)}`;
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
    logger.info(`[SEPAInstantConnector] Received webhook: ${payload.eventType || 'unknown'}`);
    return { reconciled: true, eventType: payload.eventType || 'unknown' };
  }
}
