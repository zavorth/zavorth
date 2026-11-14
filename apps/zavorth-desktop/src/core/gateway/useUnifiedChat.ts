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
import { activeSurfaceStore } from '@/core/shell/SurfaceBus';
import {
  chatMessagesStore,
  chatSessionIdStore,
  chatStreamingStore,
  setupChatEventHandlers,
  openChatSession,
  closeChatSession,
  sendChatMessage,
  getSessionHistoryFromGateway,
} from './GatewayStores.js';
import type { WorkspaceSession, WorkspaceMessage } from '@/core/session/types';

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
    botId: (session as any).botId,
    statusIndicator: session.statusIndicator ?? 'none',
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messages: session.messages.map(mapMessage),
    subagents: session.subagents,
    activeTasks: session.activeTasks,
  };
}

function mapMessage(msg: any): UnifiedChatMessage {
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
  const gatewayChatSessionId = useStore(chatSessionIdStore);
  const gatewayStreaming = useStore(chatStreamingStore);

  // Determine which data source to use
  const useGateway = isFeatureEnabled('FEAT_REAL_CHAT') && gatewayChatSessionId === sessionId;
  const useLocal = !useGateway;

  // Get active session
  const activeSession = useMemo(() => {
    if (useGateway && gatewayChatSessionId) {
      return null; // Gateway session handled separately
    }
    return allLocalSessions.find((s) => s.id === sessionId);
  }, [useGateway, gatewayChatSessionId, sessionId, allLocalSessions]);

  // Get messages
  const messages = useMemo((): UnifiedChatMessage[] => {
    if (useGateway) {
      return [...gatewayMessages]; // Create mutable copy
    }
    return activeSession?.messages.map(mapMessage) ?? [];
  }, [useGateway, gatewayMessages, activeSession]);

  // Streaming state
  const isStreaming = useGateway ? gatewayStreaming : false;

  // Set up event handlers
  useEffect(() => {
    if (useGateway) {
      const cleanup = setupChatEventHandlers();
      openChatSession(sessionId);
      return () => {
        cleanup();
        closeChatSession();
      };
    }
  }, [useGateway, sessionId]);

  // Send message
  const sendMessage = useCallback(async (content: string) => {
    if (useGateway) {
      return sendChatMessage(content);
    }
    // Local send would go through SessionBus
    // For now, we only support gateway send
    throw new Error('Local send not implemented in unified hook');
  }, [useGateway]);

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