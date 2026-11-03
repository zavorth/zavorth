/**
 * Stripe Payment Connector
 *
 * Handles payment processing via Stripe API.
 * Supports payments, refunds, and partial refunds.
 */

import { createHash } from 'node:crypto';
import type {
  ConnectorCapability,
  ConnectorAction,
  ConnectorExecutionResult,
  ConnectorValidationResult,
  ConnectorHealth,
  ConnectorMetadata,
} from '../../contracts/connector/TransactionConnectorContracts.js';
import { connectorCredentials } from '@zavorth/config/credentials';

interface StripeConfig {
  secretKey: string;
  webhookSecret?: string;
  apiVersion?: string;
}

interface StripePaymentIntent {
  id: string;
  amount: number;
  currency: string;
  status: string;
  client_secret: string;
}

export class StripePaymentConnector {
  readonly id = 'stripe-payment';
  readonly name = 'Stripe Payment Processor';
  readonly version = '1.0.0';
  readonly supportedActions = ['pay', 'refund', 'partial_refund'] as const;
  readonly capabilities: readonly ConnectorCapability[] = [
    { type: 'payment', description: 'Process payments via Stripe' },
    { type: 'refund', description: 'Process refunds' },
    { type: 'idempotency', description: 'Supports idempotency keys' },
    { type: 'webhooks', description: 'Supports Stripe webhooks' },
    { type: '3ds', description: 'Supports 3D Secure' },
  ];
  readonly requiredCredentials = ['STRIPE_SECRET_KEY'] as const;
  isHealthy = true;
  health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };
  metadata: ConnectorMetadata = {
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

  private stripe: any = null;
  private config: StripeConfig;

  constructor(config?: { secretKey?: string; webhookSecret?: string; apiVersion?: string }) {
    this.config = {
      secretKey: config?.secretKey ?? connectorCredentials.get('STRIPE_SECRET_KEY') ?? '',
      webhookSecret: config?.webhookSecret ?? connectorCredentials.get('STRIPE_WEBHOOK_SECRET'),
      apiVersion: config?.apiVersion ?? '2024-04-10',
    };

    if (!this.config.secretKey) {
      console.warn('[StripePaymentConnector] STRIPE_SECRET_KEY not configured');
    }
  }

  get id(): string { return 'stripe-payment'; }
  get name(): string { return 'Stripe Payment Processor'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'refund', 'partial_refund'] as const; }
  get capabilities(): readonly ConnectorCapability[] { return this.capabilities; }
  get requiredCredentials(): readonly string[] { return this.requiredCredentials; }
  get isHealthy(): boolean { return this.isHealthy; }
  get health(): ConnectorHealth { return this.health; }
  get metadata(): ConnectorMetadata { return this.metadata; }

  async validate(action: any): Promise<any> {
    const errors: any[] = [];
    const warnings: any[] = [];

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

  async execute(action: any): Promise<any> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action.actionKind);

    try {
      const { Stripe } = await import('stripe');
      if (!this.stripe) {
        this.stripe = new Stripe(this.config.secretKey, { apiVersion: '2024-04-10' });
      }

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

  async compensate(action: any, result: any): Promise<any> {
    if (action.actionKind === 'pay' && result.data?.paymentIntentId) {
      await this.processRefund({ paymentIntentId: result.data.paymentIntentId, reason: 'compensation' });
      return { success: true, data: { message: 'Refund processed as compensation' } };
    }
    return { success: true, data: { message: 'No compensation required' } };
  }

  async healthCheck(): Promise<any> {
    try {
      if (!this.config.secretKey) {
        this.isHealthy = false;
        this.health = { healthy: false, lastCheck: new Date().toISOString(), error: 'STRIPE_SECRET_KEY not configured' };
        return this.health;
      }

      const { Stripe } = await import('stripe');
      const stripe = new Stripe(this.config.secretKey, { apiVersion: '2024-04-10' });
      await stripe.accounts.retrieve();

      this.isHealthy = true;
      this.health = { healthy: true, lastCheck: new Date().toISOString(), latencyMs: 0 };
      return this.health;
    } catch (error) {
      this.isHealthy = false;
      this.health = { healthy: false, lastCheck: new Date().toISOString(), error: error instanceof Error ? error.message : String(error) };
      return this.health;
    }
  }

  getMetadata() {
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

  private async processPayment(payload: any): Promise<any> {
    const { Stripe } = await import('stripe');
    const stripe = new Stripe(this.config.secretKey, { apiVersion: '2024-04-10' });

    const paymentIntent = await stripe.paymentIntents.create({
      amount: payload.amount,
      currency: payload.currency,
      payment_method: payload.paymentMethodId,
      confirmation_method: 'manual',
      confirm: true,
      return_url: payload.returnUrl,
      metadata: payload.metadata,
      idempotency_key: payload.idempotencyKey,
    });

    return {
      paymentIntentId: paymentIntent.id,
      clientSecret: paymentIntent.client_secret,
      status: paymentIntent.status,
      amount: paymentIntent.amount,
      currency: paymentIntent.currency,
    };
  }

  private async processRefund(payload: any): Promise<any> {
    const { Stripe } = await import('stripe');
    const stripe = new Stripe(this.config.secretKey, { apiVersion: '2024-04-10' });

    const refund = await stripe.refunds.create({
      payment_intent: payload.paymentIntentId,
      reason: payload.reason ?? 'requested_by_customer',
    });

    return {
      refundId: refund.id,
      status: refund.status,
      amount: refund.amount,
    };
  }

  private async processPartialRefund(payload: any): Promise<any> {
    const { Stripe } = await import('stripe');
    const stripe = new Stripe(this.config.secretKey, { apiVersion: '2024-04-10' });

    const refund = await stripe.refunds.create({
      payment_intent: payload.paymentIntentId,
      amount: payload.amount,
      reason: payload.reason ?? 'requested_by_customer',
    });

    return {
      refundId: refund.id,
      status: refund.status,
      amount: refund.amount,
    };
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

export default StripePaymentConnector;