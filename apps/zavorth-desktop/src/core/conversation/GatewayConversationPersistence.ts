import type {
  ClientId,
  ConversationHistoryPage,
  ConversationTarget,
  GroupSummary,
  Message,
  SessionId,
} from '@zavorth/gateway-client-core';
import type { ChatMessage } from '../gateway/GatewayStores.js';
import { desktopConversationPersistence } from './DesktopConversationPersistence.js';
import { channelForTarget } from './ConversationRecordFactory.js';
import { LOCAL_USER_ID, PERSONAL_ORG_ID } from './ConversationStore.js';
import { rendererLogger } from '../logging/rendererLogger.js';

const persistenceQueues = new Map<string, Promise<void>>();
const ensuredChannels = new Set<string>();

export async function loadGatewayMessagePage(target: ConversationTarget): Promise<ConversationHistoryPage> {
  const persistence = desktopConversationPersistence;
  if (!persistence) return { messages: [], hasMore: false, nextBefore: null };
  await persistenceQueues.get(target.id);
  return persistence.listMessagesPage({ orgId: target.orgId, channelId: target.id, limit: 1_000 });
}

export function queueGatewayMessagePersistence(
  target: ConversationTarget,
  message: ChatMessage,
  clientId?: ClientId,
): Promise<void> {
  return enqueue(target, async (persistence) => {
    await persistence.upsertMessage(messageForGateway(target, message, clientId));
  });
}

export function queueGatewaySnapshotPersistence(
  target: ConversationTarget,
  messages: readonly ChatMessage[],
): Promise<void> {
  return enqueue(target, async (persistence) => {
    for (const message of messages) {
      await persistence.upsertMessage(messageForGateway(target, message));
    }
  });
}

export function queueGatewayGroupPersistence(group: GroupSummary): Promise<void> {
  const target: ConversationTarget = {
    id: String(group.id) as ConversationTarget['id'],
    orgId: PERSONAL_ORG_ID,
    backend: 'gateway',
    kind: 'channel',
    groupId: group.id,
    memberSessionIds: group.sessionIds,
  };
  return enqueue(target, async (persistence) => {
    await persistence.upsertChannel({
      ...channelForTarget(target, LOCAL_USER_ID, Date.parse(group.createdAt)),
      name: group.name,
      routing: group.routing,
      leaderSessionId: group.leaderSessionId,
      updatedAt: Date.parse(group.updatedAt),
    });
  });
}

function enqueue(
  target: ConversationTarget,
  write: (persistence: NonNullable<typeof desktopConversationPersistence>) => Promise<void>,
): Promise<void> {
  const persistence = desktopConversationPersistence;
  if (!persistence) return Promise.resolve();
  const previous = persistenceQueues.get(target.id) ?? Promise.resolve();
  const operation = previous.catch(() => {}).then(async () => {
    if (!ensuredChannels.has(target.id)) {
      await persistence.upsertChannel(channelForTarget(target, LOCAL_USER_ID));
      ensuredChannels.add(target.id);
    }
    await write(persistence);
  });
  persistenceQueues.set(target.id, operation);
  void operation.catch((error: unknown) => {
    rendererLogger.error(`[GatewayPersistence] Failed to persist conversation "${target.id}":`, error);
  });
  return operation;
}

function messageForGateway(
  target: ConversationTarget,
  message: ChatMessage,
  clientId?: ClientId,
): Message {
  return {
    id: message.id as Message['id'],
    orgId: target.orgId,
    channelId: target.id,
    ...(clientId ? { clientId } : {}),
    author: gatewayAuthor(message),
    role: message.role,
    body: message.content,
    createdAt: message.timestamp,
    updatedAt: Date.now(),
    metadata: {
      ...(message.author ? { sourceSessionId: message.author } : {}),
      ...(message.toolCalls ? { toolCalls: message.toolCalls } : {}),
      ...(message.thoughts ? { thoughts: message.thoughts } : {}),
    },
  };
}

function gatewayAuthor(message: ChatMessage): Message['author'] {
  if (message.role === 'user') return { type: 'person', id: LOCAL_USER_ID };
  if (message.role === 'system') return { type: 'system', id: 'system' };
  return { type: 'agent', id: message.author ?? 'agent' };
}

export function messageFromPersistence(message: Message): ChatMessage {
  const metadata = message.metadata ?? {};
  return {
    id: message.id,
    role: message.role,
    content: message.body,
    timestamp: message.createdAt,
    ...(message.author.type === 'agent' ? { author: message.author.id as SessionId } : {}),
    ...(Array.isArray(metadata.toolCalls) ? { toolCalls: metadata.toolCalls } : {}),
    ...(typeof metadata.thoughts === 'string' ? { thoughts: metadata.thoughts } : {}),
  };
}
