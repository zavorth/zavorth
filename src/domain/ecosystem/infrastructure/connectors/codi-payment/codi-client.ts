/**
 * CoDi Payment Connector Client
 * 
 * Handles Mexican CoDi (Cobro Digital) via Banxico.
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
import { RailRequestError, emvField, railGetJson, railGetText, railPostJson, withEmvCrc, type RailTransportOptions } from '../shared/rail-transport.js';

interface CoDiConfig {
  institutionId?: string;
  certificate?: string;
  privateKey?: string;
  clabe?: string;
  baseUrl?: string;
  chargePath?: string;
  refundPath?: string;
  statusPath?: string;
  healthPath?: string;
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

interface CoDiPayPayload {
  amount: number;
  currency: string;
  receiverClabe: string;
  merchantName?: string;
  description?: string;
  [key: string]: unknown;
}

interface CoDiCollectPayload {
  amount: number;
  currency: string;
  reference: string;
  merchantName?: string;
  [key: string]: unknown;
}

interface CoDiRefundPayload {
  transactionId: string;
  amount: number;
  [key: string]: unknown;
}

interface CoDiInquiryPayload {
  transactionId: string;
  [key: string]: unknown;
}

interface CoDiPayResult {
  transactionId: string;
  folio: string;
  status: string;
  amount: number;
  currency: string;
  receiverClabe: string;
  connectorId: string;
  mode: string;
  createdAt: string;
  qrCode: string;
  reference: string;
}

interface CoDiCollectStored {
  collectRequestId: string;
  amount: number;
  currency: string;
  reference: string;
  merchantName?: string;
  qrCode: string;
  qrCodeBase64: string;
  createdAt: string;
  expiresAt: string;
  status: string;
}

interface CoDiCollectResult {
  collectRequestId: string;
  localCollectRequestId: string;
  status: string;
  amount: number;
  currency: string;
  reference: string;
  merchantName?: string;
  connectorId: string;
  mode: string;
  createdAt: string;
  expiresAt: string;
  qrCode: string;
  qrCodeRaw: string;
}

interface CoDiRefundResult {
  refunded: boolean;
  status: string;
  transactionId: string;
  refundId: string;
}

interface CoDiInquiryResult {
  transactionId: string;
  found: boolean;
  status: string;
  amount: number;
  currency: string;
}

interface CoDiTransaction {
  transactionId: string;
  amount: number;
  currency: string;
  clabe: string;
  status: string;
  createdAt: string;
  qrCode?: string;
  reference?: string;
}

class CoDiPaymentClient {
  private config: CoDiConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };
  private transactions = new Map<string, CoDiTransaction>();
  private collectRequests = new Map<string, CoDiCollectStored>();

  constructor(config: CoDiConfig) {
    this.config = config;
  }

  get id(): string { return 'codi-payment'; }
  get name(): string { return 'CoDi Digital Collection (Banxico)'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'collect', 'refund', 'inquiry'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'payment', description: 'Process CoDi payments via Banxico' },
      { type: 'collect', description: 'Create CoDi collection requests with QR codes' },
      { type: 'refund', description: 'Process CoDi refunds' },
      { type: 'inquiry', description: 'Query transaction status' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['CODI_INSTITUTION_ID', 'CODI_CERTIFICATE', 'CODI_PRIVATE_KEY', 'CODI_CLABE']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'codi-payment',
      name: 'CoDi Digital Collection (Banxico)',
      version: '1.0.0',
      description: 'Mexican CoDi (Cobro Digital) via Banco de México with QR codes, instant settlement, and interoperability with SPEI.',
      category: 'payment',
      tags: ['payment', 'codi', 'banxico', 'mexico', 'qr_code', 'spei'],
      author: 'Zavorth Team',
      homepage: 'https://www.banxico.org.mx',
      documentation: 'https://www.banxico.org.mx/codi',
      icon: 'codi',
      deprecated: false,
    };
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['pay', 'collect', 'refund', 'inquiry'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.institutionId || !this.config.certificate || !this.config.privateKey || !this.config.clabe) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'CoDi credentials not configured' }], warnings: [] };
    }

    if (action.actionKind === 'pay') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency', 'receiverClabe']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
      const amount = Number(action.payload.amount);
      if (amount <= 0) {
        errors.push({ field: 'payload', code: 'INVALID_AMOUNT', message: 'Amount must be positive' });
      }
      if (amount > 8000) {
        warnings.push({ field: 'payload', code: 'HIGH_VALUE', message: 'Amount exceeds typical CoDi limit of MXN 8,000' });
      }
      if (!this.isValidCLABE(String(action.payload.receiverClabe ?? ''))) {
        errors.push({ field: 'payload', code: 'INVALID_CLABE', message: 'Invalid receiver CLABE format' });
      }
    }

    if (action.actionKind === 'collect') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency', 'reference']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
      const collectAmount = Number(action.payload.amount);
      if (collectAmount <= 0) {
        errors.push({ field: 'payload', code: 'INVALID_AMOUNT', message: 'Amount must be positive' });
      }
    }

    if (action.actionKind === 'refund') {
      const validation = this.validateRequiredFields(action.payload, ['transactionId', 'amount']);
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
          result = await this.initPayment(action.payload as CoDiPayPayload);
          break;
        case 'collect':
          result = await this.createCollectRequest(action.payload as CoDiCollectPayload);
          break;
        case 'refund':
          result = await this.processRefund(action.payload as CoDiRefundPayload);
          break;
        case 'inquiry':
          result = await this.queryTransaction(action.payload as CoDiInquiryPayload);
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
      await this.processRefund({ transactionId: result.data.transactionId as string, amount: action.payload.amount as number });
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
    if (action.actionKind === 'collect' && result.data?.collectRequestId) {
      const error = new ConnectorNotConfiguredError(this.id, ['collect cancellation endpoint']);
      return {
        success: false,
        actionId: action.metadata?.id ?? 'unknown',
        executionId: `exec_compensate_${Date.now()}`,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        error: error.message,
        errorCode: error.code,
        data: { collectRequestId: result.data.collectRequestId },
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
      if (!this.config.institutionId || !this.config.certificate || !this.config.privateKey || !this.config.clabe) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'CoDi credentials not configured' };
        return this._health;
      }

      // Validate CLABE format
      if (!this.isValidCLABE(this.config.clabe)) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'Invalid CLABE format' };
        return this._health;
      }

      const startedAt = Date.now();
      await railGetText(`${this.requireBaseUrl()}${this.config.healthPath ?? '/health'}`, {}, this.transport());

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
      id: 'codi-payment',
      name: 'CoDi Digital Collection (Banxico)',
      version: '1.0.0',
      description: 'Mexican CoDi (Cobro Digital) via Banco de México with QR codes, instant settlement, and interoperability with SPEI.',
      category: 'payment',
      tags: ['payment', 'codi', 'banxico', 'mexico', 'qr_code', 'spei'],
      author: 'Zavorth Team',
      homepage: 'https://www.banxico.org.mx',
      documentation: 'https://www.banxico.org.mx/codi',
      icon: 'codi',
      deprecated: false,
    };
  }

  private missingCredentials(): string[] {
    const missing: string[] = [];
    if (!this.config.institutionId) missing.push('CODI_INSTITUTION_ID');
    if (!this.config.certificate) missing.push('CODI_CERTIFICATE');
    if (!this.config.privateKey) missing.push('CODI_PRIVATE_KEY');
    if (!this.config.clabe) missing.push('CODI_CLABE');
    return missing;
  }

  private baseUrl(): string {
    return (this.config.baseUrl ?? '').replace(/\/+$/, '');
  }

  private requireBaseUrl(): string {
    const base = this.baseUrl();
    if (!base) {
      throw new ConnectorNotConfiguredError(this.id, ['CoDi endpoint (baseUrl)']);
    }
    return base;
  }

  private transport(): RailTransportOptions {
    return { certificate: this.config.certificate, privateKey: this.config.privateKey };
  }

  private buildCodiQr(accountClabe: string, referenceId: string, amount: number, merchantName: string): string {
    const merchantAccount = `${emvField('00', 'co.codi.banxico')}${emvField('01', accountClabe)}`;
    const payload =
      emvField('00', '01') +
      emvField('26', merchantAccount) +
      emvField('52', '5411') +
      emvField('53', '484') +
      emvField('54', amount.toFixed(2)) +
      emvField('58', 'MX') +
      emvField('59', (merchantName || 'Zavorth').slice(0, 25)) +
      emvField('60', 'MEXICO') +
      emvField('62', emvField('05', referenceId));
    return withEmvCrc(payload);
  }

  private async submitCharge(input: {
    transactionId: string;
    reference: string;
    clabe: string;
    amount: number;
    currency: string;
  }): Promise<{ folio: string; status: string }> {
    const response = await railPostJson(
      `${this.requireBaseUrl()}${this.config.chargePath ?? '/codi/charge'}`,
      {
        transactionId: input.transactionId,
        reference: input.reference,
        institutionId: this.config.institutionId,
        clabe: input.clabe,
        amount: input.amount.toFixed(2),
        currency: input.currency,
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

  private isSettledStatus(status: string): boolean {
    return ['SETTLED', 'COMPLETED', 'PAID', 'ACCEPTED', 'SUCCESS'].includes(status.toUpperCase());
  }

  async initPayment(payload: CoDiPayPayload): Promise<CoDiPayResult> {
    const transactionId = `COD${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const reference = `REF${randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
    const qrCode = this.buildCodiQr(payload.receiverClabe, transactionId, payload.amount, payload.merchantName || 'Zavorth');

    const charge = await this.submitCharge({
      transactionId,
      reference,
      clabe: payload.receiverClabe,
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
    });

    this.transactions.set(transactionId, {
      transactionId,
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      clabe: payload.receiverClabe,
      status: charge.status,
      createdAt: new Date().toISOString(),
      qrCode,
      reference,
    });

    return {
      transactionId,
      folio: charge.folio,
      status: 'initiated',
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      receiverClabe: payload.receiverClabe,
      connectorId: this.id,
      mode: 'live',
      createdAt: new Date().toISOString(),
      qrCode: Buffer.from(qrCode).toString('base64'),
      reference,
    };
  }

  async createCollectRequest(payload: CoDiCollectPayload): Promise<CoDiCollectResult> {
    const localCollectRequestId = `COL${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const qrCode = this.buildCodiQr(this.config.clabe ?? '', localCollectRequestId, payload.amount, payload.merchantName || 'Zavorth');
    const qrCodeBase64 = Buffer.from(qrCode).toString('base64');

    const charge = await this.submitCharge({
      transactionId: localCollectRequestId,
      reference: payload.reference,
      clabe: this.config.clabe ?? '',
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
    });

    const stored: CoDiCollectStored = {
      collectRequestId: charge.folio,
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      reference: payload.reference,
      merchantName: payload.merchantName,
      qrCode,
      qrCodeBase64,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      status: 'pending',
    };
    this.collectRequests.set(charge.folio, stored);
    this.collectRequests.set(localCollectRequestId, stored);

    return {
      collectRequestId: charge.folio,
      localCollectRequestId,
      status: 'initiated',
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      reference: payload.reference,
      merchantName: payload.merchantName,
      connectorId: this.id,
      mode: 'live',
      createdAt: stored.createdAt,
      expiresAt: stored.expiresAt,
      qrCode: qrCodeBase64,
      qrCodeRaw: qrCode,
    };
  }

  async processRefund(payload: CoDiRefundPayload): Promise<CoDiRefundResult> {
    const response = await railPostJson(
      `${this.requireBaseUrl()}${this.config.refundPath ?? '/codi/refund'}`,
      {
        transactionId: payload.transactionId,
        amount: payload.amount.toFixed(2),
        currency: 'MXN',
      },
      {},
      this.transport(),
    );
    const refundId =
      (typeof response.refundId === 'string' && response.refundId) ||
      (typeof response.folio === 'string' && response.folio) ||
      (typeof response.id === 'string' && response.id) ||
      '';
    if (!refundId) {
      throw new RailRequestError('CoDi refund response missing refund identifier');
    }
    return {
      refunded: true,
      status: 'refunded',
      transactionId: payload.transactionId,
      refundId,
    };
  }

  async queryTransaction(payload: CoDiInquiryPayload): Promise<CoDiInquiryResult> {
    const response = await railGetJson(
      `${this.requireBaseUrl()}${this.config.statusPath ?? '/codi/charge'}/${encodeURIComponent(payload.transactionId)}`,
      {},
      this.transport(),
    );
    const status = typeof response.status === 'string' ? response.status : 'UNKNOWN';
    const local = this.transactions.get(payload.transactionId);
    return {
      transactionId: payload.transactionId,
      found: status !== 'UNKNOWN' || local !== undefined,
      status: this.isSettledStatus(status) ? 'settled' : status.toLowerCase(),
      amount: local?.amount ?? 0,
      currency: local?.currency ?? 'MXN',
    };
  }

  private isValidCLABE(clabe: string): boolean {
    // CLABE format: 18 digits (3 bank + 3 plaza + 11 account + 1 check digit)
    const clabeRegex = /^\d{18}$/;
    if (!clabeRegex.test(clabe)) return false;

    // Validate check digit (mod 10 algorithm)
    const weights = [3, 7, 1, 3, 7, 1, 3, 7, 1, 3, 7, 1, 3, 7, 1, 3, 7];
    let sum = 0;
    for (let i = 0; i < 17; i++) {
      sum += parseInt(clabe[i], 10) * weights[i];
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    return checkDigit === parseInt(clabe[17], 10);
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
    return `exec_${createHash('sha256').update(`codi-payment:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config = {
    institutionId: connectorCredentials.get('CODI_INSTITUTION_ID'),
    certificate: connectorCredentials.get('CODI_CERTIFICATE'),
    privateKey: connectorCredentials.get('CODI_PRIVATE_KEY'),
    clabe: connectorCredentials.get('CODI_CLABE'),
    baseUrl: (ctx.config.baseUrl ?? 'https://api.banxico.org.mx/codi') as string,
    chargePath: typeof ctx.config.chargePath === 'string' ? ctx.config.chargePath : undefined,
    refundPath: typeof ctx.config.refundPath === 'string' ? ctx.config.refundPath : undefined,
    statusPath: typeof ctx.config.statusPath === 'string' ? ctx.config.statusPath : undefined,
    healthPath: typeof ctx.config.healthPath === 'string' ? ctx.config.healthPath : undefined,
  };

  const client = new CoDiPaymentClient(config);

  ctx.bindCapability('payment', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'pay' }));
  ctx.bindCapability('collect', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'collect' }));
  ctx.bindCapability('refund', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'refund' }));
  ctx.bindCapability('inquiry', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'inquiry' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}