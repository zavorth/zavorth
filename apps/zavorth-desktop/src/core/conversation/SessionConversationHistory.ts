import type { ConversationPersistencePort, Message } from '@zavorth/gateway-client-core';
import { botSessionsStore, findSessionById, sessionsStore } from '../session/SessionBus.js';
import type { WorkspaceMessage, WorkspaceSession } from '../session/types.js';
import { resolveConversationBackend } from '../session/sessionOwnerStamp.js';
import { getWorkspaceGatewayPort } from '../gateway/IWorkspaceGatewayPort.js';
import { createDirectConversationTarget, selectedConversationStore } from './ConversationStore.js';
import {
  loadOlderConversationHistory,
  type ConversationHistoryTarget,
} from './ConversationHistoryStore.js';

type HistoryPersistence = Pick<ConversationPersistencePort, 'listMessagesPage'>;

export function conversationTargetForSession(sessionId: string): ConversationHistoryTarget {
  const selected = selectedConversationStore.get();
  const session = findSessionById(sessionId);
  const backend = resolveConversationBackend(
    session?.owner,
    getWorkspaceGatewayPort().isLive(),
  );
  // A cached selection is only reused when it names the same plane. A restored
  // gateway session may still be selected with a local backend from boot, and
  // resuming through that selection is exactly the same-named-local fallback
  // the owner stamp exists to prevent.
  if (selected?.kind === 'direct' && selected.id === sessionId && selected.backend === backend) {
    return selected;
  }
  return createDirectConversationTarget({ id: sessionId, backend });
}

export async function loadOlderSessionMessages(
  sessionId: string,
  persistence?: HistoryPersistence,
): Promise<void> {
  const target = conversationTargetForSession(sessionId);
  const page = await loadOlderConversationHistory(target, persistence);
  if (!page) return;

  const older = page.messages.map(workspaceMessageFromPersistence);
  if (sessionsStore.get().some((session) => session.id === sessionId)) {
    sessionsStore.set(prependUnique(sessionsStore.get(), sessionId, older));
  }
  if (botSessionsStore.get().some((session) => session.id === sessionId)) {
    botSessionsStore.set(prependUnique(botSessionsStore.get(), sessionId, older));
  }
}

function prependUnique(
  sessions: readonly WorkspaceSession[],
  sessionId: string,
  older: readonly WorkspaceMessage[],
): readonly WorkspaceSession[] {
  return sessions.map((session) => {
    if (session.id !== sessionId) return session;
    const existingIds = new Set(session.messages.map((message) => message.id));
    return {
      ...session,
      messages: [
        ...older.filter((message) => !existingIds.has(message.id)),
        ...session.messages,
      ],
    };
  });
}

function workspaceMessageFromPersistence(message: Message): WorkspaceMessage {
  const metadata = message.metadata as Partial<WorkspaceMessage> | undefined;
  return {
    ...metadata,
    id: message.id,
    role: message.role,
    content: message.body,
    timestamp: message.createdAt,
    thoughts: typeof metadata?.thoughts === 'string' ? metadata.thoughts : undefined,
    toolCalls: metadata?.toolCalls,
  };
}
