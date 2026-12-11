/**
 * SEPA Instant Payment Connector Client
 * 
 * Handles SEPA Instant Credit Transfer (SCT Inst) via EBA.
 */

import { createHash, randomUUID } from 'node:crypto';
import type {
  ConnectorCapability,
  ConnectorExecutionResult,
  ConnectorValidationResult,
  ConnectorHealth,
  ConnectorMetadata,
  PluginContext,
} from '../types.js';
import { connectorCredentials } from '@zavorth/config/credentials';
import { ConnectorNotConfiguredError } from '../types.js';
import { RailRequestError, railPostXml, type RailTransportOptions } from '../shared/rail-transport.js';

interface SEPAConfig {
  bic?: string;
  iban?: string;
  certificate?: string;
  privateKey?: string;
  baseUrl?: string;
  creditTransferPath?: string;
  returnPath?: string;
  statusRequestPath?: string;
}

interface ConnectorAction {
  actionKind: string;
  payload: Record<string, unknown>;
  metadata?: { id?: string };
}

interface ValidationIssue {
  field: string;
  code: string;
  message: string;
}

interface SepaPayPayload {
  amount: number;
  currency: string;
  receiverBic: string;
  receiverIban: string;
  description?: string;
  [key: string]: unknown;
}

interface SepaRefundPayload {
  originalTransactionId: string;
  amount: number;
  [key: string]: unknown;
}

interface SepaInquiryPayload {
  transactionId: string;
  [key: string]: unknown;
}

interface SepaPayResult {
  transactionId: string;
  endToEndId: string;
  status: string;
  statusDetail?: string;
  amount: number;
  currency: string;
  senderBic?: string;
  senderIban?: string;
  receiverBic: string;
  receiverIban: string;
  connectorId: string;
  mode: string;
  createdAt: string;
  estimatedSettlement?: string;
  iso20022MessageId: string;
}

interface SepaRefundResult {
  refunded: boolean;
  status: string;
  statusDetail?: string;
  originalTransactionId: string;
  refundId: string;
  amount: number;
}

interface SepaInquiryResult {
  transactionId: string;
  found: boolean;
  status: string;
  amount?: number;
  currency?: string;
  settlementTime?: string;
}

interface SepaTransaction {
  transactionId: string;
  amount: number;
  currency: string;
  senderBic: string;
  senderIban: string;
  receiverBic: string;
  receiverIban: string;
  status: string;
  createdAt: string;
  settlementTime?: string;
  endToEndId: string;
}

class SepaInstantPaymentClient {
  private config: SEPAConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };
  private transactions = new Map<string, SepaTransaction>();

  constructor(config: SEPAConfig) {
    this.config = config;
  }

  get id(): string { return 'sepa-instant-payment'; }
  get name(): string { return 'SEPA Instant Credit Transfer (EBA)'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'refund', 'inquiry', 'verify_iban'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'payment', description: 'Process SEPA Instant payments via EBA' },
      { type: 'refund', description: 'Process SEPA Instant refunds' },
      { type: 'inquiry', description: 'Query transaction status' },
      { type: 'verification', description: 'Verify IBAN and BIC' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['SEPA_BIC', 'SEPA_IBAN', 'SEPA_CERTIFICATE', 'SEPA_PRIVATE_KEY']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'sepa-instant-payment',
      name: 'SEPA Instant Credit Transfer (EBA)',
      version: '1.0.0',
      description: 'SEPA Instant Credit Transfer (SCT Inst) via European Banking Authority with ISO 20022 messaging, 24/7/365 availability, and real-time settlement across Eurozone.',
      category: 'payment',
      tags: ['payment', 'sepa', 'eba', 'eu', 'instant', 'iso20022', 'sct_inst'],
      author: 'Zavorth Team',
      homepage: 'https://www.eba.europa.eu',
      documentation: 'https://www.eba.europa.eu/regulation-and-policy/payment-services-and-electronic-money/sepa-instant-credit-transfer',
      icon: 'sepa',
      deprecated: false,
    };
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['pay', 'refund', 'inquiry', 'verify_iban'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.bic || !this.config.iban || !this.config.certificate || !this.config.privateKey) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'SEPA credentials not configured' }], warnings: [] };
    }

    if (action.actionKind === 'pay') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency', 'receiverBic', 'receiverIban']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
      const amount = Number(action.payload.amount);
      if (amount <= 0) {
        errors.push({ field: 'payload', code: 'INVALID_AMOUNT', message: 'Amount must be positive' });
      }
      if (amount > 100000) {
        warnings.push({ field: 'payload', code: 'HIGH_VALUE', message: 'Amount exceeds SEPA Instant limit of €100,000' });
      }
      if (!this.isValidIBAN(String(action.payload.receiverIban ?? ''))) {
        errors.push({ field: 'payload', code: 'INVALID_IBAN', message: 'Invalid receiver IBAN format' });
      }
      if (!this.isValidBIC(String(action.payload.receiverBic ?? ''))) {
        errors.push({ field: 'payload', code: 'INVALID_BIC', message: 'Invalid receiver BIC format' });
      }
    }

    if (action.actionKind === 'refund') {
      const validation = this.validateRequiredFields(action.payload, ['originalTransactionId', 'amount']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'inquiry') {
      const validation = this.validateRequiredFields(action.payload, ['transactionId']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'verify_iban') {
      const validation = this.validateRequiredFields(action.payload, ['iban']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  async execute(action: ConnectorAction): Promise<ConnectorExecutionResult> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action.actionKind);

    try {
      if (action.actionKind !== 'verify_iban') {
        const missing = this.missingCredentials();
        if (missing.length > 0) {
          throw new ConnectorNotConfiguredError(this.id, missing);
        }
      }

      let result: unknown;

      switch (action.actionKind) {
        case 'pay':
          result = await this.initPayment(action.payload as SepaPayPayload);
          break;
        case 'refund':
          result = await this.processRefund(action.payload as SepaRefundPayload);
          break;
        case 'inquiry':
          result = await this.queryTransaction(action.payload as SepaInquiryPayload);
          break;
        case 'verify_iban':
          result = this.verifyIBAN(action.payload.iban as string);
          break;
        default:
          throw new Error(`Unsupported action: ${action.actionKind}`);
      }

      return {
        success: true,
        actionId: action.metadata?.id ?? 'unknown',
        executionId,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        data: result as Record<string, any>,
        metadata: { connector: this.id },
      };
    } catch (error) {
      return {
        success: false,
        actionId: action.metadata?.id ?? 'unknown',
        executionId,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error),
        errorCode: error instanceof ConnectorNotConfiguredError ? error.code : undefined,
        metadata: { connector: this.id },
      };
    }
  }

  async compensate(action: ConnectorAction, result: ConnectorExecutionResult): Promise<ConnectorExecutionResult> {
    if (action.actionKind === 'pay' && result.data?.transactionId) {
      await this.processRefund({ originalTransactionId: result.data.transactionId, amount: action.payload.amount as number, reason: 'compensation' });
      return {
        success: true,
        actionId: action.metadata?.id ?? 'unknown',
        executionId: `exec_compensate_${Date.now()}`,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        data: { message: 'Refund processed as compensation' },
      };
    }
    return {
      success: true,
      actionId: action.metadata?.id ?? 'unknown',
      executionId: `exec_compensate_${Date.now()}`,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: 0,
      data: { message: 'No compensation required' },
    };
  }

  async healthCheck(): Promise<ConnectorHealth> {
    try {
      if (!this.config.bic || !this.config.iban || !this.config.certificate || !this.config.privateKey) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'SEPA credentials not configured' };
        return this._health;
      }

      // Validate certificate and key
      if (!this.config.certificate || !this.config.privateKey) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'Invalid certificate or private key' };
        return this._health;
      }

      // Validate own BIC and IBAN
      if (!this.isValidBIC(this.config.bic)) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'Invalid BIC format' };
        return this._health;
      }

      if (!this.isValidIBAN(this.config.iban)) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'Invalid IBAN format' };
        return this._health;
      }

      const startedAt = Date.now();
      await this.requestStatus('ZAVORTH-HEALTH-PROBE');

      this._isHealthy = true;
      this._health = { healthy: true, lastCheck: new Date().toISOString(), latencyMs: Date.now() - startedAt };
      return this._health;
    } catch (error) {
      this._isHealthy = false;
      this._health = { healthy: false, lastCheck: new Date().toISOString(), error: error instanceof Error ? error.message : String(error) };
      return this._health;
    }
  }

  getMetadata(): ConnectorMetadata {
    return {
      id: 'sepa-instant-payment',
      name: 'SEPA Instant Credit Transfer (EBA)',
      version: '1.0.0',
      description: 'SEPA Instant Credit Transfer (SCT Inst) via European Banking Authority with ISO 20022 messaging, 24/7/365 availability, and real-time settlement across Eurozone.',
      category: 'payment',
      tags: ['payment', 'sepa', 'eba', 'eu', 'instant', 'iso20022', 'sct_inst'],
      author: 'Zavorth Team',
      homepage: 'https://www.eba.europa.eu',
      documentation: 'https://www.eba.europa.eu/regulation-and-policy/payment-services-and-electronic-money/sepa-instant-credit-transfer',
      icon: 'sepa',
      deprecated: false,
    };
  }

  private missingCredentials(): string[] {
    const missing: string[] = [];
    if (!this.config.bic) missing.push('SEPA_BIC');
    if (!this.config.iban) missing.push('SEPA_IBAN');
    if (!this.config.certificate) missing.push('SEPA_CERTIFICATE');
    if (!this.config.privateKey) missing.push('SEPA_PRIVATE_KEY');
    return missing;
  }

  private baseUrl(): string {
    return (this.config.baseUrl ?? '').replace(/\/+$/, '');
  }

  private requireBaseUrl(): string {
    const base = this.baseUrl();
    if (!base) {
      throw new ConnectorNotConfiguredError(this.id, ['SEPA endpoint (baseUrl)']);
    }
    return base;
  }

  private transport(): RailTransportOptions {
    return { certificate: this.config.certificate, privateKey: this.config.privateKey };
  }

  private escapeXml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  private parsePacs002Status(xml: string): string | null {
    const match = xml.match(/<Sts>([^<]+)<\/Sts>/);
    return match ? match[1]!.trim() : null;
  }

  private throwIfRejected(railStatus: string | null, context: string): void {
    if (railStatus === 'RJCT') {
      throw new RailRequestError(`SEPA_REJECTED: ${context} rejected by the SEPA rail (pacs.002 Sts=RJCT)`);
    }
  }

  private buildSepa008(payload: SepaPayPayload, messageId: string, endToEndId: string): string {
    const amount = Number(payload.amount).toFixed(2);
    const currency = String(payload.currency || 'EUR').toUpperCase();
    return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08">
  <FIToFICstmrCdtTrf>
    <GrpHdr>
      <MsgId>${messageId}</MsgId>
      <CreDtTm>${new Date().toISOString()}</CreDtTm>
      <NbOfTxs>1</NbOfTxs>
      <CtrlSum>${amount}</CtrlSum>
      <InitgPty><Id><OrgId><Othr><Id>${this.escapeXml(this.config.bic ?? '')}</Id></Othr></OrgId></Id></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${messageId}</PmtInfId>
      <PmtMtd>TRA</PmtMtd>
      <NbOfTxs>1</NbOfTxs>
      <CtrlSum>${amount}</CtrlSum>
      <DbtrAcct><Id><IBAN>${this.escapeXml((this.config.iban ?? '').replace(/\s/g, ''))}</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId><BICFI>${this.escapeXml(this.config.bic ?? '')}</BICFI></FinInstnId></DbtrAgt>
      <CdtTrfTxInf>
        <PmtId><EndToEndId>${this.escapeXml(endToEndId)}</EndToEndId></PmtId>
        <Amt Ccy="${currency}">${amount}</Amt>
        <CdtrAgt><FinInstnId><BICFI>${this.escapeXml(payload.receiverBic)}</BICFI></FinInstnId></CdtrAgt>
        <CdtrAcct><Id><IBAN>${this.escapeXml(payload.receiverIban.replace(/\s/g, ''))}</IBAN></Id></CdtrAcct>
        <SvcLvl><Cd>SEPA</Cd></SvcLvl>
        <ChrgBr>SLEV</ChrgBr>
        <RmtInf><Ustrd>${this.escapeXml(payload.description || 'SEPA Instant Payment')}</Ustrd></RmtInf>
      </CdtTrfTxInf>
    </PmtInf>
  </FIToFICstmrCdtTrf>
</Document>`;
  }

  private buildSepa004(payload: SepaRefundPayload, messageId: string, original: SepaTransaction | undefined): string {
    const amount = Number(payload.amount).toFixed(2);
    const currency = String(original?.currency || payload.currency || 'EUR').toUpperCase();
    return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.004.001.09">
  <PmtRtr>
    <GrpHdr>
      <MsgId>${messageId}</MsgId>
      <CreDtTm>${new Date().toISOString()}</CreDtTm>
      <InitgPty><Id><OrgId><Othr><Id>${this.escapeXml(this.config.bic ?? '')}</Id></Othr></OrgId></Id></InitgPty>
    </GrpHdr>
    <OrgnlGrpInfAndSts>
      <OrgnlMsgId>${this.escapeXml(payload.originalTransactionId)}</OrgnlMsgId>
      <OrgnlMsgNmId>pacs.008.001.08</OrgnlMsgNmId>
    </OrgnlGrpInfAndSts>
    <TxInf>
      <OrgnlEndToEndId>${this.escapeXml(original?.endToEndId ?? payload.originalTransactionId)}</OrgnlEndToEndId>
      <RtrdAmt Ccy="${currency}">${amount}</RtrdAmt>
    </TxInf>
  </PmtRtr>
</Document>`;
  }

  private async requestStatus(transactionId: string): Promise<string | null> {
    const messageId = `MSG${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.028.001.03">
  <FIToFIPmtStsReq>
    <GrpHdr>
      <MsgId>${messageId}</MsgId>
      <CreDtTm>${new Date().toISOString()}</CreDtTm>
      <InitgPty><Id><OrgId><Othr><Id>${this.escapeXml(this.config.bic ?? '')}</Id></Othr></OrgId></Id></InitgPty>
    </GrpHdr>
    <OrgnlGrpInfAndSts>
      <OrgnlMsgId>${this.escapeXml(transactionId)}</OrgnlMsgId>
      <OrgnlMsgNmId>pacs.008.001.08</OrgnlMsgNmId>
    </OrgnlGrpInfAndSts>
  </FIToFIPmtStsReq>
</Document>`;
    const responseXml = await railPostXml(
      `${this.requireBaseUrl()}${this.config.statusRequestPath ?? '/pacs.028.001.03'}`,
      xml,
      {},
      this.transport(),
    );
    return this.parsePacs002Status(responseXml);
  }

  async initPayment(payload: SepaPayPayload): Promise<SepaPayResult> {
    const transactionId = `SEPA${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const endToEndId = `E2E${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const messageId = `MSG${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;

    const responseXml = await railPostXml(
      `${this.requireBaseUrl()}${this.config.creditTransferPath ?? '/pacs.008.001.08'}`,
      this.buildSepa008(payload, messageId, endToEndId),
      {},
      this.transport(),
    );
    const railStatus = this.parsePacs002Status(responseXml);
    this.throwIfRejected(railStatus, 'SCT Inst credit transfer');

    const transaction: SepaTransaction = {
      transactionId,
      endToEndId,
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      senderBic: this.config.bic!,
      senderIban: this.config.iban!,
      receiverBic: payload.receiverBic,
      receiverIban: payload.receiverIban,
      status: railStatus ?? 'initiated',
      createdAt: new Date().toISOString(),
    };
    this.transactions.set(transactionId, transaction);

    return {
      transactionId,
      endToEndId,
      status: 'initiated',
      statusDetail: railStatus ?? 'SUBMITTED_NO_SYNC_RESPONSE',
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      senderBic: this.config.bic,
      senderIban: this.config.iban,
      receiverBic: payload.receiverBic,
      receiverIban: payload.receiverIban,
      connectorId: this.id,
      mode: 'live',
      createdAt: transaction.createdAt,
      estimatedSettlement: 'instant',
      iso20022MessageId: messageId,
    };
  }

  async processRefund(payload: SepaRefundPayload): Promise<SepaRefundResult> {
    const refundId = `REF${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const original = this.transactions.get(payload.originalTransactionId);
    const responseXml = await railPostXml(
      `${this.requireBaseUrl()}${this.config.returnPath ?? '/pacs.004.001.09'}`,
      this.buildSepa004(payload, refundId, original),
      {},
      this.transport(),
    );
    const railStatus = this.parsePacs002Status(responseXml);
    this.throwIfRejected(railStatus, 'SCT Inst return (refund)');

    return {
      refunded: true,
      status: 'refunded',
      statusDetail: railStatus ?? 'SUBMITTED_NO_SYNC_RESPONSE',
      originalTransactionId: payload.originalTransactionId,
      refundId,
      amount: payload.amount,
    };
  }

  async queryTransaction(payload: SepaInquiryPayload): Promise<SepaInquiryResult> {
    const railStatus = await this.requestStatus(payload.transactionId);
    const transaction = this.transactions.get(payload.transactionId);
    return {
      transactionId: payload.transactionId,
      found: railStatus !== null || transaction !== undefined,
      status: railStatus ?? transaction?.status ?? 'unknown',
      amount: transaction?.amount,
      currency: transaction?.currency,
      settlementTime: transaction?.settlementTime,
    };
  }

  verifyIBAN(iban: string): { valid: boolean; iban: string; countryCode: string; checkDigits: string; bban: string; bankCode: string; accountNumber: string } {
    const isValid = this.isValidIBAN(iban);
    const countryCode = iban.slice(0, 2).toUpperCase();
    const checkDigits = iban.slice(2, 4);
    const bban = iban.slice(4);
    return {
      valid: isValid,
      iban,
      countryCode,
      checkDigits,
      bban,
      bankCode: bban.slice(0, 8),
      accountNumber: bban.slice(8),
    };
  }

  private isValidIBAN(iban: string): boolean {
    // Remove spaces and convert to uppercase
    iban = iban.replace(/\s/g, '').toUpperCase();
    
    // Check length (15-34 characters)
    if (iban.length < 15 || iban.length > 34) return false;
    
    // Check format: 2 letters + 2 digits + alphanumeric
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false;
    
    // Move first 4 chars to end
    const rearranged = iban.slice(4) + iban.slice(0, 4);
    
    // Convert letters to numbers (A=10, B=11, ..., Z=35)
    let numeric = '';
    for (const char of rearranged) {
      if (char >= '0' && char <= '9') {
        numeric += char;
      } else {
        numeric += (char.charCodeAt(0) - 55).toString(); // A=10, B=11, ...
      }
    }
    
    // Calculate mod 97
    let remainder = 0;
    for (const digit of numeric) {
      remainder = (remainder * 10 + parseInt(digit, 10)) % 97;
    }
    
    return remainder === 1;
  }

  private isValidBIC(bic: string): boolean {
    // BIC format: 8 or 11 characters (AAAA BB CC XXX)
    const bicRegex = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
    return bicRegex.test(bic.toUpperCase());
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

  private generateExecutionId(actionKind: string): string {
    return `exec_${createHash('sha256').update(`sepa-instant-payment:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config = {
    bic: connectorCredentials.get('SEPA_BIC'),
    iban: connectorCredentials.get('SEPA_IBAN'),
    certificate: connectorCredentials.get('SEPA_CERTIFICATE'),
    privateKey: connectorCredentials.get('SEPA_PRIVATE_KEY'),
    baseUrl: (ctx.config.baseUrl ?? 'https://api.eba.europa.eu/sepa-instant') as string,
    creditTransferPath: typeof ctx.config.creditTransferPath === 'string' ? ctx.config.creditTransferPath : undefined,
    returnPath: typeof ctx.config.returnPath === 'string' ? ctx.config.returnPath : undefined,
    statusRequestPath: typeof ctx.config.statusRequestPath === 'string' ? ctx.config.statusRequestPath : undefined,
  };

  const client = new SepaInstantPaymentClient(config);

  ctx.bindCapability('payment', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'pay' }));
  ctx.bindCapability('refund', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'refund' }));
  ctx.bindCapability('inquiry', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'inquiry' }));
  ctx.bindCapability('verify_iban', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'verify_iban' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}