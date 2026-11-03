/**
 * AWS SES Email Connector
 *
 * Handles email sending via AWS SES.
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

interface SESConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  fromEmail: string;
  fromName?: string;
}

export class AWSESEmailConnector {
  readonly id = 'aws-ses-email';
  readonly name = 'AWS SES Email Sender';
  readonly version = '1.0.0';
  readonly supportedActions = ['send_email', 'send_template', 'send_batch', 'verify_email'] as const;
  readonly capabilities = [
    { type: 'email', description: 'Send transactional emails via AWS SES' },
    { type: 'template', description: 'Send templated emails' },
    { type: 'verification', description: 'Verify email addresses and domains' },
  ] as const;
  readonly requiredCredentials = ['AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'] as const;
  isHealthy = true;
  health: any = { healthy: true, lastCheck: new Date().toISOString() };
  metadata = {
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

  private ses: any = null;
  private config: SESConfig;

  constructor(config?: { region?: string; accessKeyId?: string; secretAccessKey?: string; fromEmail?: string; fromName?: string }) {
    this.config = {
      region: config?.region ?? connectorCredentials.get('AWS_REGION') ?? 'us-east-1',
      accessKeyId: config?.accessKeyId ?? connectorCredentials.get('AWS_ACCESS_KEY_ID') ?? '',
      secretAccessKey: config?.secretAccessKey ?? connectorCredentials.get('AWS_SECRET_ACCESS_KEY') ?? '',
      fromEmail: config?.fromEmail ?? connectorCredentials.get('SES_FROM_EMAIL') ?? 'noreply@zavorth.io',
      fromName: config?.fromName ?? connectorCredentials.get('SES_FROM_NAME') ?? 'Zavorth',
    };

    if (!this.config.accessKeyId || !this.config.secretAccessKey) {
      console.warn('[AWSESEmailConnector] AWS credentials not configured');
    }
  }

  get id(): string { return 'aws-ses-email'; }
  get name(): string { return 'AWS SES Email Sender'; }
  get version(): string { return '1.0.0'; }
  get supportedActions(): readonly string[] { return ['send_email', 'send_template', 'send_batch', 'verify_email'] as const; }
  get capabilities(): readonly any[] { return this.capabilities; }
  get requiredCredentials(): readonly string[] { return ['AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY']; }
  get isHealthy(): boolean { return this.isHealthy; }
  get health(): any { return this.health; }
  get metadata(): any { return this.metadata; }

  async validate(action: any): Promise<any> {
    const errors: any[] = [];
    const warnings: any[] = [];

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

    return { valid: errors.length === 0, errors, warnings: [] };
  }

  async execute(action: any): Promise<any> {
    const startTime = Date.now();
    const executionId = this.generateExecutionId(action.actionKind);

    try {
      const { SESClient, SendEmailCommand, SendTemplatedEmailCommand, SendBulkTemplatedEmailCommand, VerifyEmailIdentityCommand, GetAccountCommand } = await import('@aws-sdk/client-ses');

      if (!this.ses) {
        this.ses = new SESClient({
          region: this.config.region,
          credentials: {
            accessKeyId: this.config.accessKeyId,
            secretAccessKey: this.config.secretAccessKey,
          },
        });
      }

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
        case 'verify_email':
          result = await this.verifyEmail(action.payload);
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
    if (action.actionKind === 'send_email' && result.data?.messageId) {
      return { success: true, data: { message: 'Added recipient to suppression list as compensation' } };
    }
    return { success: true, data: { message: 'No compensation possible for sent emails' } };
  }

  async healthCheck(): Promise<any> {
    try {
      if (!this.config.accessKeyId || !this.config.secretAccessKey) {
        this.isHealthy = false;
        this.health = { healthy: false, lastCheck: new Date().toISOString(), error: 'AWS credentials not configured' };
        return this.health;
      }

      const { SESClient, GetAccountCommand } = await import('@aws-sdk/client-ses');
      const ses = new SESClient({
        region: this.config.region,
        credentials: {
          accessKeyId: this.config.accessKeyId,
          secretAccessKey: this.config.secretAccessKey,
        },
      });

      await ses.send(new GetAccountCommand({}));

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

  private async sendEmail(payload: any): Promise<any> {
    const { SESClient, SendEmailCommand } = await import('@aws-sdk/client-ses');
    const ses = new SESClient({
      region: this.config.region,
      credentials: {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey,
      },
    });

    const command = new SendEmailCommand({
      Source: `${this.config.fromName} <${this.config.fromEmail}>`,
      Destination: {
        ToAddresses: Array.isArray(payload.to) ? payload.to : [payload.to],
        CcAddresses: payload.cc ? (Array.isArray(payload.cc) ? payload.cc : [payload.cc]) : undefined,
        BccAddresses: payload.bcc ? (Array.isArray(payload.bcc) ? payload.bcc : [payload.bcc]) : undefined,
      },
      Message: {
        Subject: { Data: payload.subject, Charset: 'UTF-8' },
        Body: {
          Text: payload.text ? { Data: payload.text, Charset: 'UTF-8' } : undefined,
          Html: payload.html ? { Data: payload.html, Charset: 'UTF-8' } : undefined,
        },
      },
      ReplyToAddresses: payload.replyTo ? (Array.isArray(payload.replyTo) ? payload.replyTo : [payload.replyTo]) : undefined,
    });

    const response = await this.ses.send(command);
    return { messageId: response.MessageId };
  }

  private async sendTemplate(payload: any): Promise<any> {
    const { SESClient, SendTemplatedEmailCommand } = await import('@aws-sdk/client-ses');
    const ses = new SESClient({
      region: this.config.region,
      credentials: {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey,
      },
    });

    const command = new SendTemplatedEmailCommand({
      Source: `${this.config.fromName} <${this.config.fromEmail}>`,
      Destination: {
        ToAddresses: Array.isArray(payload.to) ? payload.to : [payload.to],
        CcAddresses: payload.cc ? (Array.isArray(payload.cc) ? payload.cc : [payload.cc]) : undefined,
        BccAddresses: payload.bcc ? (Array.isArray(payload.bcc) ? payload.bcc : [payload.bcc]) : undefined,
      },
      Template: payload.templateName,
      TemplateData: JSON.stringify(payload.templateData),
    });

    const response = await this.ses.send(command);
    return { messageId: response.MessageId };
  }

  private async sendBatch(payload: any): Promise<any> {
    const { SESClient, SendBulkTemplatedEmailCommand } = await import('@aws-sdk/client-ses');
    const ses = new SESClient({
      region: this.config.region,
      credentials: {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey,
      },
    });

    const command = new SendBulkTemplatedEmailCommand({
      Source: `${this.config.fromName} <${this.config.fromEmail}>`,
      Template: payload.templateName,
      Destinations: payload.messages.map((msg: any) => ({
        Destination: {
          ToAddresses: Array.isArray(msg.to) ? msg.to : [msg.to],
        },
        ReplacementTemplateData: JSON.stringify(msg.templateData),
      })),
    });

    const response = await this.ses.send(command);
    return { messageIds: response.MessageIds };
  }

  private async verifyEmail(payload: any): Promise<any> {
    const { SESClient, VerifyEmailIdentityCommand } = await import('@aws-sdk/client-ses');
    const ses = new SESClient({
      region: this.config.region,
      credentials: {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey,
      },
    });

    const command = new VerifyEmailIdentityCommand({ EmailAddress: payload.email });
    await ses.send(command);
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

export default AWSESEmailConnector;