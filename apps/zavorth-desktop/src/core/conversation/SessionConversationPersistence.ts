import type { Channel, ClientId, Message } from '@zavorth/gateway-client-core';
import type { WorkspaceMessage, WorkspaceSession } from '../session/types.js';
import { resolveConversationBackend } from '../session/sessionOwnerStamp.js';
import { getWorkspaceGatewayPort } from '../gateway/IWorkspaceGatewayPort.js';
import { desktopConversationPersistence } from './DesktopConversationPersistence.js';
import { channelForTarget } from './ConversationRecordFactory.js';
import {
  createDirectConversationTarget,
  LOCAL_USER_ID,
  PERSONAL_ORG_ID,
  selectedConversationStore,
} from './ConversationStore.js';
import { rendererLogger } from '../logging/rendererLogger.js';

const persistenceQueues = new Map<string, Promise<void>>();
const ensuredChannels = new Set<string>();

export function queueWorkspaceMessagePersistence(
  session: WorkspaceSession,
  message: WorkspaceMessage,
  clientId?: ClientId,
): Promise<void> {
  const persistence = desktopConversationPersistence;
  if (!persistence) return Promise.resolve();
  const previous = persistenceQueues.get(session.id) ?? Promise.resolve();
  const operation = previous.catch(() => {}).then(async () => {
    if (!ensuredChannels.has(session.id)) {
      await persistence.upsertChannel(channelForWorkspaceSession(session));
      ensuredChannels.add(session.id);
    }
    await persistence.upsertMessage(messageForWorkspace(session, message, clientId));
  });
  persistenceQueues.set(session.id, operation);
  void operation.catch((error: unknown) => {
    rendererLogger.error(`[SessionPersistence] Failed to persist a message for "${session.id}":`, error);
  });
  return operation;
}

export async function flushWorkspaceMessagePersistence(sessionId: string): Promise<void> {
  await persistenceQueues.get(sessionId);
}

export function forgetWorkspaceSessionPersistence(sessionId: string): void {
  ensuredChannels.delete(sessionId);
  persistenceQueues.delete(sessionId);
}

function channelForWorkspaceSession(session: WorkspaceSession): Channel {
  const selected = selectedConversationStore.get();
  const backend = resolveConversationBackend(
    session.owner,
    getWorkspaceGatewayPort().isLive(),
  );
  const target =
    selected?.kind === 'direct' && selected.id === session.id && selected.backend === backend
      ? selected
      : createDirectConversationTarget({
          id: session.id,
          backend,
          orgId: PERSONAL_ORG_ID,
        });
  return {
    ...channelForTarget(target, LOCAL_USER_ID, session.createdAt),
    name: session.title,
    updatedAt: session.updatedAt,
    metadata: {
      ...(session.workspaceId ? { projectId: session.workspaceId } : {}),
      isPinned: session.isPinned,
      ...(session.botId ? { botId: session.botId } : {}),
      backend: target.backend,
    },
  };
}

function messageForWorkspace(
  session: WorkspaceSession,
  message: WorkspaceMessage,
  clientId?: ClientId,
): Message {
  const { id, role, content, timestamp, ...metadata } = message;
  return {
    id: id as Message['id'],
    orgId: PERSONAL_ORG_ID,
    channelId: session.id as Channel['id'],
    ...(clientId ? { clientId } : {}),
    author: messageAuthor(session, role),
    role,
    body: content,
    createdAt: timestamp,
    updatedAt: Date.now(),
    metadata,
  };
}

function messageAuthor(session: WorkspaceSession, role: WorkspaceMessage['role']): Message['author'] {
  if (role === 'user') return { type: 'person', id: LOCAL_USER_ID };
  if (role === 'system') return { type: 'system', id: 'system' };
  return { type: 'agent', id: session.botId || session.id };
}
