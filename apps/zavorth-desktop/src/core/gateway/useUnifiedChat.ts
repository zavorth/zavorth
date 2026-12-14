// Gateway-Aware Chat Hook
// Provides unified chat interface using gateway data when FEAT_REAL_CHAT is enabled.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import type { ErrorSurface } from '@zavorth/core';
import type { ChatAttachment } from '@zavorth/ui';
import { isFeatureEnabled } from './FeatureFlags';
import {
  activeSessionIdStore,
  botSessionsStore,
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
  setupChatEventHandlers,
} from './GatewayStores';
import { sendConversationMessage } from '../conversation/DesktopConversationService';
import { toConversationAttachments } from '../conversation/ConversationService';
import { createDirectConversationTarget } from '../conversation/ConversationStore';
import { getWorkspaceGatewayPort } from './IWorkspaceGatewayPort';
import type { ToolCallExecution, WorkspaceMessage, WorkspaceSession } from '../session/types';

// ============================================================================
// Unified Chat Types
// ============================================================================

/**
 * Failure-carrying shape read by `TurnFailureCard` consumers. `WorkspaceMessage`
 * declares no first-class field for these yet, so failure sinks attach them
 * structurally (same pattern as GatewayStores/SessionBus).
 */
type WorkspaceMessageWithError = WorkspaceMessage & {
  readonly error?: string;
  readonly errorSurface?: ErrorSurface;
};

export interface UnifiedChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly timestamp: number;
  readonly toolCalls?: readonly ToolCallExecution[];
  readonly thoughts?: string;
  readonly thinkingDurationMs?: number;
  readonly tokenomics?: WorkspaceMessage['tokenomics'];
  readonly approvalRequest?: WorkspaceMessage['approvalRequest'];
  readonly liveSteps?: WorkspaceMessage['liveSteps'];
  readonly deliveryStatus?: WorkspaceMessage['deliveryStatus'];
  readonly retryPrompt?: string;
  readonly attachments?: readonly ChatAttachment[];
  readonly widgetIds?: readonly string[];
  readonly recalledMemories?: WorkspaceMessage['recalledMemories'];
  readonly error?: string;
  readonly errorSurface?: ErrorSurface;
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

export interface UnifiedSendResult {
  readonly mode: 'gateway' | 'local';
  readonly sessionId: string;
  readonly messageId: string;
  readonly status: string;
  readonly raw?: unknown;
}

export interface UnifiedChatResult {
  readonly session: UnifiedSession | null;
  readonly messages: readonly UnifiedChatMessage[];
  readonly isStreaming: boolean;
  readonly sendMessage: (
    content: string,
    attachments?: readonly ChatAttachment[],
  ) => Promise<UnifiedSendResult>;
  readonly loadHistory: () => Promise<void>;
  readonly error: Error | null;
  readonly isUsingGateway: boolean;
}

// ============================================================================
// Session Mapping
// ============================================================================

function mapMessage(msg: WorkspaceMessageWithError): UnifiedChatMessage {
  return {
    id: msg.id,
    role: msg.role,
    content: msg.content,
    timestamp: msg.timestamp,
    toolCalls: msg.toolCalls,
    thoughts: msg.thoughts,
    ...(msg.thinkingDurationMs !== undefined ? { thinkingDurationMs: msg.thinkingDurationMs } : {}),
    ...(msg.tokenomics ? { tokenomics: msg.tokenomics } : {}),
    ...(msg.approvalRequest ? { approvalRequest: msg.approvalRequest } : {}),
    ...(msg.liveSteps ? { liveSteps: msg.liveSteps } : {}),
    ...(msg.deliveryStatus ? { deliveryStatus: msg.deliveryStatus } : {}),
    ...(msg.retryPrompt ? { retryPrompt: msg.retryPrompt } : {}),
    ...(msg.attachments && msg.attachments.length > 0 ? { attachments: msg.attachments } : {}),
    ...(msg.widgetIds && msg.widgetIds.length > 0 ? { widgetIds: msg.widgetIds } : {}),
    ...(msg.recalledMemories && msg.recalledMemories.length > 0
      ? { recalledMemories: msg.recalledMemories }
      : {}),
    ...(msg.error ? { error: msg.error } : {}),
    ...(msg.errorSurface ? { errorSurface: msg.errorSurface } : {}),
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

  // Get active session
  const activeSession = useMemo(() => {
    return allLocalSessions.find((s) => s.id === sessionId) ?? null;
  }, [sessionId, allLocalSessions]);

  // Determine which data source to use. A row stamped with an exact gateway
  // owner reads the gateway plane even when the ambient selection still names
  // the local one (a session restored at boot before it is opened).
  const isGatewayLive = getWorkspaceGatewayPort().isLive();
  const useGateway =
    (isFeatureEnabled('FEAT_REAL_CHAT') || isGatewayLive) &&
    Boolean(sessionId) &&
    (gatewayChatSessionId === sessionId || Boolean(activeSession?.owner));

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
        ...(msg.deliveryStatus ? { deliveryStatus: msg.deliveryStatus } : {}),
        ...(msg.retryPrompt ? { retryPrompt: msg.retryPrompt } : {}),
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
    async (content: string, attachments?: readonly ChatAttachment[]): Promise<UnifiedSendResult> => {
      setLocalError(null);
      if (!sessionId) {
        throw new Error('No active session available to send message');
      }
      const target = createDirectConversationTarget({
        id: sessionId,
        backend: useGateway ? 'gateway' : 'local',
      });
      const conversationAttachments = toConversationAttachments(attachments);
      const result = await sendConversationMessage({
        target,
        message: content,
        ...(conversationAttachments ? { attachments: conversationAttachments } : {}),
      });
      if (useGateway) {
        return {
          mode: 'gateway',
          sessionId,
          messageId: result.messageId ?? `gw-${Date.now()}`,
          status: result.status,
          raw: result.raw as UnifiedSendResult['raw'],
        };
      }
      const updated = sessionsStore.get().find((s) => s.id === sessionId);
      const lastUser = updated?.messages
        .slice()
        .reverse()
        .find((m) => m.role === 'user');
      return {
        mode: 'local',
        sessionId,
        messageId: lastUser?.id ?? result.messageId ?? `local-${Date.now()}`,
        status: result.status === 'accepted' ? 'dispatched' : result.status,
      };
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
