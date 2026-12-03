// Gateway-Aware Chat Hook
// Provides unified chat interface using gateway data when FEAT_REAL_CHAT is enabled.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import type { ChatAttachment } from '@zavorth/ui';
import { isFeatureEnabled } from './FeatureFlags';
import {
  activeSessionIdStore,
  botSessionsStore,
  dispatchPromptToSession,
  isStreamingStore,
  sessionsStore,
} from '../session/SessionBus';
import {
  chatMessagesStore,
  chatSessionIdStore,
  chatStreamingStore,
  closeChatSession,
  getSessionHistoryFromGateway,
  openChatSession,
  sendChatMessage,
  setupChatEventHandlers,
} from './GatewayStores';
import { getWorkspaceGatewayPort } from './IWorkspaceGatewayPort';
import type { WorkspaceMessage, WorkspaceSession } from '../session/types';
import { sendConversationMessage } from '@/core/conversation/DesktopConversationService';
import {
  createDirectConversationTarget,
  selectedConversationStore,
} from '@/core/conversation/ConversationStore';
import type { SessionSendResult, RoomSendResult } from '@zavorth/gateway-client-core';

export interface UnifiedSendResult {
  readonly mode: 'gateway' | 'local';
  readonly sessionId: string;
  readonly messageId?: string;
  readonly status: string;
  readonly raw?: SessionSendResult | RoomSendResult | readonly SessionSendResult[];
}

// ============================================================================
// Unified Chat Types
// ============================================================================

export interface UnifiedChatMessage extends Omit<WorkspaceMessage, 'toolCalls'> {
  readonly toolCalls?: readonly unknown[];
}

export interface UnifiedSession {
  readonly id: string;
  readonly title: string;
  readonly isPinned: boolean;
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly botId?: string;
  readonly statusIndicator: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly messages: readonly UnifiedChatMessage[];
  readonly subagents: readonly unknown[];
  readonly activeTasks: readonly unknown[];
}

export interface UnifiedChatResult {
  readonly session: UnifiedSession | null;
  readonly messages: readonly UnifiedChatMessage[];
  readonly isStreaming: boolean;
  readonly sendMessage: (
    content: string,
    attachments?: readonly ChatAttachment[],
  ) => Promise<unknown>;
  readonly loadHistory: () => Promise<void>;
  readonly error: Error | null;
  readonly isUsingGateway: boolean;
}

// ============================================================================
// Session Mapping
// ============================================================================

function mapMessage(msg: WorkspaceMessage): UnifiedChatMessage {
  return { ...msg };
}

function mapSession(session: WorkspaceSession): UnifiedSession {
  return {
    id: session.id,
    title: session.title,
    isPinned: session.isPinned,
    workspaceId: session.workspaceId ?? '',
    workspaceName: session.workspaceName ?? '',
    botId: session.botId,
    statusIndicator: session.statusIndicator ?? 'none',
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messages: session.messages.map(mapMessage),
    subagents: session.subagents,
    activeTasks: session.activeTasks,
  };
}

// ============================================================================
// Hook
// ============================================================================

export function useUnifiedChat(targetSessionId?: string): UnifiedChatResult {
  const globalActiveSessionId = useStore(activeSessionIdStore);
  const sessionId = targetSessionId || globalActiveSessionId;
  const [localError, setLocalError] = useState<Error | null>(null);

  // Local session data (fallback)
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allLocalSessions = useMemo(() => [...sessions, ...botSessions], [sessions, botSessions]);

  // Gateway session data (when enabled)
  const gatewayMessages = useStore(chatMessagesStore);
  const gatewayChatSessionId = useStore(chatSessionIdStore);
  const gatewayStreaming = useStore(chatStreamingStore);
  const localStreaming = useStore(isStreamingStore);

  const isGatewayLive = getWorkspaceGatewayPort().isLive();
  const shouldUseGateway =
    (isFeatureEnabled('FEAT_REAL_CHAT') || isGatewayLive) && Boolean(sessionId);
  const useGateway = shouldUseGateway && gatewayChatSessionId === sessionId;

  const activeSession = useMemo(() => {
    return allLocalSessions.find((s) => s.id === sessionId) ?? null;
  }, [sessionId, allLocalSessions]);

  // Get messages
  const messages = useMemo((): readonly UnifiedChatMessage[] => {
    if (useGateway && gatewayMessages.length > 0) {
      return gatewayMessages.map((msg) => ({ ...msg }));
    }
    return activeSession?.messages.map(mapMessage) ?? [];
  }, [useGateway, gatewayMessages, activeSession]);

  // Streaming state
  const isStreaming = useGateway ? gatewayStreaming : localStreaming;

  // Set up event handlers and open session on gateway
  useEffect(() => {
    if (!shouldUseGateway || !sessionId) return undefined;

    const cleanup = setupChatEventHandlers();
    // A room is not a session. Opening a direct session for its id would replace
    // the room selection and silently unroute the conversation; the room is
    // opened by `openGroupChatSession`, but it still needs these handlers.
    if (selectedConversationStore.get()?.kind === 'channel') {
      return () => {
        cleanup();
      };
    }

    openChatSession(sessionId);
    return () => {
      cleanup();
      // Close only what this effect opened: a room selected in the meantime
      // belongs to the room lifecycle, not to this session.
      if (selectedConversationStore.get()?.kind !== 'channel') closeChatSession();
    };
  }, [shouldUseGateway, sessionId]);

  const sendMessage = useCallback(
    async (content: string, attachments?: readonly ChatAttachment[]): Promise<unknown> => {
      setLocalError(null);
      if (attachments?.length) {
        if (shouldUseGateway) {
          return sendChatMessage(content, attachments);
        }
        if (sessionId) {
          return dispatchPromptToSession(sessionId, content, undefined, attachments);
        }
        throw new Error('No active session available to send message');
      }

      if (!sessionId) throw new Error('No active session available to send message');
      const selected = selectedConversationStore.get();
      const target = shouldUseGateway
        && selected?.id === sessionId
        && selected.kind === 'direct'
        && selected.backend === 'gateway'
        ? selected
        : createDirectConversationTarget({
            id: sessionId,
            backend: shouldUseGateway ? 'gateway' : 'local',
          });
      const result = await sendConversationMessage({ message: content, target });
      const unifiedResult: UnifiedSendResult = {
        mode: shouldUseGateway ? 'gateway' : 'local',
        sessionId,
        messageId: result.messageId,
        status: result.status,
        raw: result.raw,
      };
      return unifiedResult;
    },
    [shouldUseGateway, sessionId],
  );

  // Load history
  const loadHistory = useCallback(async (): Promise<void> => {
    if (shouldUseGateway && sessionId) {
      try {
        await getSessionHistoryFromGateway(sessionId);
      } catch (error) {
        setLocalError(error instanceof Error ? error : new Error(String(error)));
      }
    }
  }, [shouldUseGateway, sessionId]);

  return {
    session: activeSession ? mapSession(activeSession) : null,
    messages,
    isStreaming,
    sendMessage,
    loadHistory,
    error: localError,
    isUsingGateway: shouldUseGateway,
  };
}
