/**
 * Open Banking Payment Connector Client
 * 
 * Handles Open Banking Payment Initiation (PISP) with cryptographic consent tokens.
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
import { ConnectorNotConfiguredError } from '../types.js';
import { RailRequestError, railGetJson, railPostForm, railPostJson, type RailTransportOptions } from '../shared/rail-transport.js';
import { connectorCredentials } from '@zavorth/config/credentials';

interface OpenBankingConfig {
  clientId?: string;
  clientSecret?: string;
  certificate?: string;
  privateKey?: string;
  keyId?: string;
  baseUrl?: string;
  tokenPath?: string;
  consentPath?: string;
  paymentsPath?: string;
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

interface ConsentPayload {
  redirectUrl?: string;
  [key: string]: unknown;
}

interface InitIntentPayload {
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  description?: string;
  consentId?: string;
  merchantPixKey?: string;
  redirectUrl?: string;
  authorizationUrl?: string;
  [key: string]: unknown;
}

interface ConsentCreationResult {
  consentId: string;
  authorizationUrl: string;
  status: string;
  expiresAt: string;
}

interface OpenBankingIntentResult {
  intentId: string;
  status: string;
  amount: number;
  currency: string;
  merchant: string;
  connectorId: string;
  mode: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
  consentId: string;
  authorizationUrl: string;
  paymentId: string;
}

interface StoredIntent {
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  description: string;
  consentId?: string;
  authorizationUrl?: string;
  createdAt: string;
  expiresAt: string;
  receiptId: string;
}

interface StoredExecution {
  executionId: string;
  intentId: string;
  amount: number;
  currency: string;
  merchant: string;
  mode: string;
  executedAt: string;
  ledgerEntryId: string;
  receipt: string;
  refunded: boolean;
}

export class OpenBankingPaymentClient {
  private config: OpenBankingConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };
  private intents = new Map<string, StoredIntent>();
  private executions = new Map<string, StoredExecution>();
  private tokenCache: { value: string; expiresAt: number } | null = null;

  constructor(config: OpenBankingConfig) {
    this.config = config;
  }

  get id(): string { return 'openbanking-payment'; }
  get name(): string { return 'Open Banking Payment (PISP)'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'consent', 'webhook'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'payment', description: 'Process Open Banking payments via PISP' },
      { type: 'consent', description: 'Manage payment consent flows' },
      { type: 'webhook', description: 'Supports Open Banking webhooks' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['OPEN_BANKING_CLIENT_ID', 'OPEN_BANKING_CLIENT_SECRET']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'openbanking-payment',
      name: 'Open Banking Payment (PISP)',
      version: '1.0.0',
      description: 'Connects to Open Banking Payment Initiation Services (PISP) with cryptographic consent tokens.',
      category: 'payment',
      tags: ['payment', 'openbanking', 'pisp', 'brazil', 'consent'],
      author: 'Zavorth Team',
      homepage: 'https://openbankingbrasil.org.br',
      documentation: 'https://openbankingbrasil.github.io/areadesenvolvedor/',
      icon: 'openbanking',
      deprecated: false,
    };
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['pay', 'consent', 'webhook'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.clientId || !this.config.clientSecret) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'Open Banking credentials not configured' }], warnings: [] };
    }

    if (action.actionKind === 'pay') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency', 'merchant']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'consent') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency', 'merchant', 'redirectUrl']);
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
          result = await this.initIntent(action.payload as InitIntentPayload);
          break;
        case 'consent':
          result = await this.createConsent(action.payload as ConsentPayload);
          break;
        case 'webhook':
          result = this.handleWebhook(action.payload as { eventType?: string });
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
    if (result?.data?.paymentId) {
      const error = new ConnectorNotConfiguredError(this.id, ['payment reversal endpoint']);
      return {
        success: false,
        actionId: action.metadata?.id ?? 'unknown',
        executionId: `exec_compensate_${Date.now()}`,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        error: error.message,
        errorCode: error.code,
        data: { paymentId: result.data.paymentId },
      };
    }
    return {
      success: true,
      actionId: action.metadata?.id ?? 'unknown',
      executionId: `exec_compensate_${Date.now()}`,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: 0,
      data: { message: 'No compensation required for Open Banking' },
    };
  }

  async healthCheck(): Promise<ConnectorHealth> {
    try {
      if (!this.config.clientId || !this.config.clientSecret) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'Open Banking credentials not configured' };
        return this._health;
      }

      // A live token exchange proves credentials and connectivity together.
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
      id: 'openbanking-payment',
      name: 'Open Banking Payment (PISP)',
      version: '1.0.0',
      description: 'Connects to Open Banking Payment Initiation Services (PISP) with cryptographic consent tokens.',
      category: 'payment',
      tags: ['payment', 'openbanking', 'pisp', 'brazil', 'consent'],
      author: 'Zavorth Team',
      homepage: 'https://openbankingbrasil.org.br',
      documentation: 'https://openbankingbrasil.github.io/areadesenvolvedor/',
      icon: 'openbanking',
      deprecated: false,
    };
  }

  private missingCredentials(): string[] {
    const missing: string[] = [];
    if (!this.config.clientId) missing.push('OPEN_BANKING_CLIENT_ID');
    if (!this.config.clientSecret) missing.push('OPEN_BANKING_CLIENT_SECRET');
    return missing;
  }

  private baseUrl(): string {
    return (this.config.baseUrl ?? 'https://api.openbankingbrasil.org.br').replace(/\/+$/, '');
  }

  private transport(): RailTransportOptions {
    return { certificate: this.config.certificate, privateKey: this.config.privateKey };
  }

  private async getAccessToken(): Promise<string> {
    if (this.tokenCache && this.tokenCache.expiresAt > Date.now() + 30000) {
      return this.tokenCache.value;
    }

    const tokenResponse = await railPostForm(
      `${this.baseUrl()}${this.config.tokenPath ?? '/token'}`,
      {
        grant_type: 'client_credentials',
        client_id: this.config.clientId ?? '',
        client_secret: this.config.clientSecret ?? '',
        scope: 'payments',
      },
      {},
      this.transport(),
    );

    const accessToken = typeof tokenResponse.access_token === 'string' ? tokenResponse.access_token : '';
    if (!accessToken) {
      throw new RailRequestError('Open Banking token response missing access_token');
    }

    const expiresInMs = typeof tokenResponse.expires_in === 'number' ? tokenResponse.expires_in * 1000 : 300000;
    this.tokenCache = { value: accessToken, expiresAt: Date.now() + expiresInMs };
    return accessToken;
  }

  private async createConsent(payload: ConsentPayload): Promise<ConsentCreationResult> {
    const accessToken = await this.getAccessToken();
    const response = await railPostJson(
      `${this.baseUrl()}${this.config.consentPath ?? '/consents'}`,
      {
        data: {
          permissions: ['payments'],
          expirationDateTime: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          debtorAccount: {},
          creditorAccount: {},
        },
      },
      { Authorization: `Bearer ${accessToken}` },
      this.transport(),
    );

    const data = (response.data ?? response) as Record<string, any>;
    const consentId = typeof data.consentId === 'string' ? data.consentId : '';
    if (!consentId) {
      throw new RailRequestError('Open Banking consent response missing consentId');
    }

    const authorizationUrl =
      (typeof data.authorizationUrl === 'string' && data.authorizationUrl) ||
      (typeof data.AuthorizationServer?.redirectAuthenticationURL === 'string' ? data.AuthorizationServer.redirectAuthenticationURL : '') ||
      `${this.baseUrl()}/consent/${encodeURIComponent(consentId)}/authorize?redirect_uri=${encodeURIComponent(payload.redirectUrl ?? '')}`;

    return {
      consentId,
      authorizationUrl,
      status: 'awaiting_authorization',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    };
  }

  async initIntent(payload: InitIntentPayload): Promise<OpenBankingIntentResult> {
    const accessToken = await this.getAccessToken();
    const consentId =
      typeof payload.consentId === 'string' && payload.consentId
        ? payload.consentId
        : (await this.createConsent(payload)).consentId;

    const response = await railPostJson(
      `${this.baseUrl()}${this.config.paymentsPath ?? '/payments/pix'}`,
      {
        data: {
          consentId,
          pix: {
            valor: Number(payload.amount).toFixed(2),
            chave: payload.merchantPixKey ?? payload.merchant,
            ...(payload.description ? { infoAdicional: payload.description } : {}),
          },
        },
      },
      { Authorization: `Bearer ${accessToken}` },
      this.transport(),
    );

    const data = (response.data ?? response) as Record<string, any>;
    const paymentId = typeof data.paymentId === 'string' ? data.paymentId : typeof data.paymentConsentId === 'string' ? data.paymentConsentId : '';
    if (!paymentId) {
      throw new RailRequestError('Open Banking payment response missing paymentId');
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const receiptId = `rcpt-ob-intent-${createHash('sha256').update(`${payload.intentId}:${paymentId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;
    const authorizationUrl =
      typeof payload.authorizationUrl === 'string' && payload.authorizationUrl ? payload.authorizationUrl : '';

    const stored: StoredIntent = {
      intentId: payload.intentId,
      amount: payload.amount,
      currency: (typeof payload.currency === 'string' ? payload.currency : '').toUpperCase(),
      merchant: payload.merchant,
      description: payload.description ?? '',
      consentId,
      authorizationUrl,
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
    this.intents.set(payload.intentId, stored);

    return {
      intentId: payload.intentId,
      status: 'initiated',
      amount: payload.amount,
      currency: (typeof payload.currency === 'string' ? payload.currency : '').toUpperCase(),
      merchant: payload.merchant,
      connectorId: this.id,
      mode: 'live',
      createdAt: stored.createdAt,
      expiresAt,
      receiptId,
      consentId,
      authorizationUrl,
      paymentId,
    };
  }

  async getPaymentStatus(paymentId: string): Promise<{ paymentId: string; status: string; raw: Record<string, any> }> {
    const accessToken = await this.getAccessToken();
    const response = await railGetJson(
      `${this.baseUrl()}${this.config.paymentsPath ?? '/payments/pix'}/${encodeURIComponent(paymentId)}`,
      { Authorization: `Bearer ${accessToken}` },
      this.transport(),
    );
    const data = (response.data ?? response) as Record<string, any>;
    return {
      paymentId,
      status: typeof data.status === 'string' ? data.status : 'UNKNOWN',
      raw: data,
    };
  }

  handleWebhook(payload: { eventType?: string }): { reconciled: boolean; eventType: string } {
    return { reconciled: true, eventType: payload.eventType || 'unknown' };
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
    return `exec_${createHash('sha256').update(`openbanking-payment:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config: OpenBankingConfig = {
    clientId: connectorCredentials.get('OPEN_BANKING_CLIENT_ID') ?? connectorCredentials.get('OPEN_BANKING_KEY'),
    clientSecret: connectorCredentials.get('OPEN_BANKING_CLIENT_SECRET'),
    certificate: connectorCredentials.get('OPEN_BANKING_CERTIFICATE'),
    privateKey: connectorCredentials.get('OPEN_BANKING_PRIVATE_KEY'),
    keyId: connectorCredentials.get('OPEN_BANKING_KEY_ID'),
    baseUrl: (ctx.config.baseUrl ?? 'https://api.openbankingbrasil.org.br') as string,
    tokenPath: typeof ctx.config.tokenPath === 'string' ? ctx.config.tokenPath : undefined,
    consentPath: typeof ctx.config.consentPath === 'string' ? ctx.config.consentPath : undefined,
    paymentsPath: typeof ctx.config.paymentsPath === 'string' ? ctx.config.paymentsPath : undefined,
  };

  const client = new OpenBankingPaymentClient(config);

  ctx.bindCapability('payment', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'pay' }));
  ctx.bindCapability('consent', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'consent' }));
  ctx.bindCapability('webhook', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'webhook' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}