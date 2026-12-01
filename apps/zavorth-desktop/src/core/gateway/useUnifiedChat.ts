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
import type { ToolCallExecution, WorkspaceMessage, WorkspaceSession } from '../session/types';

// ============================================================================
// Unified Chat Types
// ============================================================================

export interface UnifiedChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly timestamp: number;
  readonly toolCalls?: readonly ToolCallExecution[];
  readonly thoughts?: string;
  readonly attachments?: readonly ChatAttachment[];
  readonly widgetIds?: readonly string[];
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
  return {
    id: msg.id,
    role: msg.role,
    content: msg.content,
    timestamp: msg.timestamp,
    toolCalls: msg.toolCalls,
    thoughts: msg.thoughts,
    ...(msg.attachments && msg.attachments.length > 0 ? { attachments: msg.attachments } : {}),
    ...(msg.widgetIds && msg.widgetIds.length > 0 ? { widgetIds: msg.widgetIds } : {}),
  };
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

  // Determine which data source to use
  const isGatewayLive = getWorkspaceGatewayPort().isLive();
  const useGateway =
    (isFeatureEnabled('FEAT_REAL_CHAT') || isGatewayLive) &&
    Boolean(sessionId) &&
    gatewayChatSessionId === sessionId;

  // Get active session
  const activeSession = useMemo(() => {
    return allLocalSessions.find((s) => s.id === sessionId) ?? null;
  }, [sessionId, allLocalSessions]);

  // Get messages
  const messages = useMemo((): readonly UnifiedChatMessage[] => {
    if (useGateway && gatewayMessages.length > 0) {
      return gatewayMessages.map((msg) => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        timestamp: msg.timestamp,
        toolCalls: msg.toolCalls,
        thoughts: msg.thoughts,
        ...(msg.attachments && msg.attachments.length > 0 ? { attachments: msg.attachments } : {}),
        ...(msg.widgetIds && msg.widgetIds.length > 0 ? { widgetIds: msg.widgetIds } : {}),
      }));
    }
    return activeSession?.messages.map(mapMessage) ?? [];
  }, [useGateway, gatewayMessages, activeSession]);

  // Streaming state
  const isStreaming = useGateway ? gatewayStreaming : localStreaming;

  // Set up event handlers
  useEffect(() => {
    if (useGateway && sessionId) {
      const cleanup = setupChatEventHandlers();
      openChatSession(sessionId);
      return () => {
        cleanup();
        closeChatSession();
      };
    }
    return undefined;
  }, [useGateway, sessionId]);

  // Send message
  const sendMessage = useCallback(
    async (content: string, attachments?: readonly ChatAttachment[]): Promise<unknown> => {
      setLocalError(null);
      if (useGateway) {
        return sendChatMessage(content, attachments);
      }
      if (sessionId) {
        return dispatchPromptToSession(sessionId, content, undefined, attachments);
      }
      throw new Error('No active session available to send message');
    },
    [useGateway, sessionId],
  );

  // Load history
  const loadHistory = useCallback(async (): Promise<void> => {
    if (useGateway && sessionId) {
      try {
        await getSessionHistoryFromGateway(sessionId);
      } catch (error) {
        setLocalError(error instanceof Error ? error : new Error(String(error)));
      }
    }
  }, [useGateway, sessionId]);

  return {
    session: activeSession ? mapSession(activeSession) : null,
    messages,
    isStreaming,
    sendMessage,
    loadHistory,
    error: localError,
    isUsingGateway: useGateway,
  };
}
