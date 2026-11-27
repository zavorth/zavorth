// Gateway-Aware Chat Hook
// Provides unified chat interface using gateway data when FEAT_REAL_CHAT is enabled.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { isFeatureEnabled } from './FeatureFlags.js';
import {
  sessionsStore,
  botSessionsStore,
  activeSessionIdStore,
} from '@/core/session/SessionBus';
import {
  chatMessagesStore,
  chatStreamingStore,
  setupChatEventHandlers,
  openChatSession,
  closeChatSession,
  getSessionHistoryFromGateway,
} from './GatewayStores.js';
import { sendConversationMessage } from '@/core/conversation/DesktopConversationService';
import {
  createDirectConversationTarget,
  selectedConversationStore,
} from '@/core/conversation/ConversationStore';
import type { SessionSendResult, RoomSendResult } from '@zavorth/gateway-client-core';
import type { WorkspaceSession, WorkspaceMessage } from '@/core/session/types';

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

export interface UnifiedChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly timestamp: number;
  readonly toolCalls?: readonly unknown[];
  readonly thoughts?: string;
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

// ============================================================================
// Session Mapping
// ============================================================================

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

function mapMessage(msg: WorkspaceMessage): UnifiedChatMessage {
  return {
    id: msg.id,
    role: msg.role,
    content: msg.content,
    timestamp: msg.timestamp,
    toolCalls: msg.toolCalls,
    thoughts: msg.thoughts,
  };
}

// ============================================================================
// Hook
// ============================================================================

export function useUnifiedChat(targetSessionId?: string) {
  const globalActiveSessionId = useStore(activeSessionIdStore);
  const sessionId = targetSessionId || globalActiveSessionId;
  const [localError, setLocalError] = useState<Error | null>(null);

  // Local session data (fallback)
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allLocalSessions = useMemo(() => [...sessions, ...botSessions], [sessions, botSessions]);

  // Gateway session data (when enabled)
  const gatewayMessages = useStore(chatMessagesStore);
  const gatewayStreaming = useStore(chatStreamingStore);

  // Determine which data source to use (no circular dependency on gatewayChatSessionId)
  const useGateway = isFeatureEnabled('FEAT_REAL_CHAT') && Boolean(sessionId);

  // Get active session
  const activeSession = useMemo(() => {
    if (useGateway) {
      return null; // Gateway session handled separately
    }
    return allLocalSessions.find((s) => s.id === sessionId);
  }, [useGateway, sessionId, allLocalSessions]);

  // Get messages
  const messages = useMemo((): UnifiedChatMessage[] => {
    if (useGateway) {
      return [...gatewayMessages]; // Create mutable copy
    }
    return activeSession?.messages.map(mapMessage) ?? [];
  }, [useGateway, gatewayMessages, activeSession]);

  // Streaming state
  const isStreaming = useGateway ? gatewayStreaming : false;

  // Set up event handlers and open session on gateway
  useEffect(() => {
    if (useGateway && sessionId) {
      const cleanup = setupChatEventHandlers();
      openChatSession(sessionId);
      return () => {
        cleanup();
        closeChatSession();
      };
    }
  }, [useGateway, sessionId]);

  const sendMessage = useCallback(async (content: string): Promise<UnifiedSendResult> => {
    if (!sessionId) throw new Error('No active session');
    const selected = selectedConversationStore.get();
    const target = useGateway
      && selected?.id === sessionId
      && selected.kind === 'direct'
      && selected.backend === 'gateway'
      ? selected
      : createDirectConversationTarget({
          id: sessionId,
          backend: useGateway ? 'gateway' : 'local',
        });
    const result = await sendConversationMessage({ message: content, target });
    return {
      mode: useGateway ? 'gateway' : 'local',
      sessionId,
      messageId: result.messageId,
      status: result.status,
      raw: result.raw,
    };
  }, [useGateway, sessionId]);

  // Load history
  const loadHistory = useCallback(async () => {
    if (useGateway && sessionId) {
      try {
        const history = await getSessionHistoryFromGateway(sessionId);
        // The history events will populate chatMessagesStore via event handlers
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