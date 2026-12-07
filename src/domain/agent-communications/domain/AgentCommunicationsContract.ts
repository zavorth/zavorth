export type ChannelApprovalPolicy = 'auto' | 'confirm-outbound' | 'disabled';

export interface AgentEmailConfig {
  readonly address: string;
  readonly providerAdapterId: string;
  readonly displayName?: string | undefined;
  readonly replyTo?: string | undefined;
  readonly inboundEnabled: boolean;
  readonly outboundEnabled: boolean;
  readonly approvalPolicy: ChannelApprovalPolicy;
}

export interface AgentPhoneConfig {
  readonly e164Number: string;
  readonly providerAdapterId: string;
  readonly smsEnabled: boolean;
  readonly voiceEnabled: boolean;
  readonly approvalPolicy: ChannelApprovalPolicy;
}

/** User-configured communication identity for a specific agentId (or "*" for shared default). */
export interface AgentCommunicationIdentity {
  readonly agentId: string;
  readonly label: string;
  readonly email?: AgentEmailConfig | undefined;
  readonly phone?: AgentPhoneConfig | undefined;
  readonly updatedAt: string;
}

export interface OutboundEmailDraft {
  readonly to: readonly string[];
  readonly subject: string;
  readonly body: string;
  readonly cc?: readonly string[] | undefined;
}

export interface InboundEmailMessage {
  readonly messageId: string;
  readonly from: string;
  readonly to: string;
  readonly subject: string;
  readonly body: string;
  readonly receivedAt: string;
}

export interface OutboundSmsDraft {
  readonly to: string;
  readonly body: string;
}

export interface OutboundCallDraft {
  readonly to: string;
  readonly purpose: string;
  readonly initialMessage?: string | undefined;
}

export interface EmailSendReceipt {
  readonly messageId: string;
  readonly acceptedAt: string;
}

export interface SmsSendReceipt {
  readonly messageId: string;
  readonly acceptedAt: string;
}

export interface CallSessionReceipt {
  readonly callId: string;
  readonly status: 'ringing' | 'live' | 'ended';
  readonly startedAt: string;
}

export interface IEmailChannelAdapter {
  readonly id: string;
  readonly protocol: 'smtp-imap' | 'webhook-http' | 'custom';
  sendEmail(
    identity: AgentEmailConfig,
    draft: OutboundEmailDraft,
  ): Promise<EmailSendReceipt>;
  fetchInbox(
    identity: AgentEmailConfig,
    limit: number,
  ): Promise<readonly InboundEmailMessage[]>;
}

export interface ITelephonyChannelAdapter {
  readonly id: string;
  readonly protocol: 'sip' | 'webrtc-bridge' | 'webhook-http' | 'custom';
  sendSms(identity: AgentPhoneConfig, draft: OutboundSmsDraft): Promise<SmsSendReceipt>;
  placeCall(identity: AgentPhoneConfig, draft: OutboundCallDraft): Promise<CallSessionReceipt>;
  sendDtmf?(callId: string, digits: string): Promise<{ readonly ok: boolean }>;
  hangupCall?(callId: string): Promise<{ readonly ok: boolean }>;
}

export interface IAgentIdentityStorePort {
  loadAll(): readonly AgentCommunicationIdentity[];
  saveAll(identities: readonly AgentCommunicationIdentity[]): void;
}

export type PendingCommunicationAction =
  | {
      readonly approvalId: string;
      readonly agentId: string;
      readonly kind: 'email';
      readonly createdAt: string;
      readonly draft: OutboundEmailDraft;
    }
  | {
      readonly approvalId: string;
      readonly agentId: string;
      readonly kind: 'sms';
      readonly createdAt: string;
      readonly draft: OutboundSmsDraft;
    }
  | {
      readonly approvalId: string;
      readonly agentId: string;
      readonly kind: 'call';
      readonly createdAt: string;
      readonly draft: OutboundCallDraft;
    };

export type CommsErrorCode =
  | 'INVALID_IDENTITY'
  | 'INVALID_PAYLOAD'
  | 'IDENTITY_NOT_CONFIGURED'
  | 'CHANNEL_DISABLED'
  | 'ADAPTER_NOT_FOUND'
  | 'APPROVAL_NOT_FOUND'
  | 'PROVIDER_ERROR';

export type CommsResult<T> =
  | { readonly ok: true; readonly data: T; readonly pendingApprovalId?: string | undefined }
  | { readonly ok: false; readonly error: CommsErrorCode; readonly message: string };

export interface CommunicationAuditEntry {
  readonly timestamp: string;
  readonly agentId: string;
  readonly channel: 'email' | 'sms' | 'voice';
  readonly action: string;
  readonly ok: boolean;
  readonly detail?: string | undefined;
}

const AGENT_ID_PATTERN = /^(\*|[a-z0-9][a-z0-9._-]{1,63})$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const E164_PATTERN = /^\+[1-9]\d{6,14}$/;
const DTMF_PATTERN = /^[0-9*#A-D]{1,24}$/;

export function isValidEmailAddress(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

export function isValidE164Number(value: string): boolean {
  return E164_PATTERN.test(value.trim());
}

export function isValidDtmfSequence(value: string): boolean {
  return DTMF_PATTERN.test(value.trim());
}

/** Validates an agent communication identity before admission into the registry. */
export function validateAgentCommunicationIdentity(
  identity: AgentCommunicationIdentity,
): CommsResult<AgentCommunicationIdentity> {
  if (!AGENT_ID_PATTERN.test(identity.agentId.trim())) {
    return {
      ok: false,
      error: 'INVALID_IDENTITY',
      message: 'agentId must be "*" or match /^[a-z0-9][a-z0-9._-]{1,63}$/.',
    };
  }
  if (!identity.label.trim()) {
    return { ok: false, error: 'INVALID_IDENTITY', message: 'Identity label is required.' };
  }
  if (identity.email) {
    if (!isValidEmailAddress(identity.email.address)) {
      return {
        ok: false,
        error: 'INVALID_IDENTITY',
        message: `Invalid email address "${identity.email.address}".`,
      };
    }
    if (!identity.email.providerAdapterId.trim()) {
      return {
        ok: false,
        error: 'INVALID_IDENTITY',
        message: 'Email providerAdapterId is required.',
      };
    }
  }
  if (identity.phone) {
    if (!isValidE164Number(identity.phone.e164Number)) {
      return {
        ok: false,
        error: 'INVALID_IDENTITY',
        message: `Phone number "${identity.phone.e164Number}" must be valid E.164 (e.g. +5511999990000).`,
      };
    }
    if (!identity.phone.providerAdapterId.trim()) {
      return {
        ok: false,
        error: 'INVALID_IDENTITY',
        message: 'Phone providerAdapterId is required.',
      };
    }
  }
  return { ok: true, data: identity };
}
