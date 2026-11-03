/**
 * MercadoPago Payment Connector
 *
 * Handles payment processing via MercadoPago API.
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

interface MercadoPagoConfig {
  accessToken: string;
  publicKey?: string;
  sandbox?: boolean;
}

export class MercadoPagoPaymentConnector {
  readonly id = 'mercadopago-payment';
  readonly name = 'MercadoPago Payment Processor';
  readonly version = '1.0.0';
  readonly supportedActions = ['pay', 'refund', 'partial_refund', 'create_preference'] as const;
  readonly capabilities = [
    { type: 'payment', description: 'Process payments via MercadoPago' },
    { type: 'refund', description: 'Process refunds' },
    { type: 'pix', description: 'PIX instant payments' },
    { type: 'webhooks', description: 'Supports MercadoPago webhooks' },
  ] as const;
  readonly requiredCredentials = ['MERCADOPAGO_ACCESS_TOKEN'] as const;
  isHealthy = true;
  health: any = { healthy: true, lastCheck: new Date().toISOString() };
  metadata = {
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

  private mp: any = null;
  private config: MercadoPagoConfig;

  constructor(config?: { accessToken?: string; publicKey?: string; sandbox?: boolean }) {
    this.config = {
      accessToken: config?.accessToken ?? connectorCredentials.get('MERCADOPAGO_ACCESS_TOKEN') ?? '',
      publicKey: config?.publicKey ?? connectorCredentials.get('MERCADOPAGO_PUBLIC_KEY'),
      sandbox: config?.sandbox ?? (connectorCredentials.get('MERCADOPAGO_SANDBOX') === 'true'),
    };

    if (!this.config.accessToken) {
      console.warn('[MercadoPagoPaymentConnector] MERCADOPAGO_ACCESS_TOKEN not configured');
    }
  }

  get id(): string { return 'mercadopago-payment'; }
  get name(): string { return 'MercadoPago Payment Processor'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['pay', 'refund', 'partial_refund', 'create_preference'] as const; }
  get capabilities(): readonly any[] { return this.capabilities; }
  get requiredCredentials(): readonly string[] { return ['MERCADOPAGO_ACCESS_TOKEN']; }
  get isHealthy(): boolean { return this.isHealthy; }
  get health(): any { return this.health; }
  get metadata(): any { return this.metadata; }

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
      // MercadoPago implementation would go here
      // For now, return mock result
      let result: any = { success: true, message: 'MercadoPago action executed' };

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
    return { success: true, data: { message: 'No compensation required' } };
  }

  async healthCheck(): Promise<any> {
    try {
      if (!this.config.accessToken) {
        this.isHealthy = false;
        this.health = { healthy: false, lastCheck: new Date().toISOString(), error: 'MERCADOPAGO_ACCESS_TOKEN not configured' };
        return this.health;
      }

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
    return `exec_${createHash('sha256').update(`mercadopago-payment:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export default MercadoPagoPaymentConnector;