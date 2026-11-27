import type {
  Channel,
  ChannelReads,
  ClientId,
  ConversationId,
  Message,
  OrgId,
  Presence,
  ThreadReads,
  UserId,
} from './protocol.js';

export type ConversationSubmissionState =
  | 'pending'
  | 'dispatching'
  | 'completed'
  | 'failed'
  | 'needs_reconciliation';

export interface ConversationSubmissionKey {
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly clientId: ClientId;
}

export interface ConversationSubmissionStart {
  readonly key: ConversationSubmissionKey;
  readonly channel: Channel;
  readonly message: Message;
  readonly fingerprint: string;
  readonly createdAt: number;
  readonly payloadJson?: string;
}

export type ConversationSubmissionBegin =
  | { readonly status: 'started' }
  | { readonly status: 'replay'; readonly resultJson: string }
  | { readonly status: 'pending' }
  | { readonly status: 'failed'; readonly error: string }
  | { readonly status: 'conflict' };

export interface ConversationSubmissionCompletion {
  readonly key: ConversationSubmissionKey;
  readonly resultJson: string;
  readonly updatedAt: number;
  readonly workerId?: string;
}

export interface ConversationSubmissionFailure {
  readonly key: ConversationSubmissionKey;
  readonly error: string;
  readonly updatedAt: number;
  readonly workerId?: string;
}

export interface ConversationHistoryCursor {
  readonly createdAt: number;
  readonly id: string;
}

export interface ConversationMessageListQuery {
  readonly orgId: OrgId;
  readonly channelId: ConversationId;
  readonly limit?: number;
  readonly before?: ConversationHistoryCursor;
}

export interface ConversationHistoryPage {
  readonly messages: readonly Message[];
  readonly hasMore: boolean;
  readonly nextBefore: ConversationHistoryCursor | null;
}

export interface ConversationBackupResult {
  readonly path: string;
  readonly exportedAt: number;
}

export interface ConversationRetentionQuery {
  readonly olderThanMs: number;
  readonly now?: number;
}

export interface ConversationRetentionResult {
  readonly deletedCount: number;
}

export interface ConversationOutboxRecord {
  readonly key: ConversationSubmissionKey;
  readonly fingerprint: string;
  readonly state: ConversationSubmissionState;
  readonly attemptCount: number;
  readonly nextAttemptAt: number | null;
  readonly leaseOwner: string | null;
  readonly leaseExpiresAt: number | null;
  readonly resultJson: string | null;
  readonly error: string | null;
  readonly payloadJson: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface OutboxLeaseClaim {
  readonly key: ConversationSubmissionKey;
  readonly workerId: string;
  readonly leaseDurationMs: number;
  readonly now: number;
}

export interface OutboxReconciliationMark {
  readonly key: ConversationSubmissionKey;
  readonly workerId: string;
  readonly error: string;
  readonly nextAttemptAt: number;
  readonly updatedAt: number;
}

/** Storage seam shared by the renderer adapter and the main-process repository. */
export interface ConversationPersistencePort {
  beginSubmission(input: ConversationSubmissionStart): Promise<ConversationSubmissionBegin>;
  completeSubmission(input: ConversationSubmissionCompletion): Promise<void>;
  failSubmission(input: ConversationSubmissionFailure): Promise<void>;
  claimOutboxSubmission(input: OutboxLeaseClaim): Promise<ConversationOutboxRecord | null>;
  markSubmissionNeedsReconciliation(input: OutboxReconciliationMark): Promise<void>;
  listRecoverableSubmissions(orgId: OrgId, now: number, limit?: number): Promise<readonly ConversationOutboxRecord[]>;
  upsertChannel(channel: Channel): Promise<void>;
  listChannels(orgId: OrgId): Promise<readonly Channel[]>;
  upsertMessage(message: Message): Promise<void>;
  listMessages(query: ConversationMessageListQuery): Promise<readonly Message[]>;
  listMessagesPage(query: ConversationMessageListQuery): Promise<ConversationHistoryPage>;
  exportBackup(destinationPath: string): Promise<ConversationBackupResult>;
  pruneCompletedSubmissions(query: ConversationRetentionQuery): Promise<ConversationRetentionResult>;
  upsertChannelReads(reads: ChannelReads): Promise<void>;
  getChannelReads(
    orgId: OrgId,
    channelId: ConversationId,
    userId: UserId,
  ): Promise<ChannelReads | null>;
  upsertThreadReads(reads: ThreadReads): Promise<void>;
  getThreadReads(
    orgId: OrgId,
    channelId: ConversationId,
    threadId: string,
    userId: UserId,
  ): Promise<ThreadReads | null>;
  upsertPresence(presence: Presence): Promise<void>;
  listPresence(orgId: OrgId): Promise<readonly Presence[]>;
}
