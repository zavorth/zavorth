/**
 * SendGrid Email Connector
 *
 * Handles email sending via SendGrid API.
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

interface SendGridConfig {
  apiKey: string;
  fromEmail: string;
  fromName?: string;
}

export class SendGridEmailConnector {
  readonly id = 'sendgrid-email';
  readonly name = 'SendGrid Email Sender';
  readonly version = '1.0.0';
  readonly supportedActions = ['send_email', 'send_template', 'send_batch'] as const;
  readonly capabilities = [
    { type: 'email', description: 'Send transactional emails' },
    { type: 'template', description: 'Send templated emails' },
    { type: 'batch', description: 'Send batch emails' },
    { type: 'tracking', description: 'Open/click tracking' },
    { type: 'suppression', description: 'Suppression list management' },
  ] as const;
  readonly requiredCredentials = ['SENDGRID_API_KEY'] as const;
  isHealthy = true;
  health: any = { healthy: true, lastCheck: new Date().toISOString() };
  metadata = {
    id: 'sendgrid-email',
    name: 'SendGrid Email Sender',
    version: '1.0.0',
    description: 'Sends transactional and marketing emails via SendGrid',
    category: 'email',
    tags: ['email', 'sendgrid', 'template', 'batch'],
    author: 'Zavorth Team',
    homepage: 'https://sendgrid.com/docs/api',
    documentation: 'https://sendgrid.com/docs/api',
    icon: 'sendgrid',
    deprecated: false,
  };

  private sgMail: any = null;
  private config: SendGridConfig;

  constructor(config?: Partial<SendGridConfig>) {
    this.config = {
      apiKey: config?.apiKey ?? connectorCredentials.get('SENDGRID_API_KEY') ?? '',
      fromEmail: config?.fromEmail ?? connectorCredentials.get('SENDGRID_FROM_EMAIL') ?? 'noreply@zavorth.io',
      fromName: config?.fromName ?? connectorCredentials.get('SENDGRID_FROM_NAME') ?? 'Zavorth',
    };

    if (!this.config.apiKey) {
      console.warn('[SendGridEmailConnector] SENDGRID_API_KEY not configured');
    }
  }

  get id(): string { return 'sendgrid-email'; }
  get name(): string { return 'SendGrid Email Sender'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['send_email', 'send_template', 'send_batch'] as const; }
  get capabilities(): readonly any[] { return this.capabilities; }
  get requiredCredentials(): readonly string[] { return ['SENDGRID_API_KEY']; }
  get isHealthy(): boolean { return this.isHealthy; }
  get health(): any { return this.health; }
  get metadata(): any { return this.metadata; }

  async validate(action: any): Promise<any> {
    const errors: any[] = [];
    const warnings: any[] = [];

    if (!['send_email', 'send_template', 'send_batch'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.apiKey) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'SENDGRID_API_KEY not configured' }], warnings: [] };
    }

    const validation = this.validateRequiredFields(action.payload, ['to', 'subject']);
    if (!action.payload.from && !action.payload.fromEmail) {
      // Use default from config
    }

    if (action.actionKind === 'send_template') {
      const validation = this.validateRequiredFields(action.payload, ['templateId', 'dynamicTemplateData']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'send_batch') {
      const validation = this.validateRequiredFields(action.payload, ['messages']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    return { valid: errors.length === 0, errors, warnings: [] };
  }

  async execute(action: any): Promise<any> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action.actionKind);

    try {
      const sgMail = await this.getClient();

      let result: any;

      switch (action.actionKind) {
        case 'send_email':
          result = await this.sendEmail(action.payload);
          break;
        case 'send_template':
          result = await this.sendTemplate(action.payload);
          break;
        case 'send_batch':
          result = await this.sendBatch(action.payload);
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
    // Emails cannot be unsent, but we can add to suppression list
    if (action.actionKind === 'send_email' && result.data?.messageId) {
      await this.addToSuppressionList(action.payload.to);
      return { success: true, data: { message: 'Added recipient to suppression list as compensation' } };
    }
    return { success: true, data: { message: 'No compensation possible for sent emails' } };
  }

  async healthCheck(): Promise<any> {
    try {
      if (!this.config.apiKey) {
        this.isHealthy = false;
        this.health = { healthy: false, lastCheck: new Date().toISOString(), error: 'SENDGRID_API_KEY not configured' };
        return this.health;
      }

      const response = await fetch('https://api.sendgrid.com/v3/user/profile', {
        headers: { Authorization: `Bearer ${this.config.apiKey}` },
      });

      if (!response.ok) {
        throw new Error(`SendGrid API error: ${response.status}`);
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
      id: 'sendgrid-email',
      name: 'SendGrid Email Sender',
      version: '1.0.0',
      description: 'Sends transactional and marketing emails via SendGrid',
      category: 'email',
      tags: ['email', 'sendgrid', 'template', 'batch'],
      author: 'Zavorth Team',
      homepage: 'https://sendgrid.com/docs/api',
      documentation: 'https://sendgrid.com/docs/api',
      icon: 'sendgrid',
      deprecated: false,
    };
  }

  private async getClient() {
    if (!this.sgMail) {
      const sgMail = await import('@sendgrid/mail');
      this.sgMail = sgMail.default;
      this.sgMail.setApiKey(this.config.apiKey);
    }
    return this.sgMail;
  }

  private async sendEmail(payload: any): Promise<any> {
    const sgMail = await this.getClient();
    const msg = {
      to: payload.to,
      from: { email: payload.fromEmail ?? this.config.fromEmail, name: payload.fromName ?? this.config.fromName },
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
      customArgs: payload.customArgs,
      categories: payload.categories,
      ipPoolName: payload.ipPoolName,
    };
    const response = await this.sgMail.send(msg);
    return { messageId: response[0].headers['x-message-id'], statusCode: response[0].statusCode };
  }

  private async sendTemplate(payload: any): Promise<any> {
    const sgMail = await this.getClient();
    const msg = {
      to: payload.to,
      from: { email: payload.fromEmail ?? this.config.fromEmail, name: payload.fromName ?? this.config.fromName },
      templateId: payload.templateId,
      dynamicTemplateData: payload.dynamicTemplateData,
    };
    const response = await this.sgMail.send(msg);
    return { messageId: response[0].headers['x-message-id'], statusCode: response[0].statusCode };
  }

  private async sendBatch(payload: any): Promise<any> {
    const sgMail = await this.getClient();
    const messages = payload.messages.map((msg: any) => ({
      to: msg.to,
      from: { email: msg.fromEmail ?? this.config.fromEmail, name: msg.fromName ?? this.config.fromName },
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      customArgs: msg.customArgs,
    }));
    const response = await this.sgMail.send(messages);
    return { sent: response.length, results: response.map((r: any) => ({ messageId: r.headers['x-message-id'], statusCode: r.statusCode })) };
  }

  private async addToSuppressionList(email: string): Promise<void> {
    const response = await fetch(`https://api.sendgrid.com/v3/asm/suppressions/global`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient_emails: [email] }),
    });
    if (!response.ok) throw new Error(`Failed to add to suppression list: ${response.status}`);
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
    return `exec_${createHash('sha256').update(`sendgrid-email:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export default SendGridEmailConnector;