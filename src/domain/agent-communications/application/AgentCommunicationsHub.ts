import crypto from 'node:crypto';
import {
  isValidDtmfSequence,
  isValidE164Number,
  isValidEmailAddress,
  validateAgentCommunicationIdentity,
  type AgentCommunicationIdentity,
  type CallSessionReceipt,
  type CommsResult,
  type CommunicationAuditEntry,
  type EmailSendReceipt,
  type IAgentIdentityStorePort,
  type IEmailChannelAdapter,
  type ITelephonyChannelAdapter,
  type InboundEmailMessage,
  type OutboundCallDraft,
  type OutboundEmailDraft,
  type OutboundSmsDraft,
  type PendingCommunicationAction,
  type SmsSendReceipt,
} from '../domain/AgentCommunicationsContract.js';

const MAX_HISTORY_ENTRIES = 250;
const MAX_BODY_LENGTH = 32_000;

export class InMemoryAgentIdentityStore implements IAgentIdentityStorePort {
  private items: readonly AgentCommunicationIdentity[] = [];
  public loadAll(): readonly AgentCommunicationIdentity[] {
    return this.items;
  }
  public saveAll(identities: readonly AgentCommunicationIdentity[]): void {
    this.items = [...identities];
  }
}

/**
 * AgentCommunicationsHub — Agnostic per-agent email & telephony orchestrator.
 * Resolves user-configured identities (dedicated per agent or shared "*"),
 * enforces outbound approval gates, and routes through pluggable channel adapters.
 */
export class AgentCommunicationsHub {
  private readonly store: IAgentIdentityStorePort;
  private readonly identities = new Map<string, AgentCommunicationIdentity>();
  private readonly emailAdapters = new Map<string, IEmailChannelAdapter>();
  private readonly telephonyAdapters = new Map<string, ITelephonyChannelAdapter>();
  private readonly pendingApprovals = new Map<string, PendingCommunicationAction>();
  private readonly history: CommunicationAuditEntry[] = [];

  constructor(store: IAgentIdentityStorePort = new InMemoryAgentIdentityStore()) {
    this.store = store;
    for (const item of this.store.loadAll()) {
      const check = validateAgentCommunicationIdentity(item);
      if (check.ok) {
        this.identities.set(check.data.agentId, check.data);
      }
    }
  }

  public registerEmailAdapter(adapter: IEmailChannelAdapter): void {
    this.emailAdapters.set(adapter.id, adapter);
  }

  public registerTelephonyAdapter(adapter: ITelephonyChannelAdapter): void {
    this.telephonyAdapters.set(adapter.id, adapter);
  }

  public assignIdentity(
    identity: Omit<AgentCommunicationIdentity, 'updatedAt'>,
  ): CommsResult<AgentCommunicationIdentity> {
    const candidate: AgentCommunicationIdentity = {
      ...identity,
      updatedAt: new Date().toISOString(),
    };
    const validated = validateAgentCommunicationIdentity(candidate);
    if (!validated.ok) return validated;
    this.identities.set(validated.data.agentId, validated.data);
    this.store.saveAll([...this.identities.values()]);
    return { ok: true, data: validated.data };
  }

  public removeIdentity(agentId: string): boolean {
    const removed = this.identities.delete(agentId);
    if (removed) {
      this.store.saveAll([...this.identities.values()]);
    }
    return removed;
  }

  public listIdentities(): readonly AgentCommunicationIdentity[] {
    return [...this.identities.values()];
  }

  /** Resolves a dedicated identity for agentId, falling back to shared "*" if configured. */
  public resolveIdentity(agentId: string): AgentCommunicationIdentity | null {
    return this.identities.get(agentId) ?? this.identities.get('*') ?? null;
  }

  public listPendingApprovals(): readonly PendingCommunicationAction[] {
    return [...this.pendingApprovals.values()];
  }

  public getHistory(): readonly CommunicationAuditEntry[] {
    return this.history;
  }

  public async readInbox(
    agentId: string,
    limit = 10,
  ): Promise<CommsResult<readonly InboundEmailMessage[]>> {
    const identity = this.resolveIdentity(agentId);
    if (!identity?.email) {
      return {
        ok: false,
        error: 'IDENTITY_NOT_CONFIGURED',
        message: `No email identity configured for agent "${agentId}".`,
      };
    }
    if (!identity.email.inboundEnabled) {
      return { ok: false, error: 'CHANNEL_DISABLED', message: 'Inbound email is disabled.' };
    }
    const adapter = this.emailAdapters.get(identity.email.providerAdapterId);
    if (!adapter) {
      return {
        ok: false,
        error: 'ADAPTER_NOT_FOUND',
        message: `Email adapter "${identity.email.providerAdapterId}" is not registered.`,
      };
    }
    try {
      const safeLimit = Math.max(1, Math.min(50, Math.round(limit)));
      const messages = await adapter.fetchInbox(identity.email, safeLimit);
      this.recordAudit(agentId, 'email', 'read_inbox', true);
      return { ok: true, data: messages };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.recordAudit(agentId, 'email', 'read_inbox', false, detail);
      return { ok: false, error: 'PROVIDER_ERROR', message: detail };
    }
  }

  public async sendEmail(
    agentId: string,
    draft: OutboundEmailDraft,
  ): Promise<CommsResult<EmailSendReceipt | PendingCommunicationAction>> {
    if (
      draft.to.length === 0 ||
      draft.to.some((addr) => !isValidEmailAddress(addr)) ||
      !draft.subject.trim() ||
      !draft.body.trim() ||
      draft.body.length > MAX_BODY_LENGTH
    ) {
      return { ok: false, error: 'INVALID_PAYLOAD', message: 'Invalid outbound email draft.' };
    }

    const identity = this.resolveIdentity(agentId);
    if (!identity?.email) {
      return {
        ok: false,
        error: 'IDENTITY_NOT_CONFIGURED',
        message: `No email identity configured for agent "${agentId}".`,
      };
    }
    if (!identity.email.outboundEnabled || identity.email.approvalPolicy === 'disabled') {
      return { ok: false, error: 'CHANNEL_DISABLED', message: 'Outbound email is disabled.' };
    }

    if (identity.email.approvalPolicy === 'confirm-outbound') {
      const pending: PendingCommunicationAction = {
        approvalId: `comm-${crypto.randomBytes(6).toString('hex')}`,
        agentId,
        kind: 'email',
        createdAt: new Date().toISOString(),
        draft,
      };
      this.pendingApprovals.set(pending.approvalId, pending);
      this.recordAudit(agentId, 'email', 'queued_approval', true, pending.approvalId);
      return { ok: true, data: pending, pendingApprovalId: pending.approvalId };
    }

    return this.executeEmailSend(agentId, identity.email, draft);
  }

  public async sendSms(
    agentId: string,
    draft: OutboundSmsDraft,
  ): Promise<CommsResult<SmsSendReceipt | PendingCommunicationAction>> {
    if (!isValidE164Number(draft.to) || !draft.body.trim() || draft.body.length > 1600) {
      return { ok: false, error: 'INVALID_PAYLOAD', message: 'Invalid SMS recipient or body.' };
    }
    const identity = this.resolveIdentity(agentId);
    if (!identity?.phone) {
      return {
        ok: false,
        error: 'IDENTITY_NOT_CONFIGURED',
        message: `No phone identity configured for agent "${agentId}".`,
      };
    }
    if (!identity.phone.smsEnabled || identity.phone.approvalPolicy === 'disabled') {
      return { ok: false, error: 'CHANNEL_DISABLED', message: 'Outbound SMS is disabled.' };
    }
    if (identity.phone.approvalPolicy === 'confirm-outbound') {
      const pending: PendingCommunicationAction = {
        approvalId: `comm-${crypto.randomBytes(6).toString('hex')}`,
        agentId,
        kind: 'sms',
        createdAt: new Date().toISOString(),
        draft,
      };
      this.pendingApprovals.set(pending.approvalId, pending);
      this.recordAudit(agentId, 'sms', 'queued_approval', true, pending.approvalId);
      return { ok: true, data: pending, pendingApprovalId: pending.approvalId };
    }
    return this.executeSmsSend(agentId, identity.phone, draft);
  }

  public async placeCall(
    agentId: string,
    draft: OutboundCallDraft,
  ): Promise<CommsResult<CallSessionReceipt | PendingCommunicationAction>> {
    if (!isValidE164Number(draft.to) || !draft.purpose.trim()) {
      return { ok: false, error: 'INVALID_PAYLOAD', message: 'Invalid call destination or purpose.' };
    }
    const identity = this.resolveIdentity(agentId);
    if (!identity?.phone) {
      return {
        ok: false,
        error: 'IDENTITY_NOT_CONFIGURED',
        message: `No phone identity configured for agent "${agentId}".`,
      };
    }
    if (!identity.phone.voiceEnabled || identity.phone.approvalPolicy === 'disabled') {
      return { ok: false, error: 'CHANNEL_DISABLED', message: 'Outbound voice calls are disabled.' };
    }
    if (identity.phone.approvalPolicy === 'confirm-outbound') {
      const pending: PendingCommunicationAction = {
        approvalId: `comm-${crypto.randomBytes(6).toString('hex')}`,
        agentId,
        kind: 'call',
        createdAt: new Date().toISOString(),
        draft,
      };
      this.pendingApprovals.set(pending.approvalId, pending);
      this.recordAudit(agentId, 'voice', 'queued_approval', true, pending.approvalId);
      return { ok: true, data: pending, pendingApprovalId: pending.approvalId };
    }
    return this.executePlaceCall(agentId, identity.phone, draft);
  }

  public async sendDtmf(agentId: string, callId: string, digits: string): Promise<CommsResult<{ readonly ok: boolean }>> {
    if (!callId.trim() || !isValidDtmfSequence(digits)) {
      return { ok: false, error: 'INVALID_PAYLOAD', message: 'Invalid callId or DTMF digits.' };
    }
    const identity = this.resolveIdentity(agentId);
    if (!identity?.phone) {
      return { ok: false, error: 'IDENTITY_NOT_CONFIGURED', message: 'Phone identity not configured.' };
    }
    const adapter = this.telephonyAdapters.get(identity.phone.providerAdapterId);
    if (!adapter || !adapter.sendDtmf) {
      return { ok: false, error: 'ADAPTER_NOT_FOUND', message: 'DTMF adapter not available.' };
    }
    try {
      const result = await adapter.sendDtmf(callId, digits.trim());
      return { ok: true, data: result };
    } catch (error) {
      return {
        ok: false,
        error: 'PROVIDER_ERROR',
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  public async approvePendingAction(
    approvalId: string,
  ): Promise<CommsResult<EmailSendReceipt | SmsSendReceipt | CallSessionReceipt>> {
    const pending = this.pendingApprovals.get(approvalId);
    if (!pending) {
      return { ok: false, error: 'APPROVAL_NOT_FOUND', message: `Approval "${approvalId}" not found.` };
    }
    this.pendingApprovals.delete(approvalId);
    const identity = this.resolveIdentity(pending.agentId);

    if (pending.kind === 'email') {
      if (!identity?.email) {
        return { ok: false, error: 'IDENTITY_NOT_CONFIGURED', message: 'Email identity missing.' };
      }
      return this.executeEmailSend(pending.agentId, identity.email, pending.draft);
    }
    if (!identity?.phone) {
      return { ok: false, error: 'IDENTITY_NOT_CONFIGURED', message: 'Phone identity missing.' };
    }
    if (pending.kind === 'sms') {
      return this.executeSmsSend(pending.agentId, identity.phone, pending.draft);
    }
    return this.executePlaceCall(pending.agentId, identity.phone, pending.draft);
  }

  public rejectPendingAction(approvalId: string): boolean {
    return this.pendingApprovals.delete(approvalId);
  }

  private async executeEmailSend(
    agentId: string,
    config: NonNullable<AgentCommunicationIdentity['email']>,
    draft: OutboundEmailDraft,
  ): Promise<CommsResult<EmailSendReceipt>> {
    const adapter = this.emailAdapters.get(config.providerAdapterId);
    if (!adapter) {
      return {
        ok: false,
        error: 'ADAPTER_NOT_FOUND',
        message: `Email adapter "${config.providerAdapterId}" is not registered.`,
      };
    }
    try {
      const receipt = await adapter.sendEmail(config, draft);
      this.recordAudit(agentId, 'email', 'send_email', true, receipt.messageId);
      return { ok: true, data: receipt };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.recordAudit(agentId, 'email', 'send_email', false, detail);
      return { ok: false, error: 'PROVIDER_ERROR', message: detail };
    }
  }

  private async executeSmsSend(
    agentId: string,
    config: NonNullable<AgentCommunicationIdentity['phone']>,
    draft: OutboundSmsDraft,
  ): Promise<CommsResult<SmsSendReceipt>> {
    const adapter = this.telephonyAdapters.get(config.providerAdapterId);
    if (!adapter) {
      return {
        ok: false,
        error: 'ADAPTER_NOT_FOUND',
        message: `Telephony adapter "${config.providerAdapterId}" is not registered.`,
      };
    }
    try {
      const receipt = await adapter.sendSms(config, draft);
      this.recordAudit(agentId, 'sms', 'send_sms', true, receipt.messageId);
      return { ok: true, data: receipt };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.recordAudit(agentId, 'sms', 'send_sms', false, detail);
      return { ok: false, error: 'PROVIDER_ERROR', message: detail };
    }
  }

  private async executePlaceCall(
    agentId: string,
    config: NonNullable<AgentCommunicationIdentity['phone']>,
    draft: OutboundCallDraft,
  ): Promise<CommsResult<CallSessionReceipt>> {
    const adapter = this.telephonyAdapters.get(config.providerAdapterId);
    if (!adapter) {
      return {
        ok: false,
        error: 'ADAPTER_NOT_FOUND',
        message: `Telephony adapter "${config.providerAdapterId}" is not registered.`,
      };
    }
    try {
      const receipt = await adapter.placeCall(config, draft);
      this.recordAudit(agentId, 'voice', 'place_call', true, receipt.callId);
      return { ok: true, data: receipt };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.recordAudit(agentId, 'voice', 'place_call', false, detail);
      return { ok: false, error: 'PROVIDER_ERROR', message: detail };
    }
  }

  private recordAudit(
    agentId: string,
    channel: CommunicationAuditEntry['channel'],
    action: string,
    ok: boolean,
    detail?: string,
  ): void {
    this.history.unshift({
      timestamp: new Date().toISOString(),
      agentId,
      channel,
      action,
      ok,
      detail,
    });
    if (this.history.length > MAX_HISTORY_ENTRIES) {
      this.history.length = MAX_HISTORY_ENTRIES;
    }
  }
}
