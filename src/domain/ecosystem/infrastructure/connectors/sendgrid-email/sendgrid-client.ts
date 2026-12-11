/**
 * SendGrid Email Connector Client
 * 
 * Handles email sending via SendGrid API.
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

interface SendGridConfig {
  apiKey: string;
  fromEmail: string;
  fromName?: string;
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

interface SendEmailPayload {
  to: unknown;
  subject: string;
  text?: string;
  html?: string;
  fromEmail?: string;
  fromName?: string;
  customArgs?: Record<string, unknown>;
  categories?: string[];
  ipPoolName?: string;
  [key: string]: unknown;
}

interface SendTemplatePayload {
  to: unknown;
  templateId: string;
  dynamicTemplateData?: Record<string, unknown>;
  fromEmail?: string;
  fromName?: string;
  [key: string]: unknown;
}

interface SendBatchPayload {
  messages: SendEmailPayload[];
  [key: string]: unknown;
}

interface SendMailResult {
  messageId: string | null;
  statusCode: number;
}

class SendGridEmailClient {
  private config: SendGridConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };

  constructor(config: SendGridConfig) {
    this.config = config;
  }

  get id(): string { return 'sendgrid-email'; }
  get name(): string { return 'SendGrid Email Sender'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['send_email', 'send_template', 'send_batch'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'send_email', description: 'Send transactional emails' },
      { type: 'send_template', description: 'Send templated emails' },
      { type: 'send_batch', description: 'Send batch emails' },
      { type: 'tracking', description: 'Open/click tracking' },
      { type: 'suppression', description: 'Suppression list management' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['SENDGRID_API_KEY']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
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

  private getBaseUrl(): string {
    return (this.config.baseUrl ?? 'https://api.sendgrid.com').replace(/\/+$/, '');
  }

  private async sendMail(body: unknown): Promise<SendMailResult> {
    const response = await fetch(`${this.getBaseUrl()}/v3/mail/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`SendGrid API error: ${response.status}${detail ? ` - ${detail.slice(0, 200)}` : ''}`);
    }
    return { messageId: response.headers.get('x-message-id'), statusCode: response.status };
  }

  private normalizeRecipients(to: unknown): Array<{ email: string; name?: string }> {
    const list = Array.isArray(to) ? to : [to];
    return list.map((entry) => {
      if (typeof entry === 'string') return { email: entry };
      const record = entry as { email?: string; name?: string };
      const recipient: { email: string; name?: string } = { email: String(record?.email ?? '') };
      if (record?.name) recipient.name = record.name;
      return recipient;
    });
  }

  private buildMessage(payload: SendEmailPayload): Record<string, unknown> {
    const content: Array<{ type: string; value: string }> = [];
    if (payload.text) content.push({ type: 'text/plain', value: String(payload.text) });
    if (payload.html) content.push({ type: 'text/html', value: String(payload.html) });
    return {
      personalizations: [{ to: this.normalizeRecipients(payload.to) }],
      from: { email: payload.fromEmail ?? this.config.fromEmail, name: payload.fromName ?? this.config.fromName },
      subject: payload.subject,
      ...(content.length > 0 ? { content } : {}),
      ...(payload.customArgs ? { custom_args: payload.customArgs } : {}),
      ...(payload.categories ? { categories: payload.categories } : {}),
      ...(payload.ipPoolName ? { ip_pool_name: payload.ipPoolName } : {}),
    };
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['send_email', 'send_template', 'send_batch'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.apiKey) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'SENDGRID_API_KEY not configured' }], warnings: [] };
    }

    if (action.actionKind === 'send_email') {
      const validation = this.validateRequiredFields(action.payload, ['to', 'subject']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'send_template') {
      const validation = this.validateRequiredFields(action.payload, ['to', 'templateId', 'dynamicTemplateData']);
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

    return { valid: errors.length === 0, errors, warnings };
  }

  async execute(action: ConnectorAction): Promise<ConnectorExecutionResult> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action.actionKind);

    try {
      if (!this.config.apiKey) {
        throw new ConnectorNotConfiguredError(this.id, ['SENDGRID_API_KEY']);
      }

      let result: unknown;

      switch (action.actionKind) {
        case 'send_email':
          result = await this.sendEmail(action.payload as SendEmailPayload);
          break;
        case 'send_template':
          result = await this.sendTemplate(action.payload as SendTemplatePayload);
          break;
        case 'send_batch':
          result = await this.sendBatch(action.payload as SendBatchPayload);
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
    if (action.actionKind === 'send_email' && result.data?.messageId) {
      await this.addToSuppressionList(action.payload.to as string);
      return {
        success: true,
        actionId: action.metadata?.id ?? 'unknown',
        executionId: `exec_compensate_${Date.now()}`,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        data: { message: 'Added recipient to suppression list as compensation' },
      };
    }
    return {
      success: true,
      actionId: action.metadata?.id ?? 'unknown',
      executionId: `exec_compensate_${Date.now()}`,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: 0,
      data: { message: 'No compensation possible for sent emails' },
    };
  }

  async healthCheck(): Promise<ConnectorHealth> {
    try {
      if (!this.config.apiKey) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'SENDGRID_API_KEY not configured' };
        return this._health;
      }

      const startedAt = Date.now();
      const response = await fetch(`${this.getBaseUrl()}/v3/user/profile`, {
        headers: { Authorization: `Bearer ${this.config.apiKey}` },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        throw new Error(`SendGrid API error: ${response.status}`);
      }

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

  private async sendEmail(payload: SendEmailPayload): Promise<SendMailResult> {
    return await this.sendMail(this.buildMessage(payload));
  }

  private async sendTemplate(payload: SendTemplatePayload): Promise<SendMailResult> {
    return await this.sendMail({
      personalizations: [{
        to: this.normalizeRecipients(payload.to),
        dynamic_template_data: payload.dynamicTemplateData,
      }],
      from: { email: payload.fromEmail ?? this.config.fromEmail, name: payload.fromName ?? this.config.fromName },
      template_id: payload.templateId,
    });
  }

  private async sendBatch(payload: SendBatchPayload): Promise<{ sent: number; results: SendMailResult[] }> {
    const messages = payload.messages.map((msg: SendEmailPayload) => this.buildMessage(msg));
    const result = await this.sendMail(messages);
    return { sent: messages.length, results: messages.map(() => result) };
  }

  private async addToSuppressionList(email: string): Promise<void> {
    const response = await fetch(`${this.getBaseUrl()}/v3/asm/suppressions/global`, {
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
    const { createHash } = require('node:crypto');
    return `exec_${createHash('sha256').update(`sendgrid-email:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config: SendGridConfig = {
    apiKey: connectorCredentials.require('SENDGRID_API_KEY'),
    fromEmail: connectorCredentials.get('SENDGRID_FROM_EMAIL') ?? 'noreply@zavorth.io',
    fromName: connectorCredentials.get('SENDGRID_FROM_NAME') ?? 'Zavorth',
    baseUrl: typeof ctx.config.baseUrl === 'string' ? ctx.config.baseUrl : undefined,
  };

  const client = new SendGridEmailClient(config);

  ctx.bindCapability('send_email', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'send_email' }));
  ctx.bindCapability('send_template', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'send_template' }));
  ctx.bindCapability('send_batch', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'send_batch' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}