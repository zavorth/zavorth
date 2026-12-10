import fs from 'node:fs';
import path from 'node:path';
import type {
  AgentCommunicationIdentity,
  AgentEmailConfig,
  AgentPhoneConfig,
  CallSessionReceipt,
  EmailSendReceipt,
  IAgentIdentityStorePort,
  IEmailChannelAdapter,
  ITelephonyChannelAdapter,
  InboundEmailMessage,
  OutboundCallDraft,
  OutboundEmailDraft,
  OutboundSmsDraft,
  SmsSendReceipt,
} from '../domain/AgentCommunicationsContract.js';
import { logger } from '../../../logger.js';

/** Local-first JSON disk store for user-assigned per-agent email & phone identities. */
export class JsonFileAgentIdentityStore implements IAgentIdentityStorePort {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
  }

  public loadAll(): readonly AgentCommunicationIdentity[] {
    if (!fs.existsSync(this.filePath)) return [];
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as AgentCommunicationIdentity[]) : [];
    } catch (error) {
      logger.warn('[AgentCommunications] Failed to read identity store:', error);
      return [];
    }
  }

  public saveAll(identities: readonly AgentCommunicationIdentity[]): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, `${JSON.stringify(identities, null, 2)}\n`, 'utf8');
  }
}

export interface WebhookEmailAdapterOptions {
  readonly id: string;
  readonly baseUrl: string;
  readonly apiKey?: string | undefined;
}

/** Provider-agnostic HTTP email bridge adapter (self-hosted Stalwart/Postal or custom gateway). */
export class WebhookEmailAdapter implements IEmailChannelAdapter {
  public readonly id: string;
  public readonly protocol = 'webhook-http' as const;
  private readonly baseUrl: string;
  private readonly apiKey?: string | undefined;

  constructor(options: WebhookEmailAdapterOptions) {
    this.id = options.id;
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
  }

  public async sendEmail(
    identity: AgentEmailConfig,
    draft: OutboundEmailDraft,
  ): Promise<EmailSendReceipt> {
    const res = await fetch(`${this.baseUrl}/send`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({
        from: identity.address,
        displayName: identity.displayName,
        replyTo: identity.replyTo,
        to: draft.to,
        cc: draft.cc,
        subject: draft.subject,
        body: draft.body,
      }),
    });
    if (!res.ok) {
      throw new Error(`Email gateway returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { messageId?: string; acceptedAt?: string };
    return {
      messageId: json.messageId ?? `mail-${Date.now().toString(36)}`,
      acceptedAt: json.acceptedAt ?? new Date().toISOString(),
    };
  }

  public async fetchInbox(
    identity: AgentEmailConfig,
    limit: number,
  ): Promise<readonly InboundEmailMessage[]> {
    const url = `${this.baseUrl}/inbox?address=${encodeURIComponent(identity.address)}&limit=${limit}`;
    const res = await fetch(url, { method: 'GET', headers: this.buildHeaders() });
    if (!res.ok) {
      throw new Error(`Email gateway inbox returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { messages?: InboundEmailMessage[] };
    return Array.isArray(json.messages) ? json.messages : [];
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    return headers;
  }
}

export interface WebhookTelephonyAdapterOptions {
  readonly id: string;
  readonly baseUrl: string;
  readonly apiKey?: string | undefined;
}

/** Provider-agnostic HTTP telephony bridge adapter (Asterisk ARI, FreeSWITCH, SIP/VoIP bridge). */
export class WebhookTelephonyAdapter implements ITelephonyChannelAdapter {
  public readonly id: string;
  public readonly protocol = 'webhook-http' as const;
  private readonly baseUrl: string;
  private readonly apiKey?: string | undefined;

  constructor(options: WebhookTelephonyAdapterOptions) {
    this.id = options.id;
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
  }

  public async sendSms(
    identity: AgentPhoneConfig,
    draft: OutboundSmsDraft,
  ): Promise<SmsSendReceipt> {
    const res = await fetch(`${this.baseUrl}/sms`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({ from: identity.e164Number, to: draft.to, body: draft.body }),
    });
    if (!res.ok) {
      throw new Error(`Telephony SMS gateway returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { messageId?: string; acceptedAt?: string };
    return {
      messageId: json.messageId ?? `sms-${Date.now().toString(36)}`,
      acceptedAt: json.acceptedAt ?? new Date().toISOString(),
    };
  }

  public async placeCall(
    identity: AgentPhoneConfig,
    draft: OutboundCallDraft,
  ): Promise<CallSessionReceipt> {
    const res = await fetch(`${this.baseUrl}/calls`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({
        from: identity.e164Number,
        to: draft.to,
        purpose: draft.purpose,
        initialMessage: draft.initialMessage,
      }),
    });
    if (!res.ok) {
      throw new Error(`Telephony voice gateway returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      callId?: string;
      status?: 'ringing' | 'live' | 'ended';
      startedAt?: string;
    };
    return {
      callId: json.callId ?? `call-${Date.now().toString(36)}`,
      status: json.status ?? 'ringing',
      startedAt: json.startedAt ?? new Date().toISOString(),
    };
  }

  public async sendDtmf(callId: string, digits: string): Promise<{ readonly ok: boolean }> {
    const res = await fetch(`${this.baseUrl}/calls/${encodeURIComponent(callId)}/dtmf`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({ digits }),
    });
    if (!res.ok) {
      throw new Error(`Telephony DTMF returned HTTP ${res.status}`);
    }
    return { ok: true };
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    return headers;
  }
}
