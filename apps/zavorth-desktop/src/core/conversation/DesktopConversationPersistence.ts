import type {
  Channel,
  ChannelReads,
  ConversationBackupResult,
  ConversationHistoryPage,
  ConversationId,
  ConversationMessageListQuery,
  ConversationOutboxRecord,
  ConversationPersistencePort,
  ConversationRetentionQuery,
  ConversationRetentionResult,
  ConversationSubmissionBegin,
  ConversationSubmissionCompletion,
  ConversationSubmissionFailure,
  ConversationSubmissionStart,
  Message,
  OrgId,
  OutboxLeaseClaim,
  OutboxReconciliationMark,
  Presence,
  ThreadReads,
  UserId,
} from '@zavorth/gateway-client-core';
import { IPC_CHANNELS } from '../../../electron/bridge/IpcContracts.js';
import { desktopBridge, type DesktopBridge } from '../bridge/DesktopBridge.js';

export class IpcConversationPersistence implements ConversationPersistencePort {
  readonly #bridge: Pick<DesktopBridge, 'sendIpc'>;

  constructor(bridge: Pick<DesktopBridge, 'sendIpc'>) {
    this.#bridge = bridge;
  }

  async beginSubmission(input: ConversationSubmissionStart): Promise<ConversationSubmissionBegin> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_SUBMISSION_BEGIN, input);
  }

  async completeSubmission(input: ConversationSubmissionCompletion): Promise<void> {
    await this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_SUBMISSION_COMPLETE, input);
  }

  async failSubmission(input: ConversationSubmissionFailure): Promise<void> {
    await this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_SUBMISSION_FAIL, input);
  }

  async claimOutboxSubmission(input: OutboxLeaseClaim): Promise<ConversationOutboxRecord | null> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_OUTBOX_CLAIM, input);
  }

  async markSubmissionNeedsReconciliation(input: OutboxReconciliationMark): Promise<void> {
    await this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_OUTBOX_MARK_RECONCILIATION, input);
  }

  async listRecoverableSubmissions(
    orgId: OrgId,
    now: number,
    limit?: number,
  ): Promise<readonly ConversationOutboxRecord[]> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_OUTBOX_LIST_RECOVERABLE, {
      orgId,
      now,
      ...(limit === undefined ? {} : { limit }),
    });
  }

  async upsertChannel(channel: Channel): Promise<void> {
    await this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_CHANNEL_UPSERT, channel);
  }

  async listChannels(orgId: OrgId): Promise<readonly Channel[]> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_CHANNEL_LIST, { orgId });
  }

  async upsertMessage(message: Message): Promise<void> {
    await this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_MESSAGE_UPSERT, message);
  }

  async listMessages(query: ConversationMessageListQuery): Promise<readonly Message[]> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_MESSAGE_LIST, query);
  }

  async listMessagesPage(query: ConversationMessageListQuery): Promise<ConversationHistoryPage> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_MESSAGE_PAGE, query);
  }

  async exportBackup(destinationPath: string): Promise<ConversationBackupResult> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_BACKUP_EXPORT, { destinationPath });
  }

  async pruneCompletedSubmissions(
    query: ConversationRetentionQuery,
  ): Promise<ConversationRetentionResult> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_SUBMISSION_PRUNE, query);
  }

  async upsertChannelReads(reads: ChannelReads): Promise<void> {
    await this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_CHANNEL_READS_UPSERT, reads);
  }

  async getChannelReads(
    orgId: OrgId,
    channelId: ConversationId,
    userId: UserId,
  ): Promise<ChannelReads | null> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_CHANNEL_READS_GET, { orgId, channelId, userId });
  }

  async upsertThreadReads(reads: ThreadReads): Promise<void> {
    await this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_THREAD_READS_UPSERT, reads);
  }

  async getThreadReads(
    orgId: OrgId,
    channelId: ConversationId,
    threadId: string,
    userId: UserId,
  ): Promise<ThreadReads | null> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_THREAD_READS_GET, {
      orgId,
      channelId,
      threadId,
      userId,
    });
  }

  async upsertPresence(presence: Presence): Promise<void> {
    await this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_PRESENCE_UPSERT, presence);
  }

  async listPresence(orgId: OrgId): Promise<readonly Presence[]> {
    return this.#bridge.sendIpc(IPC_CHANNELS.CONVERSATION_PRESENCE_LIST, { orgId });
  }
}

export const desktopConversationPersistence: ConversationPersistencePort | undefined =
  desktopBridge.isElectron ? new IpcConversationPersistence(desktopBridge) : undefined;
