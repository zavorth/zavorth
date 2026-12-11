/**
 * UPI Payment Connector Client
 * 
 * Handles Indian UPI (Unified Payments Interface) via NPCI.
 */

import { createHash, createHmac, randomUUID } from 'node:crypto';
import type {
  ConnectorCapability,
  ConnectorExecutionResult,
  ConnectorValidationResult,
  ConnectorHealth,
  ConnectorMetadata,
  PluginContext,
} from '../types.js';
import { ConnectorNotConfiguredError } from '../types.js';
import { RailRequestError, railGetJson, railGetText, railPostJson } from '../shared/rail-transport.js';
import { connectorCredentials } from '@zavorth/config/credentials';

interface UPIConfig {
  merchantId?: string;
  merchantKey?: string;
  vpa?: string;
  baseUrl?: string;
  payPath?: string;
  refundPath?: string;
  collectPath?: string;
  statusPath?: string;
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

interface UPIPayPayload {
  intentId: string;
  amount: number;
  currency: string;
  payerVpa: string;
  merchantName?: string;
  description?: string;
  [key: string]: unknown;
}

interface UPIRefundPayload {
  transactionId: string;
  amount?: number;
  authorizationRef?: string;
  [key: string]: unknown;
}

interface UPICollectPayload {
  intentId: string;
  amount: number;
  currency: string;
  payerVpa: string;
  merchantName?: string;
  description?: string;
  [key: string]: unknown;
}

interface UPIPayResult {
  intentId: string;
  status: string;
  gatewayStatus: string;
  gatewayTxnId: string;
  amount: number;
  currency: string;
  merchantName?: string;
  payerVpa: string;
  connectorId: string;
  mode: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
  transactionRef: string;
  qrCode: string;
  upiUrl: string;
}

interface UPIRefundResult {
  refunded: boolean;
  status: string;
  gatewayStatus: string;
  transactionId: string;
  refundId: string;
}

interface UPICollectResult {
  collectRequestId: string;
  localCollectRequestId: string;
  status: string;
  gatewayStatus: string;
  amount: number;
  currency: string;
  payerVpa: string;
  merchantName?: string;
  connectorId: string;
  mode: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
  qrCode: string;
  upiUrl: string;
}

interface UPIIntent {
  intentId: string;
  amount: number;
  currency: string;
  payerVpa?: string;
  payeeVpa: string;
  transactionRef: string;
  status: string;
  qrCode?: string;
  intentUrl?: string;
  expiresAt: string;
}

interface UPIExecution {
  executionId: string;
  intentId: string;
  amount: number;
  currency: string;
  payerVpa: string;
  payeeVpa: string;
  transactionId: string;
  status: string;
  executedAt: string;
  receiptId: string;
}

export class UPIPaymentClient {
  private config: UPIConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };
  private intents = new Map<string, UPIIntent>();
  private executions = new Map<string, UPIExecution>();

  constructor(config: UPIConfig) {
    this.config = config;
  }

  get id(): string { return 'upi-payment'; }
  get name(): string { return 'UPI Instant Payment (NPCI)'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'refund', 'collect', 'validate_vpa'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'payment', description: 'Process UPI payments via NPCI' },
      { type: 'refund', description: 'Process UPI refunds' },
      { type: 'collect', description: 'Create collect requests (pull payments)' },
      { type: 'qr_code', description: 'Generate UPI QR codes' },
      { type: 'vpa_validation', description: 'Validate VPA addresses' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['UPI_MERCHANT_ID', 'UPI_MERCHANT_KEY', 'UPI_VPA']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'upi-payment',
      name: 'UPI Instant Payment (NPCI)',
      version: '1.0.0',
      description: 'Indian Unified Payments Interface (UPI) via NPCI with VPA, QR codes, intent-based payments, and collect requests.',
      category: 'payment',
      tags: ['payment', 'upi', 'npci', 'india', 'qr_code', 'vpa'],
      author: 'Zavorth Team',
      homepage: 'https://www.npci.org.in/upi',
      documentation: 'https://www.npci.org.in/upi',
      icon: 'upi',
      deprecated: false,
    };
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['pay', 'refund', 'collect', 'validate_vpa'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.merchantId || !this.config.merchantKey || !this.config.vpa) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'UPI credentials not configured' }], warnings: [] };
    }

    if (action.actionKind === 'pay') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency', 'payerVpa']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
      if (!this.isValidVPA(String(action.payload.payerVpa ?? ''))) {
        errors.push({ field: 'payload', code: 'INVALID_VPA', message: 'Invalid payer VPA format' });
      }
    }

    if (action.actionKind === 'refund') {
      const validation = this.validateRequiredFields(action.payload, ['transactionId']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'collect') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency', 'payerVpa']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
      if (!this.isValidVPA(String(action.payload.payerVpa ?? ''))) {
        errors.push({ field: 'payload', code: 'INVALID_VPA', message: 'Invalid payer VPA format' });
      }
    }

    if (action.actionKind === 'validate_vpa') {
      const validation = this.validateRequiredFields(action.payload, ['vpa']);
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
      if (action.actionKind !== 'validate_vpa') {
        const missing = this.missingCredentials();
        if (missing.length > 0) {
          throw new ConnectorNotConfiguredError(this.id, missing);
        }
      }

      let result: unknown;

      switch (action.actionKind) {
        case 'pay':
          result = await this.initPayment(action.payload as UPIPayPayload);
          break;
        case 'refund':
          result = await this.processRefund(action.payload as UPIRefundPayload);
          break;
        case 'collect':
          result = await this.createCollectRequest(action.payload as UPICollectPayload);
          break;
        case 'validate_vpa':
          result = this.validateVPA(action.payload.vpa as string);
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
        const refund = await this.processRefund({ transactionId: result.data.transactionId, amount: action.payload?.amount as number | undefined, reason: 'compensation' });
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
      if (!this.config.merchantId || !this.config.merchantKey || !this.config.vpa) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'UPI credentials not configured' };
        return this._health;
      }

      // Validate VPA format
      if (!this.isValidVPA(this.config.vpa)) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'Invalid VPA format' };
        return this._health;
      }

      if (!this.config.baseUrl) {
        this._isHealthy = false;
        this._health = {
          healthy: false,
          lastCheck: new Date().toISOString(),
          error: new ConnectorNotConfiguredError(this.id, ['NPCI endpoint (baseUrl)']).message,
        };
        return this._health;
      }

      const startedAt = Date.now();
      await railGetText(`${this.baseUrl()}/health`, this.signedHeaders(''));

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
      id: 'upi-payment',
      name: 'UPI Instant Payment (NPCI)',
      version: '1.0.0',
      description: 'Indian Unified Payments Interface (UPI) via NPCI with VPA, QR codes, intent-based payments, and collect requests.',
      category: 'payment',
      tags: ['payment', 'upi', 'npci', 'india', 'qr_code', 'vpa'],
      author: 'Zavorth Team',
      homepage: 'https://www.npci.org.in/upi',
      documentation: 'https://www.npci.org.in/upi',
      icon: 'upi',
      deprecated: false,
    };
  }

  private baseUrl(): string {
    return (this.config.baseUrl ?? '').replace(/\/+$/, '');
  }

  private signedHeaders(body: string): Record<string, string> {
    const timestamp = new Date().toISOString();
    const signature = createHmac('sha256', this.config.merchantKey ?? '')
      .update(`${timestamp}.${body}`)
      .digest('hex');
    return {
      'X-Merchant-Id': this.config.merchantId ?? '',
      'X-Timestamp': timestamp,
      'X-Signature': signature,
    };
  }

  private async postSigned(path: string, payload: Record<string, unknown>): Promise<Record<string, any>> {
    const body = JSON.stringify(payload);
    return railPostJson(`${this.baseUrl()}${path}`, payload, this.signedHeaders(body));
  }

  async initPayment(payload: UPIPayPayload): Promise<UPIPayResult> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const transactionRef = `UPI${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;

    const amount = Number(payload.amount).toFixed(2);
    const upiUrl = `upi://pay?pa=${this.config.vpa}&pn=${encodeURIComponent(payload.merchantName || 'Zavorth Merchant')}&am=${amount}&cu=${payload.currency}&tn=${encodeURIComponent(payload.description || 'Payment')}&tr=${transactionRef}`;
    const qrCode = Buffer.from(upiUrl).toString('base64');

    const gateway = await this.postSigned(this.config.payPath ?? '/pay', {
      txnRef: transactionRef,
      intentId: payload.intentId,
      payerVpa: payload.payerVpa,
      payeeVpa: this.config.vpa,
      amount,
      currency: payload.currency,
      merchantName: payload.merchantName || 'Zavorth Merchant',
      note: payload.description || 'Payment',
    });

    const gatewayTxnId =
      (typeof gateway.txnId === 'string' && gateway.txnId) ||
      (typeof gateway.transactionId === 'string' && gateway.transactionId) ||
      '';
    if (!gatewayTxnId) {
      throw new RailRequestError('UPI gateway pay response missing txnId');
    }
    const gatewayStatus = typeof gateway.status === 'string' ? gateway.status : 'PENDING';
    const receiptId = `rcpt-upi-${createHash('sha256').update(`${payload.intentId}:${gatewayTxnId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    const stored: UPIIntent = {
      intentId: payload.intentId,
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      payerVpa: payload.payerVpa,
      payeeVpa: this.config.vpa!,
      transactionRef,
      status: gatewayStatus === 'SUCCESS' ? 'settled' : 'initiated',
      qrCode,
      intentUrl: upiUrl,
      expiresAt,
    };
    this.intents.set(payload.intentId, stored);

    return {
      intentId: payload.intentId,
      status: stored.status,
      gatewayStatus,
      gatewayTxnId,
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      merchantName: payload.merchantName,
      payerVpa: payload.payerVpa,
      connectorId: this.id,
      mode: 'live',
      createdAt: new Date().toISOString(),
      expiresAt,
      receiptId,
      transactionRef,
      qrCode,
      upiUrl,
    };
  }

  async processRefund(payload: UPIRefundPayload): Promise<UPIRefundResult> {
    const gateway = await this.postSigned(this.config.refundPath ?? '/refund', {
      txnRef: payload.transactionId,
      amount: payload.amount !== undefined ? Number(payload.amount).toFixed(2) : undefined,
      authorizationRef: payload.authorizationRef,
    });

    const gatewayStatus = typeof gateway.status === 'string' ? gateway.status : '';
    if (gatewayStatus === 'FAILURE' || gatewayStatus === 'REJECTED') {
      throw new RailRequestError(`UPI_REFUND_FAILED: gateway refund status ${gatewayStatus}`);
    }

    const refundId =
      (typeof gateway.refundId === 'string' && gateway.refundId) ||
      (typeof gateway.id === 'string' && gateway.id) ||
      `ref_${randomUUID()}`;

    return {
      refunded: true,
      status: 'refunded',
      gatewayStatus: gatewayStatus || 'ACCEPTED',
      transactionId: payload.transactionId,
      refundId,
    };
  }

  async createCollectRequest(payload: UPICollectPayload): Promise<UPICollectResult> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const collectRequestId = `COL${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;

    const amount = Number(payload.amount).toFixed(2);
    const upiUrl = `upi://pay?pa=${this.config.vpa}&pn=${encodeURIComponent(payload.merchantName || 'Zavorth Merchant')}&am=${amount}&cu=${payload.currency}&tn=${encodeURIComponent(payload.description || 'Collect Request')}`;
    const qrCode = Buffer.from(upiUrl).toString('base64');

    const gateway = await this.postSigned(this.config.collectPath ?? '/collect', {
      txnRef: collectRequestId,
      intentId: payload.intentId,
      creditVpa: payload.payerVpa,
      debitVpa: this.config.vpa,
      amount,
      currency: payload.currency,
      merchantName: payload.merchantName || 'Zavorth Merchant',
      note: payload.description || 'Collect Request',
      expiry: expiresAt,
    });

    const gatewayCollectId =
      (typeof gateway.collectId === 'string' && gateway.collectId) ||
      (typeof gateway.txnId === 'string' && gateway.txnId) ||
      '';
    if (!gatewayCollectId) {
      throw new RailRequestError('UPI gateway collect response missing collectId');
    }

    const receiptId = `rcpt-collect-${createHash('sha256').update(`${payload.intentId}:${gatewayCollectId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    return {
      collectRequestId: gatewayCollectId,
      localCollectRequestId: collectRequestId,
      status: 'initiated',
      gatewayStatus: typeof gateway.status === 'string' ? gateway.status : 'PENDING',
      amount: payload.amount,
      currency: payload.currency.toUpperCase(),
      payerVpa: payload.payerVpa,
      merchantName: payload.merchantName,
      connectorId: this.id,
      mode: 'live',
      createdAt: new Date().toISOString(),
      expiresAt,
      receiptId,
      qrCode,
      upiUrl,
    };
  }

  async queryTransaction(txnRef: string): Promise<{ txnRef: string; status: string; raw: Record<string, any> }> {
    const response = await railGetJson(
      `${this.baseUrl()}${this.config.statusPath ?? '/status'}/${encodeURIComponent(txnRef)}`,
      this.signedHeaders(''),
    );
    return {
      txnRef,
      status: typeof response.status === 'string' ? response.status : 'UNKNOWN',
      raw: response,
    };
  }

  validateVPA(vpa: string): { valid: boolean; vpa: string } {
    const isValid = this.isValidVPA(vpa);
    return { valid: isValid, vpa };
  }

  private isValidVPA(vpa: string): boolean {
    // VPA format: username@bank (e.g., user@bankname)
    const vpaRegex = /^[a-zA-Z0-9.\-_]{1,50}@[a-zA-Z]{2,20}$/;
    return vpaRegex.test(vpa);
  }

  private missingCredentials(): string[] {
    const missing: string[] = [];
    if (!this.config.merchantId) missing.push('UPI_MERCHANT_ID');
    if (!this.config.merchantKey) missing.push('UPI_MERCHANT_KEY');
    if (!this.config.vpa) missing.push('UPI_VPA');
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
    return `exec_${createHash('sha256').update(`upi-payment:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config = {
    merchantId: connectorCredentials.get('UPI_MERCHANT_ID'),
    merchantKey: connectorCredentials.get('UPI_MERCHANT_KEY'),
    vpa: connectorCredentials.get('UPI_VPA'),
    baseUrl: (ctx.config.baseUrl ?? 'https://api.npci.org.in/upi') as string,
    payPath: typeof ctx.config.payPath === 'string' ? ctx.config.payPath : undefined,
    refundPath: typeof ctx.config.refundPath === 'string' ? ctx.config.refundPath : undefined,
    collectPath: typeof ctx.config.collectPath === 'string' ? ctx.config.collectPath : undefined,
    statusPath: typeof ctx.config.statusPath === 'string' ? ctx.config.statusPath : undefined,
  };

  const client = new UPIPaymentClient(config);

  ctx.bindCapability('payment', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'pay' }));
  ctx.bindCapability('refund', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'refund' }));
  ctx.bindCapability('collect', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'collect' }));
  ctx.bindCapability('validate_vpa', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'validate_vpa' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}