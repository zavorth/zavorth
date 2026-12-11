/**
 * PIX Payment Connector Client
 * 
 * Handles Brazilian instant payment (PIX) via BACEN/BaaS.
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
import { emvField, railPostForm, railPostJson, withEmvCrc, type RailTransportOptions } from '../shared/rail-transport.js';

interface PixConfig {
  pixKey?: string;
  merchant?: string;
  clientId?: string;
  clientSecret?: string;
  certificate?: string;
  privateKey?: string;
  baseUrl?: string;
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

interface PixPayPayload {
  intentId: string;
  amount: number;
  currency: string;
  merchant?: string;
  description?: string;
  [key: string]: unknown;
}

interface PixRefundPayload {
  txid: string;
  amount?: number;
  [key: string]: unknown;
}

interface PixWebhookPayload {
  pix?: Array<{ txid?: string; valor?: string }>;
  [key: string]: unknown;
}

interface PixStoredIntent {
  intentId: string;
  amount: number;
  currency: string;
  merchant?: string;
  txid: string;
  emvQrCode: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
}

interface PixIntentResult {
  intentId: string;
  status: string;
  amount: number;
  currency: string;
  merchant?: string;
  connectorId: string;
  mode: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
  txid: string;
  emvQrCode: string;
}

interface PixRefundResult {
  reconciled: boolean;
  status: string;
  txid: string;
  refundId?: string;
}

class PixPaymentClient {
  private config: PixConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };
  private intents = new Map<string, PixStoredIntent>();
  private tokenCache: { value: string; expiresAt: number } | null = null;

  constructor(config: PixConfig) {
    this.config = config;
  }

  get id(): string { return 'pix-payment'; }
  get name(): string { return 'PIX Instant Payment (BACEN)'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'refund', 'webhook'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'payment', description: 'Process PIX payments via BACEN' },
      { type: 'refund', description: 'Process PIX refunds (MED)' },
      { type: 'webhook', description: 'Supports BACEN webhooks' },
      { type: 'emv_qrcode', description: 'Generates EMV QR Code payload' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['PIX_API_KEY']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'pix-payment',
      name: 'PIX Instant Payment (BACEN)',
      version: '1.0.0',
      description: 'Brazilian Central Bank PIX payment rails with dynamic EMV QR Code payload, txid tracking, single-roundtrip reconciliation, and zero vendor lock-in.',
      category: 'payment',
      tags: ['payment', 'pix', 'bacen', 'brasil', 'qr_code'],
      author: 'Zavorth Team',
      homepage: 'https://www.bcb.gov.br/estabilidadefinanceira/pix',
      documentation: 'https://www.bcb.gov.br/estabilidadefinanceira/pix',
      icon: 'pix',
      deprecated: false,
    };
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['pay', 'refund', 'webhook'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.pixKey) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'PIX_API_KEY not configured' }], warnings: [] };
    }

    if (action.actionKind === 'pay') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'refund') {
      const validation = this.validateRequiredFields(action.payload, ['txid']);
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
      if (action.actionKind !== 'webhook' && !this.config.pixKey) {
        throw new ConnectorNotConfiguredError(this.id, ['PIX_API_KEY']);
      }

      let result: unknown;

      switch (action.actionKind) {
        case 'pay':
          result = await this.initIntent(action.payload as PixPayPayload);
          break;
        case 'refund':
          result = await this.processRefund(action.payload as PixRefundPayload);
          break;
        case 'webhook':
          result = this.handleWebhook(action.payload as PixWebhookPayload);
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
    if (action.actionKind === 'pay' && result.data?.txid) {
      await this.processRefund({ txid: result.data.txid });
      return {
        success: true,
        actionId: action.metadata?.id ?? 'unknown',
        executionId: `exec_compensate_${Date.now()}`,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        data: { message: 'MED processed as compensation' },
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
      if (!this.config.pixKey) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'PIX_API_KEY not configured' };
        return this._health;
      }

      // Test PIX key format
      if (!this.isValidPixKey(this.config.pixKey)) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'Invalid PIX key format' };
        return this._health;
      }

      const startedAt = Date.now();
      await this.getAccessToken();

      this._isHealthy = true;
      this._health = { healthy: true, lastCheck: new Date().toISOString(), latencyMs: Date.now() - startedAt };
      return this._health;
    } catch (error) {
      this._isHealthy = false;
      this._health = { healthy: false, lastCheck: new Date().toISOString(), error: error instanceof Error ? error.message : String(error) };
      return this._health;
    }
  }

  getMetadata() {
    return {
      id: 'pix-payment',
      name: 'PIX Instant Payment (BACEN)',
      version: '1.0.0',
      description: 'Brazilian Central Bank PIX payment rails with dynamic EMV QR Code payload, txid tracking, single-roundtrip reconciliation, and zero vendor lock-in.',
      category: 'payment',
      tags: ['payment', 'pix', 'bacen', 'brasil', 'qr_code'],
      author: 'Zavorth Team',
      homepage: 'https://www.bcb.gov.br/estabilidadefinanceira/pix',
      documentation: 'https://www.bcb.gov.br/estabilidadefinanceira/pix',
      icon: 'pix',
      deprecated: false,
    };
  }

  private baseUrl(): string {
    return (this.config.baseUrl ?? '').replace(/\/+$/, '');
  }

  private requireBaseUrl(): string {
    const base = this.baseUrl();
    if (!base) {
      throw new ConnectorNotConfiguredError(this.id, ['Pix PSP endpoint (baseUrl)']);
    }
    return base;
  }

  private transport(): RailTransportOptions {
    return { certificate: this.config.certificate, privateKey: this.config.privateKey };
  }

  private async getAccessToken(): Promise<string> {
    if (this.tokenCache && this.tokenCache.expiresAt > Date.now() + 30000) {
      return this.tokenCache.value;
    }
    const basic = Buffer.from(`${this.config.clientId ?? ''}:${this.config.clientSecret ?? ''}`).toString('base64');
    const tokenResponse = await railPostForm(
      `${this.requireBaseUrl()}/oauth/token`,
      { grant_type: 'client_credentials', scope: 'cob.write cob.read pix.write pix.read' },
      { Authorization: `Basic ${basic}` },
      this.transport(),
    );
    const accessToken = typeof tokenResponse.access_token === 'string' ? tokenResponse.access_token : '';
    if (!accessToken) {
      throw new Error('Pix PSP token response missing access_token');
    }
    const expiresInMs = typeof tokenResponse.expires_in === 'number' ? tokenResponse.expires_in * 1000 : 300000;
    this.tokenCache = { value: accessToken, expiresAt: Date.now() + expiresInMs };
    return accessToken;
  }

  private buildPixQrCode(txid: string, amount: number, merchant: string): string {
    const merchantAccount = `${emvField('00', 'br.gov.bcb.pix')}${emvField('01', this.config.pixKey ?? '')}`;
    const payload =
      emvField('00', '01') +
      emvField('26', merchantAccount) +
      emvField('52', '5411') +
      emvField('53', '986') +
      emvField('54', amount.toFixed(2)) +
      emvField('58', 'BR') +
      emvField('59', merchant.slice(0, 25)) +
      emvField('60', 'SAO PAULO') +
      emvField('62', emvField('05', txid));
    return withEmvCrc(payload);
  }

  private async createCharge(txid: string, amount: number, description: string): Promise<{ qrCode: string; status: string }> {
    const accessToken = await this.getAccessToken();
    const response = await railPostJson(
      `${this.requireBaseUrl()}/v2/cob/${encodeURIComponent(txid)}`,
      {
        calendario: { expiracao: 1800 },
        valor: { original: amount.toFixed(2) },
        chave: this.config.pixKey,
        solicitacaoOperador: description,
      },
      { Authorization: `Bearer ${accessToken}` },
      this.transport(),
    );
    const qrCode = typeof response.qrcode === 'string' ? response.qrcode : typeof response.qrCode === 'string' ? response.qrCode : '';
    return { qrCode, status: typeof response.status === 'string' ? response.status : 'ATIVA' };
  }

  async initIntent(payload: PixPayPayload): Promise<PixIntentResult> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
    const txid = `ZAV${randomUUID().replace(/-/g, '').slice(0, 25).toUpperCase()}`;
    const receiptId = `rcpt-pix-intent-${createHash('sha256').update(`${payload.intentId}:${txid}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    const charge = await this.createCharge(txid, payload.amount, payload.description || 'PIX payment');
    const emvQrCode = charge.qrCode || this.buildPixQrCode(txid, payload.amount, payload.merchant || 'Zavorth');

    const stored: PixStoredIntent = {
      intentId: payload.intentId,
      amount: payload.amount,
      currency: 'BRL',
      merchant: payload.merchant,
      txid,
      emvQrCode,
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
    this.intents.set(payload.intentId, stored);

    return {
      intentId: payload.intentId,
      status: 'initiated',
      amount: payload.amount,
      currency: 'BRL',
      merchant: payload.merchant,
      connectorId: this.id,
      mode: 'live',
      createdAt: stored.createdAt,
      expiresAt,
      receiptId,
      txid,
      emvQrCode,
    };
  }

  async processRefund(payload: PixRefundPayload): Promise<PixRefundResult> {
    const accessToken = await this.getAccessToken();
    const response = await railPostJson(
      `${this.requireBaseUrl()}/v2/cob/${encodeURIComponent(payload.txid)}/refund`,
      payload.amount !== undefined ? { amount: payload.amount.toFixed(2) } : {},
      { Authorization: `Bearer ${accessToken}` },
      this.transport(),
    );
    const refundId =
      (typeof response.refundId === 'string' && response.refundId) ||
      (typeof response.id === 'string' && response.id) ||
      undefined;
    return {
      reconciled: true,
      status: 'refunded',
      txid: payload.txid,
      refundId,
    };
  }

  handleWebhook(payload: PixWebhookPayload): { reconciled: boolean; count: number } {
    const count = payload.pix?.length || 0;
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

  private isValidPixKey(key: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const cpfRegex = /^\d{11}$/;
    const cnpjRegex = /^\d{14}$/;
    const phoneRegex = /^\+?\d{10,15}$/;
    const evpRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    
    return emailRegex.test(key) || cpfRegex.test(key) || cnpjRegex.test(key) || phoneRegex.test(key) || evpRegex.test(key);
  }

  private generateExecutionId(actionKind: string): string {
    return `exec_${createHash('sha256').update(`pix-payment:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config: PixConfig = {
    pixKey: connectorCredentials.get('PIX_API_KEY') ?? connectorCredentials.get('PIX_KEY'),
    merchant: (ctx.config.merchant ?? 'Zavorth Operator') as string,
    clientId: connectorCredentials.get('PIX_CLIENT_ID'),
    clientSecret: connectorCredentials.get('PIX_CLIENT_SECRET'),
    certificate: connectorCredentials.get('PIX_CERTIFICATE'),
    privateKey: connectorCredentials.get('PIX_PRIVATE_KEY'),
    baseUrl: typeof ctx.config.baseUrl === 'string' ? ctx.config.baseUrl : undefined,
  };

  const client = new PixPaymentClient(config);

  ctx.bindCapability('payment', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'pay' }));
  ctx.bindCapability('refund', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'refund' }));
  ctx.bindCapability('webhook', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'webhook' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}