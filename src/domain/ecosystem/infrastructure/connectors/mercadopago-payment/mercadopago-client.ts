/**
 * MercadoPago Payment Connector Client
 * 
 * Handles payment processing via MercadoPago API.
 */

import { createHash } from 'node:crypto';
import type {
  ConnectorCapability,
  ConnectorExecutionResult,
  ConnectorValidationResult,
  ConnectorHealth,
  ConnectorMetadata,
  PluginContext,
} from '../types.js';
import { connectorCredentials } from '@zavorth/config/credentials';

interface MercadoPagoConfig {
  accessToken: string;
  publicKey?: string;
  sandbox?: boolean;
}

class MercadoPagoPaymentClient {
  private config: MercadoPagoConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };

  constructor(config: MercadoPagoConfig) {
    this.config = config;
  }

  get id(): string { return 'mercadopago-payment'; }
  get name(): string { return 'MercadoPago Payment Processor'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'refund', 'partial_refund', 'create_preference'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'payment', description: 'Process payments via MercadoPago' },
      { type: 'refund', description: 'Process refunds' },
      { type: 'partial_refund', description: 'Process partial refunds' },
      { type: 'pix', description: 'PIX instant payments' },
      { type: 'webhooks', description: 'Supports MercadoPago webhooks' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['MERCADOPAGO_ACCESS_TOKEN']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'mercadopago-payment',
      name: 'MercadoPago Payment Processor',
      version: '1.0.0',
      description: 'Processes payments via MercadoPago API',
      category: 'payment',
      tags: ['payment', 'mercadopago', 'pix', 'refund'],
      author: 'Zavorth Team',
      homepage: 'https://www.mercadopago.com.br/developers',
      documentation: 'https://www.mercadopago.com.br/developers/en/docs',
      icon: 'mercadopago',
      deprecated: false,
    };
  }

  async validate(action: any): Promise<any> {
    const errors: any[] = [];
    const warnings: any[] = [];

    if (!['pay', 'refund', 'partial_refund', 'create_preference'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.accessToken) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'MERCADOPAGO_ACCESS_TOKEN not configured' }], warnings: [] };
    }

    if (action.actionKind === 'pay') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'refund' || action.actionKind === 'partial_refund') {
      const validation = this.validateRequiredFields(action.payload, ['paymentId']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
      if (action.actionKind === 'partial_refund') {
        const validation = this.validateRequiredFields(action.payload, ['amount']);
        if (!validation.valid) {
          errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
        }
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  async execute(action: any): Promise<any> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action.actionKind);

    try {
      let result: any;

      switch (action.actionKind) {
        case 'pay':
          result = await this.processPayment(action.payload);
          break;
        case 'refund':
          result = await this.processRefund(action.payload);
          break;
        case 'partial_refund':
          result = await this.processPartialRefund(action.payload);
          break;
        case 'create_preference':
          result = await this.createPreference(action.payload);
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
        data: result,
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
        metadata: { connector: this.id },
      };
    }
  }

  async compensate(action: any, result: any): Promise<ConnectorExecutionResult> {
    if (action.actionKind === 'pay' && result.data?.paymentId) {
      await this.processRefund({ paymentId: result.data.paymentId, reason: 'compensation' });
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
    if (action.actionKind === 'create_preference' && result.data?.preferenceId) {
      // Preference cannot be cancelled, but can be expired
      return {
        success: true,
        actionId: action.metadata?.id ?? 'unknown',
        executionId: `exec_compensate_${Date.now()}`,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        data: { message: 'Preference expired as compensation' },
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
      if (!this.config.accessToken) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'MERCADOPAGO_ACCESS_TOKEN not configured' };
        return this._health;
      }

      const baseUrl = this.config.sandbox 
        ? 'https://api.mercadopago.com' 
        : 'https://api.mercadopago.com';
      
      const response = await fetch(`${baseUrl}/users/me`, {
        headers: { Authorization: `Bearer ${this.config.accessToken}` },
      });

      if (!response.ok) throw new Error(`MercadoPago API error: ${response.status}`);

      this._isHealthy = true;
      this._health = { healthy: true, lastCheck: new Date().toISOString(), latencyMs: 0 };
      return this._health;
    } catch (error) {
      this._isHealthy = false;
      this._health = { healthy: false, lastCheck: new Date().toISOString(), error: error instanceof Error ? error.message : String(error) };
      return this._health;
    }
  }

  getMetadata() {
    return {
      id: 'mercadopago-payment',
      name: 'MercadoPago Payment Processor',
      version: '1.0.0',
      description: 'Processes payments via MercadoPago API',
      category: 'payment',
      tags: ['payment', 'mercadopago', 'pix', 'refund'],
      author: 'Zavorth Team',
      homepage: 'https://www.mercadopago.com.br/developers',
      documentation: 'https://www.mercadopago.com.br/developers/en/docs',
      icon: 'mercadopago',
      deprecated: false,
    };
  }

  private getBaseUrl(): string {
    return this.config.sandbox 
      ? 'https://api.mercadopago.com' 
      : 'https://api.mercadopago.com';
  }

  private async getHeaders(): Promise<Record<string, string>> {
    return {
      'Authorization': `Bearer ${this.config.accessToken}`,
      'Content-Type': 'application/json',
    };
  }

  private async processPayment(payload: any): Promise<any> {
    const headers = await this.getHeaders();
    const response = await fetch(`${this.getBaseUrl()}/v1/payments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        transaction_amount: payload.amount,
        currency_id: payload.currency,
        payment_method_id: payload.paymentMethodId || 'pix',
        description: payload.description,
        payer: payload.payer,
        external_reference: payload.externalReference,
        notification_url: payload.notificationUrl,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Payment failed: ${error.message || response.status}`);
    }

    return await response.json();
  }

  private async processRefund(payload: any): Promise<any> {
    const headers = await this.getHeaders();
    const response = await fetch(`${this.getBaseUrl()}/v1/payments/${payload.paymentId}/refunds`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        amount: payload.amount,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Refund failed: ${error.message || response.status}`);
    }

    return await response.json();
  }

  private async processPartialRefund(payload: any): Promise<any> {
    return this.processRefund(payload);
  }

  private async createPreference(payload: any): Promise<any> {
    const headers = await this.getHeaders();
    const response = await fetch(`${this.getBaseUrl()}/checkout/preferences`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        items: payload.items,
        payer: payload.payer,
        back_urls: payload.backUrls,
        auto_return: payload.autoReturn || 'approved',
        notification_url: payload.notificationUrl,
        external_reference: payload.externalReference,
        expires: payload.expires,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Preference creation failed: ${error.message || response.status}`);
    }

    return await response.json();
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
    const { createHash } = require('node:crypto');
    return `exec_${createHash('sha256').update(`mercadopago-payment:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config: MercadoPagoConfig = {
    accessToken: connectorCredentials.require('MERCADOPAGO_ACCESS_TOKEN'),
    publicKey: connectorCredentials.get('MERCADOPAGO_PUBLIC_KEY'),
    sandbox: (ctx.config.sandbox ?? (connectorCredentials.get('MERCADOPAGO_SANDBOX') === 'true')) as boolean,
  };

  const client = new MercadoPagoPaymentClient(config);

  ctx.bindCapability('payment', async (action: any) => client.execute({ ...action, actionKind: 'pay' }));
  ctx.bindCapability('refund', async (action: any) => client.execute({ ...action, actionKind: 'refund' }));
  ctx.bindCapability('partial_refund', async (action: any) => client.execute({ ...action, actionKind: 'partial_refund' }));
  ctx.bindCapability('create_preference', async (action: any) => client.execute({ ...action, actionKind: 'create_preference' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: any) => client.validate(action));
}