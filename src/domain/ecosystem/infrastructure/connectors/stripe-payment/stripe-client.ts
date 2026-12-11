/**
 * Stripe Payment Connector Client
 * 
 * Handles payment processing via Stripe API.
 * Supports payments, refunds, and partial refunds.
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
import { ConnectorNotConfiguredError } from '../types.js';
import { RailRequestError, railGetJson, railPostForm } from '../shared/rail-transport.js';

interface StripeConfig {
  secretKey: string;
  webhookSecret?: string;
  apiVersion?: string;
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

interface StripePayPayload {
  amount: number;
  currency: string;
  paymentMethodId?: string;
  returnUrl?: string;
  metadata?: Record<string, string>;
  idempotencyKey?: string;
  [key: string]: unknown;
}

interface StripeRefundPayload {
  paymentIntentId: string;
  amount?: number;
  reason?: string;
  [key: string]: unknown;
}

interface StripePaymentIntentResult {
  paymentIntentId: string;
  clientSecret?: string;
  status: string;
  amount: number;
  currency: string;
}

interface StripeRefundResult {
  refundId: string;
  status: string;
  amount: number;
}

class StripePaymentClient {
  private config: StripeConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };

  constructor(config: StripeConfig) {
    this.config = config;
  }

  get id(): string { return 'stripe-payment'; }
  get name(): string { return 'Stripe Payment Processor'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'refund', 'partial_refund'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'payment', description: 'Process payments via Stripe' },
      { type: 'refund', description: 'Process refunds' },
      { type: 'idempotency', description: 'Supports idempotency keys' },
      { type: 'webhooks', description: 'Supports Stripe webhooks' },
      { type: '3ds', description: 'Supports 3D Secure' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['STRIPE_SECRET_KEY']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'stripe-payment',
      name: 'Stripe Payment Processor',
      version: '1.0.0',
      description: 'Processes payments, refunds, and partial refunds via Stripe API',
      category: 'payment',
      tags: ['payment', 'stripe', 'refund', 'webhook'],
      author: 'Zavorth Team',
      homepage: 'https://stripe.com/docs/api',
      documentation: 'https://stripe.com/docs/api',
      icon: 'stripe',
      deprecated: false,
    };
  }

  private getBaseUrl(): string {
    return (this.config.baseUrl ?? 'https://api.stripe.com').replace(/\/+$/, '');
  }

  private stripeHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return {
      Authorization: `Basic ${Buffer.from(`${this.config.secretKey}:`).toString('base64')}`,
      'Stripe-Version': this.config.apiVersion ?? '2024-04-10',
      ...extra,
    };
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['pay', 'refund', 'partial_refund'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.secretKey) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'STRIPE_SECRET_KEY not configured' }], warnings: [] };
    }

    if (action.actionKind === 'pay') {
      const validation = this.validateRequiredFields(action.payload, ['amount', 'currency']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'refund' || action.actionKind === 'partial_refund') {
      const validation = this.validateRequiredFields(action.payload, ['paymentIntentId']);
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

  async execute(action: ConnectorAction): Promise<ConnectorExecutionResult> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action.actionKind);

    try {
      if (!this.config.secretKey) {
        throw new ConnectorNotConfiguredError(this.id, ['STRIPE_SECRET_KEY']);
      }

      let result: unknown;

      switch (action.actionKind) {
        case 'pay':
          result = await this.processPayment(action.payload as StripePayPayload);
          break;
        case 'refund':
          result = await this.processRefund(action.payload as StripeRefundPayload);
          break;
        case 'partial_refund':
          result = await this.processPartialRefund(action.payload as StripeRefundPayload);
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
    if (action.actionKind === 'pay' && result.data?.paymentIntentId) {
      await this.processRefund({ paymentIntentId: result.data.paymentIntentId, reason: 'compensation' });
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
      if (!this.config.secretKey) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'STRIPE_SECRET_KEY not configured' };
        return this._health;
      }

      const startedAt = Date.now();
      await railGetJson(`${this.getBaseUrl()}/v1/account`, this.stripeHeaders());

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
      id: 'stripe-payment',
      name: 'Stripe Payment Processor',
      version: '1.0.0',
      description: 'Processes payments, refunds, and partial refunds via Stripe API',
      category: 'payment',
      tags: ['payment', 'stripe', 'refund', 'webhook'],
      author: 'Zavorth Team',
      homepage: 'https://stripe.com/docs/api',
      documentation: 'https://stripe.com/docs/api',
      icon: 'stripe',
      deprecated: false,
    };
  }

  private async processPayment(payload: StripePayPayload): Promise<StripePaymentIntentResult> {
    const form: Record<string, string> = {
      amount: String(payload.amount),
      currency: payload.currency,
      confirmation_method: 'manual',
      confirm: 'true',
    };
    if (payload.paymentMethodId) form.payment_method = payload.paymentMethodId;
    if (payload.returnUrl) form.return_url = payload.returnUrl;
    for (const [key, value] of Object.entries(payload.metadata ?? {})) {
      form[`metadata[${key}]`] = value;
    }

    const headers = this.stripeHeaders(
      payload.idempotencyKey ? { 'Idempotency-Key': payload.idempotencyKey } : {},
    );
    const paymentIntent = await railPostForm(`${this.getBaseUrl()}/v1/payment_intents`, form, headers);

    const paymentIntentId = typeof paymentIntent.id === 'string' ? paymentIntent.id : '';
    if (!paymentIntentId) {
      throw new RailRequestError('Stripe PaymentIntent response missing id');
    }
    return {
      paymentIntentId,
      clientSecret: typeof paymentIntent.client_secret === 'string' ? paymentIntent.client_secret : undefined,
      status: typeof paymentIntent.status === 'string' ? paymentIntent.status : 'unknown',
      amount: typeof paymentIntent.amount === 'number' ? paymentIntent.amount : payload.amount,
      currency: typeof paymentIntent.currency === 'string' ? paymentIntent.currency : payload.currency,
    };
  }

  private async processRefund(payload: StripeRefundPayload): Promise<StripeRefundResult> {
    const form: Record<string, string> = {
      payment_intent: payload.paymentIntentId,
      reason: payload.reason ?? 'requested_by_customer',
    };
    if (payload.amount !== undefined) form.amount = String(payload.amount);

    const refund = await railPostForm(`${this.getBaseUrl()}/v1/refunds`, form, this.stripeHeaders());
    const refundId = typeof refund.id === 'string' ? refund.id : '';
    if (!refundId) {
      throw new RailRequestError('Stripe refund response missing id');
    }
    return {
      refundId,
      status: typeof refund.status === 'string' ? refund.status : 'unknown',
      amount: typeof refund.amount === 'number' ? refund.amount : payload.amount ?? 0,
    };
  }

  private async processPartialRefund(payload: StripeRefundPayload): Promise<StripeRefundResult> {
    return this.processRefund(payload);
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
    return `exec_${createHash('sha256').update(`stripe-payment:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config: StripeConfig = {
    secretKey: connectorCredentials.require('STRIPE_SECRET_KEY'),
    webhookSecret: connectorCredentials.get('STRIPE_WEBHOOK_SECRET'),
    apiVersion: (ctx.config.apiVersion ?? '2024-04-10') as string,
    baseUrl: typeof ctx.config.baseUrl === 'string' ? ctx.config.baseUrl : undefined,
  };

  const client = new StripePaymentClient(config);

  ctx.bindCapability('payment', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'pay' }));
  ctx.bindCapability('refund', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'refund' }));
  ctx.bindCapability('partial_refund', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'partial_refund' }));
  
  // Health check capability
  ctx.bindCapability('health_check', async () => client.healthCheck());
  
  // Validation capability
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}