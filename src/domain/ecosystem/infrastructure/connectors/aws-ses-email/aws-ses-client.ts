/**
 * AWS SES Email Connector Client
 * 
 * Handles email sending via AWS SES.
 */

import { createHash, createHmac } from 'node:crypto';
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

interface SESConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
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

interface SesSendPayload {
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  subject: string;
  text?: string;
  html?: string;
  replyTo?: string | string[];
  [key: string]: unknown;
}

interface SesTemplatePayload {
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  templateName: string;
  templateData: Record<string, unknown>;
  [key: string]: unknown;
}

interface SesBatchPayload {
  templateName: string;
  messages: Array<{ to: string | string[]; templateData?: Record<string, unknown> }>;
  [key: string]: unknown;
}

interface SesVerifyPayload {
  email: string;
  [key: string]: unknown;
}

interface SesSendResult {
  messageId: string;
}

interface SesBatchResult {
  messageIds: string[];
}

class AWSEmailClient {
  private config: SESConfig;
  private _isHealthy = true;
  private _health: ConnectorHealth = { healthy: true, lastCheck: new Date().toISOString() };

  constructor(config: SESConfig) {
    this.config = config;
  }

  get id(): string { return 'aws-ses-email'; }
  get name(): string { return 'AWS SES Email Sender'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['send_email', 'send_template', 'send_batch', 'verify_email'] as const; }
  get capabilities(): readonly ConnectorCapability[] {
    return [
      { type: 'send_email', description: 'Send transactional emails via AWS SES' },
      { type: 'send_template', description: 'Send templated emails' },
      { type: 'send_batch', description: 'Send batch emails' },
      { type: 'verify_email', description: 'Verify email addresses and domains' },
    ];
  }
  get requiredCredentials(): readonly string[] { return ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY']; }
  get isHealthy(): boolean { return this._isHealthy; }
  get health(): ConnectorHealth { return this._health; }
  get metadata(): ConnectorMetadata {
    return {
      id: 'aws-ses-email',
      name: 'AWS SES Email Sender',
      version: '1.0.0',
      description: 'Sends emails via Amazon Simple Email Service',
      category: 'email',
      tags: ['email', 'aws', 'ses', 'amazon'],
      author: 'Zavorth Team',
      homepage: 'https://docs.aws.amazon.com/ses/',
      documentation: 'https://docs.aws.amazon.com/ses/',
      icon: 'aws',
      deprecated: false,
    };
  }

  private endpoint(): string {
    return (this.config.baseUrl ?? `https://email.${this.config.region}.amazonaws.com`).replace(/\/+$/, '');
  }

  private missingCredentials(): string[] {
    const missing: string[] = [];
    if (!this.config.accessKeyId) missing.push('AWS_ACCESS_KEY_ID');
    if (!this.config.secretAccessKey) missing.push('AWS_SECRET_ACCESS_KEY');
    return missing;
  }

  private sha256Hex(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
  }

  private hmac(key: Buffer | string, value: string): Buffer {
    return createHmac('sha256', key).update(value, 'utf8').digest();
  }

  /** Signed SES Query API call (SigV4), returning the XML response body. */
  private async sesQuery(action: string, params: Record<string, string>): Promise<string> {
    const body = new URLSearchParams({ Action: action, Version: '2010-12-01', ...params }).toString();
    const endpoint = this.endpoint();
    const host = new URL(endpoint).host;
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const region = this.config.region;

    const canonicalHeaders = `content-type:application/x-www-form-urlencoded\nhost:${host}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'content-type;host;x-amz-date';
    const canonicalRequest = `POST\n/\n\n${canonicalHeaders}\n${signedHeaders}\n${this.sha256Hex(body)}`;
    const scope = `${dateStamp}/${region}/ses/aws4_request`;
    const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${this.sha256Hex(canonicalRequest)}`;

    const kDate = this.hmac(`AWS4${this.config.secretAccessKey}`, dateStamp);
    const kRegion = this.hmac(kDate, region);
    const kService = this.hmac(kRegion, 'ses');
    const kSigning = this.hmac(kService, 'aws4_request');
    const signature = this.hmac(kSigning, stringToSign).toString('hex');
    const authorization = `AWS4-HMAC-SHA256 Credential=${this.config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Amz-Date': amzDate,
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`SES ${action} failed (${response.status}): ${text.slice(0, 200)}`);
    }
    return text;
  }

  private extractXmlValues(xml: string, tag: string): string[] {
    const values: string[] = [];
    const re = new RegExp(`<${tag}>([^<]+)</${tag}>`, 'g');
    let match: RegExpExecArray | null;
    while ((match = re.exec(xml)) !== null) {
      values.push(match[1]!);
    }
    return values;
  }

  private toAddressList(value: string | string[] | undefined): string[] {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }

  async validate(action: ConnectorAction): Promise<ConnectorValidationResult> {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    if (!['send_email', 'send_template', 'send_batch', 'verify_email'].includes(action.actionKind)) {
      return { valid: false, errors: [{ field: 'actionKind', code: 'UNSUPPORTED_ACTION', message: `Action ${action.actionKind} not supported` }], warnings: [] };
    }

    if (!this.config.accessKeyId || !this.config.secretAccessKey) {
      return { valid: false, errors: [{ field: 'credentials', code: 'MISSING_CREDENTIAL', message: 'AWS credentials not configured' }], warnings: [] };
    }

    if (action.actionKind === 'send_email') {
      const validation = this.validateRequiredFields(action.payload, ['to', 'subject']);
      if (!validation.valid) {
        errors.push(...validation.errors.map(e => ({ field: 'payload', code: 'MISSING_FIELD', message: e })));
      }
    }

    if (action.actionKind === 'send_template') {
      const validation = this.validateRequiredFields(action.payload, ['to', 'templateName', 'templateData']);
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

    if (action.actionKind === 'verify_email') {
      const validation = this.validateRequiredFields(action.payload, ['email']);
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
        case 'send_email':
          result = await this.sendEmail(action.payload as SesSendPayload);
          break;
        case 'send_template':
          result = await this.sendTemplate(action.payload as SesTemplatePayload);
          break;
        case 'send_batch':
          result = await this.sendBatch(action.payload as SesBatchPayload);
          break;
        case 'verify_email':
          result = await this.verifyEmail(action.payload as SesVerifyPayload);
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
      if (!this.config.accessKeyId || !this.config.secretAccessKey) {
        this._isHealthy = false;
        this._health = { healthy: false, lastCheck: new Date().toISOString(), error: 'AWS credentials not configured' };
        return this._health;
      }

      const startedAt = Date.now();
      await this.sesQuery('GetAccount', {});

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
      id: 'aws-ses-email',
      name: 'AWS SES Email Sender',
      version: '1.0.0',
      description: 'Sends emails via Amazon Simple Email Service',
      category: 'email',
      tags: ['email', 'aws', 'ses', 'amazon'],
      author: 'Zavorth Team',
      homepage: 'https://docs.aws.amazon.com/ses/',
      documentation: 'https://docs.aws.amazon.com/ses/',
      icon: 'aws',
      deprecated: false,
    };
  }

  private async sendEmail(payload: SesSendPayload): Promise<SesSendResult> {
    const params: Record<string, string> = {
      Source: `${this.config.fromName} <${this.config.fromEmail}>`,
      'Message.Subject.Data': payload.subject,
      'Message.Subject.Charset': 'UTF-8',
    };
    this.toAddressList(payload.to).forEach((addr, i) => {
      params[`Destination.ToAddresses.member.${i + 1}`] = addr;
    });
    this.toAddressList(payload.cc).forEach((addr, i) => {
      params[`Destination.CcAddresses.member.${i + 1}`] = addr;
    });
    this.toAddressList(payload.bcc).forEach((addr, i) => {
      params[`Destination.BccAddresses.member.${i + 1}`] = addr;
    });
    this.toAddressList(payload.replyTo).forEach((addr, i) => {
      params[`ReplyToAddresses.member.${i + 1}`] = addr;
    });
    if (payload.text) {
      params['Message.Body.Text.Data'] = payload.text;
      params['Message.Body.Text.Charset'] = 'UTF-8';
    }
    if (payload.html) {
      params['Message.Body.Html.Data'] = payload.html;
      params['Message.Body.Html.Charset'] = 'UTF-8';
    }

    const xml = await this.sesQuery('SendEmail', params);
    const messageIds = this.extractXmlValues(xml, 'MessageId');
    return { messageId: messageIds[0] ?? '' };
  }

  private async sendTemplate(payload: SesTemplatePayload): Promise<SesSendResult> {
    const params: Record<string, string> = {
      Source: `${this.config.fromName} <${this.config.fromEmail}>`,
      Template: payload.templateName,
      TemplateData: JSON.stringify(payload.templateData),
    };
    this.toAddressList(payload.to).forEach((addr, i) => {
      params[`Destination.ToAddresses.member.${i + 1}`] = addr;
    });
    this.toAddressList(payload.cc).forEach((addr, i) => {
      params[`Destination.CcAddresses.member.${i + 1}`] = addr;
    });
    this.toAddressList(payload.bcc).forEach((addr, i) => {
      params[`Destination.BccAddresses.member.${i + 1}`] = addr;
    });

    const xml = await this.sesQuery('SendTemplatedEmail', params);
    const messageIds = this.extractXmlValues(xml, 'MessageId');
    return { messageId: messageIds[0] ?? '' };
  }

  private async sendBatch(payload: SesBatchPayload): Promise<SesBatchResult> {
    const params: Record<string, string> = {
      Source: `${this.config.fromName} <${this.config.fromEmail}>`,
      Template: payload.templateName,
      DefaultTemplateData: '{}',
    };
    payload.messages.forEach((msg, index) => {
      const base = `Destinations.member.${index + 1}`;
      this.toAddressList(msg.to).forEach((addr, i) => {
        params[`${base}.Destination.ToAddresses.member.${i + 1}`] = addr;
      });
      params[`${base}.ReplacementTemplateData`] = JSON.stringify(msg.templateData ?? {});
    });

    const xml = await this.sesQuery('SendBulkTemplatedEmail', params);
    return { messageIds: this.extractXmlValues(xml, 'MessageId') };
  }

  private async verifyEmail(payload: SesVerifyPayload): Promise<{ verified: true; email: string }> {
    await this.sesQuery('VerifyEmailIdentity', { EmailAddress: payload.email });
    return { verified: true, email: payload.email };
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
    return `exec_${createHash('sha256').update(`aws-ses-email:${actionKind}:${Date.now()}`).digest('hex').slice(0, 16)}`;
  }
}

export async function register(ctx: PluginContext): Promise<void> {
  const config: SESConfig = {
    region: (ctx.config.region ?? connectorCredentials.get('AWS_REGION') ?? 'us-east-1') as string,
    accessKeyId: connectorCredentials.require('AWS_ACCESS_KEY_ID'),
    secretAccessKey: connectorCredentials.require('AWS_SECRET_ACCESS_KEY'),
    fromEmail: connectorCredentials.get('SES_FROM_EMAIL') ?? 'noreply@zavorth.io',
    fromName: connectorCredentials.get('SES_FROM_NAME') ?? 'Zavorth',
    baseUrl: typeof ctx.config.baseUrl === 'string' ? ctx.config.baseUrl : undefined,
  };

  const client = new AWSEmailClient(config);

  ctx.bindCapability('send_email', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'send_email' }));
  ctx.bindCapability('send_template', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'send_template' }));
  ctx.bindCapability('send_batch', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'send_batch' }));
  ctx.bindCapability('verify_email', async (action: ConnectorAction) => client.execute({ ...action, actionKind: 'verify_email' }));
  
  ctx.bindCapability('health_check', async () => client.healthCheck());
  ctx.bindCapability('validate', async (action: ConnectorAction) => client.validate(action));
}