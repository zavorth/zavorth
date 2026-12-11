/**
 * FedNow Payment Connector Client
 * 
 * Handles US FedNow instant payments via Federal Reserve.
 */

import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import type {
  ConnectorCapability,
  ConnectorExecutionResult,
  ConnectorValidationResult,
  ConnectorHealth,
  ConnectorMetadata,
  PluginContext,
} from '../types.js';
import { ConnectorNotConfiguredError } from '../types.js';
import { RailRequestError, railPostXml, type RailTransportOptions } from '../shared/rail-transport.js';
import { connectorCredentials } from '@zavorth/config/credentials';

interface FedNowConfig {
  participantId?: string;
  certificate?: string;
  privateKey?: string;
  routingNumber?: string;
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

interface FedNowPaymentPayload {
  amount: number;
  currency: string;
  senderAccountNumber?: string;
  receiverRoutingNumber: string;
  receiverAccountNumber: string;
  description?: string;
  [key: string]: unknown;
}

interface FedNowRefundPayload {
  originalTransactionId: string;
  amount: number;
  currency?: string;
  receiverRoutingNumber?: string;
  [key: string]: unknown;
}

interface FedNowInquiryPayload {
  transactionId: string;
  [key: string]: unknown;
}

interface FedNowLiquidityPayload {
  accountId: string;
  [key: string]: unknown;
}

interface FedNowPaymentResult {
  transactionId: string;
  status: string;
  statusDetail?: string;
  amount: number;
  currency: string;
  senderRoutingNumber?: string;
  receiverRoutingNumber: string;
  receiverAccountNumber: string;
  connectorId: string;
  mode: string;
  createdAt: string;
  estimatedSettlement?: string;
  iso20022MessageId: string;
}

interface FedNowRefundResult {
  refunded: boolean;
  status: string;
  statusDetail?: string;
  originalTransactionId: string;
  refundId: string;
  amount: number;
}

interface FedNowInquiryResult {
  transactionId: string;
  found: boolean;
  status: string;
  amount?: number;
  currency?: string;
  settlementTime?: string;
}

interface FedNowTransaction {
  transactionId: string;
  amount: number;
  currency: string;
  senderRoutingNumber: string;
  senderAccountNumber: string;
  receiverRoutingNumber: string;
  receiverAccountNumber: string;
  status: string;
  createdAt: string;
  settlementTime?: string;
}

interface FedNowMessage {
  messageId: string;
  messageType: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export class FedNowPaymentClient {
  private config: FedNowConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };
  private transactions = new Map<string, FedNowTransaction>();

  constructor(config: FedNowConfig) {
    this.config = config;
  }

  get id(): string { return 'fednow-payment'; }
  get name(): string { return 'FedNow Instant Payment (Federal Reserve)'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'refund', 'inquiry', 'liquidity'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'payment', description: 'Process FedNow payments via Federal Reserve' },
      { type: 'refund', description: 'Process FedNow refunds' },
      { type: 'inquiry', description: 'Query transaction status' },
      { type: 'liquidity', description: 'Manage liquidity and account balances' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['FEDNOW_PARTICIPANT_ID', 'FEDNOW_CERTIFICATE', 'FEDNOW_PRIVATE_KEY', 'FEDNOW_ROUTING_NUMBER']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'fednow-payment',
      name: 'FedNow Instant Payment (Federal Reserve)',
      version: '1.0.0',
      description: 'US Federal Reserve FedNow Service for instant payments with ISO 20022 messaging, 24/7/365 availability, and real-time settlement.',
      category: 'payment',
      tags: ['payment', 'fednow', 'federal_reserve', 'usa', 'instant', 'iso20022'],
      author: 'Zavorth Team',
      homepage: 'https://www.frbservices.org/financial-services/fednow',
      documentation: 'https://www.frbservices.org/financial-services/fednow',
      icon: 'fednow',
      deprecated: false,
    };
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['pay', 'refund', 'inquiry', 'liquidity'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.participantId || !this.config.certificate || !this.config.privateKey || !this.config.routingNumber) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'FedNow credentials not configured' }], warnings: [] };
    }

    if (action.actionKind === 'pay') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency', 'receiverRoutingNumber', 'receiverAccountNumber']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
      const amount = Number(action.payload.amount);
      if (amount <= 0) {
        errors.push({ field: 'payload', code: 'INVALID_AMOUNT', message: 'Amount must be positive' });
      }
      if (amount > 500000) {
        warnings.push({ field: 'payload', code: 'HIGH_VALUE', message: 'Amount exceeds typical FedNow limit of $500,000' });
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

    if (action.actionKind === 'liquidity') {
      const validation = this.validateRequiredFields(action.payload, ['accountId']);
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
      const missing = this.missingCredentials();
      if (missing.length > 0) {
        throw new ConnectorNotConfiguredError(this.id, missing);
      }

      let result: unknown;

      switch (action.actionKind) {
        case 'pay':
          result = await this.initPayment(action.payload as FedNowPaymentPayload);
          break;
        case 'refund':
          result = await this.processRefund(action.payload as FedNowRefundPayload);
          break;
        case 'inquiry':
          result = await this.queryTransaction(action.payload as FedNowInquiryPayload);
          break;
        case 'liquidity':
          result = await this.getLiquidity(action.payload as FedNowLiquidityPayload);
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
      try {
        const refund = await this.processRefund({ originalTransactionId: result.data.transactionId, amount: Number(action.payload.amount), reason: 'compensation' });
        return {
          success: true,
          actionId: action.metadata?.id ?? 'unknown',
          executionId: `exec_compensate_${Date.now()}`,
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          durationMs: 0,
          data: { message: 'Refund processed as compensation', refundId: refund.refundId },
        };
      } catch (error) {
        return {
          success: false,
          actionId: action.metadata?.id ?? 'unknown',
          executionId: `exec_compensate_${Date.now()}`,
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          durationMs: 0,
          error: error instanceof Error ? error.message : String(error),
          errorCode: error instanceof ConnectorNotConfiguredError ? error.code : undefined,
        };
      }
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
      if (!this.config.participantId || !this.config.certificate || !this.config.privateKey || !this.config.routingNumber) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'FedNow credentials not configured' };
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
      id: 'fednow-payment',
      name: 'FedNow Instant Payment (Federal Reserve)',
      version: '1.0.0',
      description: 'US Federal Reserve FedNow Service for instant payments with ISO 20022 messaging, 24/7/365 availability, and real-time settlement.',
      category: 'payment',
      tags: ['payment', 'fednow', 'federal_reserve', 'usa', 'instant', 'iso20022'],
      author: 'Zavorth Team',
      homepage: 'https://www.frbservices.org/financial-services/fednow',
      documentation: 'https://www.frbservices.org/financial-services/fednow',
      icon: 'fednow',
      deprecated: false,
    };
  }

  private baseUrl(): string {
    return (this.config.baseUrl ?? 'https://fednow.frbservices.org').replace(/\/+$/, '');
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
      throw new RailRequestError(`FEDNOW_REJECTED: ${context} rejected by the FedNow Network Service (pacs.002 Sts=RJCT)`);
    }
  }

  private buildPacs008(payload: FedNowPaymentPayload, messageId: string): string {
    const amount = Number(payload.amount).toFixed(2);
    const currency = String(payload.currency || 'USD').toUpperCase();
    const senderRouting = this.escapeXml(String(this.config.routingNumber ?? ''));
    const senderAccount = this.escapeXml(String(payload.senderAccountNumber || ''));
    const receiverRouting = this.escapeXml(String(payload.receiverRoutingNumber ?? ''));
    const receiverAccount = this.escapeXml(String(payload.receiverAccountNumber ?? ''));
    const remittance = this.escapeXml(String(payload.description || 'FedNow Payment'));
    const created = new Date().toISOString();

    return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08">
  <FIToFICstmrCdtTrf>
    <GrpHdr>
      <MsgId>${messageId}</MsgId>
      <CreDtTm>${created}</CreDtTm>
      <NbOfTxs>1</NbOfTxs>
      <CtrlSum>${amount}</CtrlSum>
      <InitgPty><Id><OrgId><Othr><Id>${this.escapeXml(String(this.config.participantId ?? ''))}</Id></Othr></OrgId></Id></InitgPty>
    </GrpHdr>
    <CdtTrfTxInf>
      <PmtId><EndToEndId>${messageId}</EndToEndId></PmtId>
      <Amt Ccy="${currency}">${amount}</Amt>
      <Dbtr><Acct><Id><Othr><Id>${senderRouting}</Id></Othr></Id></Acct></Dbtr>
      <DbtrAcct><Id><Othr><Id>${senderAccount}</Id></Othr></Id></DbtrAcct>
      <CdtrAcct><Id><Othr><Id>${receiverAccount}</Id></Othr></Id></CdtrAcct>
      <Cdtr><Acct><Id><Othr><Id>${receiverRouting}</Id></Othr></Id></Acct></Cdtr>
      <RmtInf><Ustrd>${remittance}</Ustrd></RmtInf>
    </CdtTrfTxInf>
  </FIToFICstmrCdtTrf>
</Document>`;
  }

  private buildPacs004(payload: FedNowRefundPayload, messageId: string, original: FedNowTransaction | undefined): string {
    const amount = Number(payload.amount).toFixed(2);
    const currency = String(original?.currency || payload.currency || 'USD').toUpperCase();
    const created = new Date().toISOString();
    const originalMsgId = this.escapeXml(String(payload.originalTransactionId ?? ''));

    return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.004.001.09">
  <PmtRtr>
    <GrpHdr>
      <MsgId>${messageId}</MsgId>
      <CreDtTm>${created}</CreDtTm>
      <InitgPty><Id><OrgId><Othr><Id>${this.escapeXml(String(this.config.participantId ?? ''))}</Id></Othr></OrgId></Id></InitgPty>
    </GrpHdr>
    <OrgnlGrpInfAndSts>
      <OrgnlMsgId>${originalMsgId}</OrgnlMsgId>
      <OrgnlMsgNmId>pacs.008.001.08</OrgnlMsgNmId>
    </OrgnlGrpInfAndSts>
    <TxInf>
      <OrgnlEndToEndId>${originalMsgId}</OrgnlEndToEndId>
      <RtrdAmt Ccy="${currency}">${amount}</RtrdAmt>
      <Dbtr><Acct><Id><Othr><Id>${this.escapeXml(String(original?.receiverRoutingNumber ?? payload.receiverRoutingNumber ?? ''))}</Id></Othr></Id></Acct></Dbtr>
      <Cdtr><Acct><Id><Othr><Id>${this.escapeXml(String(original?.senderRoutingNumber ?? this.config.routingNumber ?? ''))}</Id></Othr></Id></Acct></Cdtr>
    </TxInf>
  </PmtRtr>
</Document>`;
  }

  private buildPacs028(transactionId: string, messageId: string): string {
    const created = new Date().toISOString();
    return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.028.001.03">
  <FIToFIPmtStsReq>
    <GrpHdr>
      <MsgId>${messageId}</MsgId>
      <CreDtTm>${created}</CreDtTm>
      <InitgPty><Id><OrgId><Othr><Id>${this.escapeXml(String(this.config.participantId ?? ''))}</Id></Othr></OrgId></Id></InitgPty>
    </GrpHdr>
    <OrgnlGrpInfAndSts>
      <OrgnlMsgId>${this.escapeXml(transactionId)}</OrgnlMsgId>
      <OrgnlMsgNmId>pacs.008.001.08</OrgnlMsgNmId>
    </OrgnlGrpInfAndSts>
  </FIToFIPmtStsReq>
</Document>`;
  }

  private async requestStatus(transactionId: string): Promise<string | null> {
    const messageId = `MSG${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const xml = this.buildPacs028(transactionId, messageId);
    const responseXml = await railPostXml(
      `${this.baseUrl()}${this.config.statusRequestPath ?? '/pacs.028.001.03'}`,
      xml,
      {},
      this.transport(),
    );
    return this.parsePacs002Status(responseXml);
  }

  async initPayment(payload: FedNowPaymentPayload): Promise<FedNowPaymentResult> {
    const messageId = `MSG${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const xml = this.buildPacs008(payload, messageId);

    const responseXml = await railPostXml(
      `${this.baseUrl()}${this.config.creditTransferPath ?? '/pacs.008.001.08'}`,
      xml,
      {},
      this.transport(),
    );
    const railStatus = this.parsePacs002Status(responseXml);
    this.throwIfRejected(railStatus, 'credit transfer');

    const transaction: FedNowTransaction = {
      transactionId: messageId,
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      senderRoutingNumber: this.config.routingNumber!,
      senderAccountNumber: payload.senderAccountNumber || 'DEFAULT',
      receiverRoutingNumber: payload.receiverRoutingNumber,
      receiverAccountNumber: payload.receiverAccountNumber,
      status: railStatus ?? 'initiated',
      createdAt: new Date().toISOString(),
    };
    this.transactions.set(messageId, transaction);

    return {
      transactionId: messageId,
      status: 'initiated',
      statusDetail: railStatus ?? 'SUBMITTED_NO_SYNC_RESPONSE',
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      senderRoutingNumber: this.config.routingNumber,
      receiverRoutingNumber: payload.receiverRoutingNumber,
      receiverAccountNumber: payload.receiverAccountNumber,
      connectorId: this.id,
      mode: 'live',
      createdAt: transaction.createdAt,
      estimatedSettlement: 'instant',
      iso20022MessageId: messageId,
    };
  }

  async processRefund(payload: FedNowRefundPayload): Promise<FedNowRefundResult> {
    const refundId = `REF${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const original = this.transactions.get(payload.originalTransactionId);
    const xml = this.buildPacs004(payload, refundId, original);

    const responseXml = await railPostXml(
      `${this.baseUrl()}${this.config.returnPath ?? '/pacs.004.001.09'}`,
      xml,
      {},
      this.transport(),
    );
    const railStatus = this.parsePacs002Status(responseXml);
    this.throwIfRejected(railStatus, 'return (refund)');

    return {
      refunded: true,
      status: 'refunded',
      statusDetail: railStatus ?? 'SUBMITTED_NO_SYNC_RESPONSE',
      originalTransactionId: payload.originalTransactionId,
      refundId,
      amount: payload.amount,
    };
  }

  async queryTransaction(payload: FedNowInquiryPayload): Promise<FedNowInquiryResult> {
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

  async getLiquidity(payload: FedNowLiquidityPayload): Promise<never> {
    throw new ConnectorNotConfiguredError(this.id, ['FedNow liquidity inquiry endpoint']);
  }

  private missingCredentials(): string[] {
    const missing: string[] = [];
    if (!this.config.participantId) missing.push('FEDNOW_PARTICIPANT_ID');
    if (!this.config.certificate) missing.push('FEDNOW_CERTIFICATE');
    if (!this.config.privateKey) missing.push('FEDNOW_PRIVATE_KEY');
    if (!this.config.routingNumber) missing.push('FEDNOW_ROUTING_NUMBER');
    return missing;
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
    return `exec_${createHash('sha256').update(`fednow-payment:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config = {
    participantId: connectorCredentials.get('FEDNOW_PARTICIPANT_ID'),
    certificate: connectorCredentials.get('FEDNOW_CERTIFICATE'),
    privateKey: connectorCredentials.get('FEDNOW_PRIVATE_KEY'),
    routingNumber: connectorCredentials.get('FEDNOW_ROUTING_NUMBER'),
    baseUrl: (ctx.config.baseUrl ?? 'https://fednow.frbservices.org') as string,
    creditTransferPath: typeof ctx.config.creditTransferPath === 'string' ? ctx.config.creditTransferPath : undefined,
    returnPath: typeof ctx.config.returnPath === 'string' ? ctx.config.returnPath : undefined,
    statusRequestPath: typeof ctx.config.statusRequestPath === 'string' ? ctx.config.statusRequestPath : undefined,
  };

  const client = new FedNowPaymentClient(config);

  ctx.bindCapability('payment', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'pay' }));
  ctx.bindCapability('refund', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'refund' }));
  ctx.bindCapability('inquiry', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'inquiry' }));
  ctx.bindCapability('liquidity', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'liquidity' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}