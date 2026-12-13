import { ipcMain } from 'electron';
import type {
  Channel,
  ConversationHistoryPage,
  ConversationId,
  Message,
  OrgId,
  SessionId,
  UserId,
} from '@zavorth/gateway-client-core';
import {
  IPC_CHANNELS,
  type SavedMessageRecord,
  type SavedSessionRecord,
  type SessionDeletePayload,
  type SessionSavePayload,
  type SessionUpdateMetaPayload,
} from '../../../src/core/contracts/IpcContracts.js';
import { migrateLegacyGroupsToChannels } from './LegacyGroupMigration.js';
import { SqliteConversationRepository } from './SqliteConversationRepository.js';
import {
  parseBackupDestination,
  parseChannel,
  parseChannelReads,
  parseMessage,
  parseMessageListQuery,
  parseOutboxLeaseClaim,
  parseOutboxReconciliationMark,
  parsePresence,
  parseRecoverableLimit,
  parseRetentionQuery,
  parseSubmissionCompletion,
  parseSubmissionFailure,
  parseSubmissionStart,
  parseThreadReads,
  requireRecord,
  requiredString,
  timestamp,
} from './ConversationValidation.js';

export const PERSONAL_ORG_ID = 'org-personal' as OrgId;
export const LOCAL_USER_ID = 'user-local' as UserId;

type IpcHandler = (payload: unknown) => unknown;

export interface ConversationBridgeOptions {
  readonly databasePath: string;
  readonly legacyGroupsPath: string;
}

export function createConversationIpcHandlers(
  repository: SqliteConversationRepository,
): ReadonlyMap<string, IpcHandler> {
  const handlers = new Map<string, IpcHandler>([
    [IPC_CHANNELS.CONVERSATION_SUBMISSION_BEGIN, (payload) =>
      repository.beginSubmission(parseSubmissionStart(payload))],
    [IPC_CHANNELS.CONVERSATION_SUBMISSION_COMPLETE, (payload) => {
      repository.completeSubmission(parseSubmissionCompletion(payload));
    }],
    [IPC_CHANNELS.CONVERSATION_SUBMISSION_FAIL, (payload) => {
      repository.failSubmission(parseSubmissionFailure(payload));
    }],
    [IPC_CHANNELS.CONVERSATION_OUTBOX_CLAIM, (payload) =>
      repository.claimOutboxSubmission(parseOutboxLeaseClaim(payload))],
    [IPC_CHANNELS.CONVERSATION_OUTBOX_MARK_RECONCILIATION, (payload) => {
      repository.markSubmissionNeedsReconciliation(parseOutboxReconciliationMark(payload));
    }],
    [IPC_CHANNELS.CONVERSATION_OUTBOX_LIST_RECOVERABLE, (payload) => {
      const input = requireRecord(payload, 'recoverableQuery');
      return repository.listRecoverableSubmissions(
        requiredString(input.orgId, 'recoverableQuery.orgId') as OrgId,
        timestamp(input.now, 'recoverableQuery.now'),
        parseRecoverableLimit(input.limit),
      );
    }],
    [IPC_CHANNELS.CONVERSATION_CHANNEL_UPSERT, (payload) => {
      repository.upsertChannel(parseChannel(payload));
    }],
    [IPC_CHANNELS.CONVERSATION_CHANNEL_LIST, (payload) =>
      repository.listChannels(orgId(payload))],
    [IPC_CHANNELS.CONVERSATION_MESSAGE_UPSERT, (payload) => {
      repository.upsertMessage(parseMessage(payload));
    }],
    [IPC_CHANNELS.CONVERSATION_MESSAGE_LIST, (payload) =>
      repository.listMessages(parseMessageListQuery(payload))],
    [IPC_CHANNELS.CONVERSATION_MESSAGE_PAGE, (payload) =>
      repository.listMessagesPage(parseMessageListQuery(payload))],
    [IPC_CHANNELS.CONVERSATION_BACKUP_EXPORT, (payload) => {
      const input = requireRecord(payload, 'backupExport');
      return repository.exportBackup(parseBackupDestination(input.destinationPath));
    }],
    [IPC_CHANNELS.CONVERSATION_SUBMISSION_PRUNE, (payload) =>
      repository.pruneCompletedSubmissions(parseRetentionQuery(payload))],
    [IPC_CHANNELS.CONVERSATION_CHANNEL_READS_UPSERT, (payload) => {
      repository.upsertChannelReads(parseChannelReads(payload));
    }],
    [IPC_CHANNELS.CONVERSATION_CHANNEL_READS_GET, (payload) => {
      const input = requireRecord(payload, 'channelReadsQuery');
      return repository.getChannelReads(
        requiredString(input.orgId, 'channelReadsQuery.orgId') as OrgId,
        requiredString(input.channelId, 'channelReadsQuery.channelId') as ConversationId,
        requiredString(input.userId, 'channelReadsQuery.userId') as UserId,
      );
    }],
    [IPC_CHANNELS.CONVERSATION_THREAD_READS_UPSERT, (payload) => {
      repository.upsertThreadReads(parseThreadReads(payload));
    }],
    [IPC_CHANNELS.CONVERSATION_THREAD_READS_GET, (payload) => {
      const input = requireRecord(payload, 'threadReadsQuery');
      return repository.getThreadReads(
        requiredString(input.orgId, 'threadReadsQuery.orgId') as OrgId,
        requiredString(input.channelId, 'threadReadsQuery.channelId') as ConversationId,
        requiredString(input.threadId, 'threadReadsQuery.threadId'),
        requiredString(input.userId, 'threadReadsQuery.userId') as UserId,
      );
    }],
    [IPC_CHANNELS.CONVERSATION_PRESENCE_UPSERT, (payload) => {
      repository.upsertPresence(parsePresence(payload));
    }],
    [IPC_CHANNELS.CONVERSATION_PRESENCE_LIST, (payload) => repository.listPresence(orgId(payload))],
    [IPC_CHANNELS.SESSION_LIST_ALL, () => listSavedSessions(repository)],
    [IPC_CHANNELS.SESSION_SAVE, (payload) => saveSession(repository, payload)],
    [IPC_CHANNELS.SESSION_DELETE, (payload) => deleteSession(repository, payload)],
    [IPC_CHANNELS.SESSION_UPDATE_META, (payload) => updateSessionMeta(repository, payload)],
  ]);
  return handlers;
}

export function registerConversationBridge(
  options: ConversationBridgeOptions,
): { readonly repository: SqliteConversationRepository; readonly cleanup: () => void } {
  const repository = new SqliteConversationRepository(options.databasePath);
  const registeredChannels: string[] = [];
  const handlers = createConversationIpcHandlers(repository);
  let maintenanceTimer: ReturnType<typeof setInterval> | null = null;
  const runMaintenance = () => {
    try {
      repository.pruneCompletedSubmissions({ olderThanMs: 7 * 24 * 60 * 60 * 1_000 });
    } catch (error: unknown) {
      console.warn('[ConversationBridge] Failed to prune completed submissions:', error);
    }
  };
  try {
    migrateLegacyGroupsToChannels(repository, options.legacyGroupsPath, PERSONAL_ORG_ID, LOCAL_USER_ID);
    runMaintenance();
    maintenanceTimer = setInterval(runMaintenance, 6 * 60 * 60 * 1_000);
    maintenanceTimer.unref?.();
    for (const [channel, handler] of handlers) {
      ipcMain.handle(channel, (_event, payload: unknown) => handler(payload));
      registeredChannels.push(channel);
    }
  } catch (error: unknown) {
    if (maintenanceTimer) clearInterval(maintenanceTimer);
    for (const channel of registeredChannels) ipcMain.removeHandler(channel);
    repository.close();
    throw error;
  }
  return {
    repository,
    cleanup: () => {
      if (maintenanceTimer) clearInterval(maintenanceTimer);
      for (const channel of handlers.keys()) ipcMain.removeHandler(channel);
      repository.close();
    },
  };
}

function listSavedSessions(repository: SqliteConversationRepository): readonly SavedSessionRecord[] {
  return repository.listChannels(PERSONAL_ORG_ID)
    .filter((channel) => channel.kind === 'dm')
    .map((channel) => savedSession(
      channel,
      repository.listMessagesPage({ orgId: channel.orgId, channelId: channel.id, limit: 1_000 }),
    ));
}

function saveSession(repository: SqliteConversationRepository, payload: unknown): { success: boolean } {
  const input = requireRecord(payload, 'sessionSave') as unknown as SessionSavePayload;
  const record = requireRecord(input.session, 'sessionSave.session');
  const channel = channelFromSavedSession(record);
  const rawMessages = record.messages;
  if (!Array.isArray(rawMessages)) throw new Error('sessionSave.session.messages must be an array.');
  const messages = rawMessages.map((value) => messageFromSavedRecord(value, channel));
  repository.saveSession(channel, messages);
  return { success: true };
}

function deleteSession(repository: SqliteConversationRepository, payload: unknown): { success: boolean } {
  const input = requireRecord(payload, 'sessionDelete') as unknown as SessionDeletePayload;
  repository.deleteChannel(
    PERSONAL_ORG_ID,
    requiredString(input.sessionId, 'sessionDelete.sessionId') as ConversationId,
  );
  return { success: true };
}

function updateSessionMeta(repository: SqliteConversationRepository, payload: unknown): { success: boolean } {
  const input = requireRecord(payload, 'sessionUpdateMeta') as unknown as SessionUpdateMetaPayload;
  const id = requiredString(input.sessionId, 'sessionUpdateMeta.sessionId') as ConversationId;
  if (input.isPinned !== undefined && typeof input.isPinned !== 'boolean') {
    throw new Error('sessionUpdateMeta.isPinned must be a boolean.');
  }
  const existing = repository.listChannels(PERSONAL_ORG_ID).find((channel) => channel.id === id);
  const now = Date.now();
  const metadata = {
    ...(existing?.metadata ?? {}),
    ...(input.projectId === undefined ? {} : { projectId: requiredString(input.projectId, 'sessionUpdateMeta.projectId') }),
    ...(input.isPinned === undefined ? {} : { isPinned: input.isPinned }),
  };
  const channel: Channel = existing
    ? {
        ...existing,
        name: input.title === undefined ? existing.name : requiredString(input.title, 'sessionUpdateMeta.title', 2_000),
        metadata,
        updatedAt: now,
      }
    : {
        id,
        orgId: PERSONAL_ORG_ID,
        backend: 'local',
        kind: 'dm',
        name: input.title === undefined ? id : requiredString(input.title, 'sessionUpdateMeta.title', 2_000),
        visibility: 'private',
        audienceRoleIds: [],
        memberSessionIds: [id as unknown as SessionId],
        sessionId: id as unknown as SessionId,
        dmKey: `u:${LOCAL_USER_ID}|a:${id}`,
        createdByUserId: LOCAL_USER_ID,
        createdAt: now,
        updatedAt: now,
        metadata,
      };
  repository.upsertChannel(channel);
  return { success: true };
}

function channelFromSavedSession(value: unknown): Channel {
  const record = requireRecord(value, 'savedSession');
  const id = requiredString(record.id, 'savedSession.id');
  const createdAt = timestamp(record.createdAt, 'savedSession.createdAt');
  return parseChannel({
    id,
    orgId: requiredString(record.orgId, 'savedSession.orgId'),
    backend: record.backend ?? 'local',
    kind: 'dm',
    name: requiredString(record.title, 'savedSession.title', 2_000),
    visibility: 'private',
    audienceRoleIds: [],
    memberSessionIds: [id],
    sessionId: id,
    dmKey: `u:${LOCAL_USER_ID}|a:${id}`,
    createdByUserId: LOCAL_USER_ID,
    createdAt,
    updatedAt: timestamp(record.updatedAt, 'savedSession.updatedAt'),
    metadata: {
      ...(record.projectId === undefined ? {} : { projectId: record.projectId }),
      isPinned: record.isPinned === true,
      ...(record.modelId === undefined ? {} : { modelId: record.modelId }),
      ...(record.cwd === undefined ? {} : { cwd: record.cwd }),
    },
  });
}

function messageFromSavedRecord(value: unknown, channel: Channel): Message {
  const record = requireRecord(value, 'savedMessage');
  const metadata = {
    ...jsonObject(record.metadataJson, 'savedMessage.metadataJson'),
    ...(record.thoughts === undefined ? {} : { thoughts: record.thoughts }),
    ...(record.toolCallsJson === undefined ? {} : { toolCalls: jsonValue(record.toolCallsJson) }),
  };
  return parseMessage({
    id: requiredString(record.id, 'savedMessage.id'),
    orgId: requiredString(record.orgId, 'savedMessage.orgId'),
    channelId: channel.id,
    clientId: record.clientId,
    author: record.author ?? defaultAuthor(String(record.role), channel),
    role: record.role,
    body: requiredString(record.content, 'savedMessage.content', 2_000_000, true),
    createdAt: timestamp(record.timestamp, 'savedMessage.timestamp'),
    updatedAt: timestamp(record.timestamp, 'savedMessage.timestamp'),
    metadata,
  });
}

function savedSession(channel: Channel, history: ConversationHistoryPage): SavedSessionRecord {
  const metadata = channel.metadata ?? {};
  return {
    id: channel.id,
    orgId: channel.orgId,
    backend: channel.backend,
    ...(typeof metadata.projectId === 'string' ? { projectId: metadata.projectId } : {}),
    title: channel.name,
    isPinned: metadata.isPinned === true,
    createdAt: channel.createdAt,
    updatedAt: channel.updatedAt,
    ...(typeof metadata.modelId === 'string' ? { modelId: metadata.modelId } : {}),
    ...(typeof metadata.cwd === 'string' ? { cwd: metadata.cwd } : {}),
    messages: history.messages.map((message) => savedMessage(message)),
    history: {
      hasMore: history.hasMore,
      nextBefore: history.nextBefore,
    },
  };
}

function savedMessage(message: Message): SavedMessageRecord {
  const metadata = message.metadata ?? {};
  return {
    id: message.id,
    orgId: message.orgId,
    sessionId: message.channelId,
    role: message.role,
    content: message.body,
    timestamp: message.createdAt,
    ...(message.clientId ? { clientId: message.clientId } : {}),
    author: message.author,
    ...(typeof metadata.thoughts === 'string' ? { thoughts: metadata.thoughts } : {}),
    ...(metadata.toolCalls === undefined ? {} : { toolCallsJson: JSON.stringify(metadata.toolCalls) }),
    metadataJson: JSON.stringify(metadata),
  };
}

function defaultAuthor(role: string, channel: Channel): Message['author'] {
  if (role === 'user') return { type: 'person', id: LOCAL_USER_ID };
  if (role === 'system') return { type: 'system', id: 'system' };
  return { type: 'agent', id: channel.sessionId ?? channel.id };
}

function orgId(payload: unknown): OrgId {
  return requiredString(requireRecord(payload, 'organizationQuery').orgId, 'organizationQuery.orgId') as OrgId;
}

function jsonObject(value: unknown, label: string): Record<string, unknown> {
  if (value === undefined) return {};
  if (typeof value !== 'string') throw new Error(`${label} must be JSON text.`);
  return requireRecord(JSON.parse(value) as unknown, label);
}

function jsonValue(value: unknown): unknown {
  if (typeof value !== 'string') throw new Error('A saved JSON field must be text.');
  return JSON.parse(value) as unknown;
}
