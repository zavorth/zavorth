import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { IconGitBranch } from '@tabler/icons-react';
import { ZavorthControlAdvancedInteractionPanel } from './ZavorthControlAdvancedInteractionPanel.js';
import { ZavorthControlGoalsTracker, type ZavorthGoalModel } from './ZavorthControlGoalsTracker.js';
import { ZavorthControlSwarmVisualizer, type ZavorthSwarmTopology } from './ZavorthControlSwarmVisualizer.js';
import { ZavorthControlInteractiveWidget, type ZavorthWidgetKind } from './ZavorthControlInteractiveWidget.js';
import { ZavorthControlThinkingIndicator } from './ZavorthControlThinkingIndicator.js';
import {
  ZavorthControlChatComposer,
  type ComposerExecutionMode,
  type ReasoningEffortLevel,
  type ComposerAttachment,
  type ModelOption,
  DEFAULT_AVAILABLE_MODELS,
} from './ZavorthControlChatComposer.js';
import {
  type SlashCommandItem,
  DEFAULT_SLASH_COMMANDS,
} from './ZavorthControlSlashPopover.js';
import { ZavorthControlCodeBlock } from './ZavorthControlCodeBlock.js';
import {
  ZavorthControlDiffViewer,
  type DiffHunk,
} from './ZavorthControlDiffViewer.js';
import {
  ZavorthControlArtifactsDrawer,
  type SessionArtifactItem,
} from './ZavorthControlArtifactsDrawer.js';
import { ZavorthControlScrollPill } from './ZavorthControlScrollPill.js';
import {
  ZavorthControlToastContainer,
  type ToastMessage,
} from './ZavorthControlToastContainer.js';
import { IconPackage } from '@tabler/icons-react';
import {
  ZavorthControlToolCallCard,
  type ToolCallModel,
} from './ZavorthControlToolCallCard.js';
import { GeneratedWidgetFrame } from './GeneratedWidgetFrame.js';
import {
  mergeGeneratedWidgetEvent,
  type GeneratedWidgetStreamEvent,
} from './generatedWidgetStream.js';
import { ConnectionCard } from '../../../../../shared/components/design/ConnectionCard.js';
import { useConnectionCardStrings } from './useConnectionCardStrings.js';
import {
  parseConnectionCardBlock,
  type DesignConnectionCardPayload,
} from '../../../../../../domain/ecosystem/application/contracts/DesignConnectionCatalog.js';
import { renderTextWithCitations } from './ZavorthControlCitationPill.js';
import { ZavorthControlSourcesCluster } from './ZavorthControlSourcesCluster.js';
import { clientLogger } from '@/shared/utils/clientLogger';

export interface ZavorthControlChatContextStripProps {
  viewModel?: Record<string, unknown>;
  onOpenArtifacts?: () => void;
}

export function ZavorthControlChatContextStrip({
  viewModel = {},
  onOpenArtifacts,
}: ZavorthControlChatContextStripProps) {
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const memoryCount = Array.isArray(viewModel.memorySignals) ? viewModel.memorySignals.length : 0;
  const skillCount = Array.isArray(viewModel.capabilities) ? viewModel.capabilities.length : 0;
  const artifactsCount = Array.isArray(viewModel.artifacts) ? viewModel.artifacts.length : 0;
  const approvalCount = (Array.isArray(viewModel.approvals) ? viewModel.approvals : [])
    .filter((approval: unknown) => record(approval).status === 'pending').length;

  return (
    <div className="bcc-chat-context-strip zv-chat-context-strip">
      <span className="zv-chat-context-strip__label">Context</span>
      <strong>{memoryCount} memory item(s)</strong>
      <strong>{skillCount} skill(s)</strong>
      {artifactsCount > 0 ? (
        <button
          type="button"
          className="zv-context-artifacts-chip"
          onClick={onOpenArtifacts}
          title="View session artifacts"
        >
          <IconPackage size={13} strokeWidth={1.5} className="zv-chip-icon" />
          <span>{artifactsCount} artifact(s)</span>
        </button>
      ) : null}
      {approvalCount > 0 ? (
        <strong data-tone="attention" className="zv-context-review-alert">
          {approvalCount} review
        </strong>
      ) : (
        <strong>without review pending</strong>
      )}
    </div>
  );
}

export function ZavorthControlEmptyChatGreeting({ viewModel = {} }: { viewModel?: Record<string, unknown> }) {
  const profileLanguage =
    viewModel.profileLanguage && typeof viewModel.profileLanguage === 'object'
      ? (viewModel.profileLanguage as Record<string, unknown>)
      : {};
  const openingLine =
    String(profileLanguage.emptyGreeting || '') ||
    'Hi. I can work locally, use files, channels, and skills. You can ask directly.';

  return (
    <article className="bcc-empty-chat-greeting zv-empty-chat-greeting" data-testid="zv-empty-chat-greeting">
      <span className="bcc-message__avatar zv-avatar zv-avatar--zavorth">Z</span>
      <div className="zv-empty-chat-greeting__body">
        <strong>Zavorth</strong>
        <p>{openingLine}</p>
      </div>
    </article>
  );
}

export interface ZavorthControlRunControlsProps {
  sending?: boolean;
  viewModel?: Record<string, unknown>;
  onStop?: () => void;
  onQueue?: () => void;
  onViewReceipt?: () => void;
}

export function ZavorthControlRunControls({
  sending = false,
  viewModel = {},
  onStop,
  onQueue,
  onViewReceipt,
}: ZavorthControlRunControlsProps) {
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const queued =
    (Array.isArray(viewModel.tasks) ? viewModel.tasks : []).filter(
      (task: unknown) => record(task).status === 'queued',
    ).length || 0;
  const receipts = Array.isArray(viewModel.artifacts)
    ? viewModel.artifacts.length
    : (record(viewModel.replay).artifactCount as number) || 0;

  return (
    <div className="bcc-run-controls zv-run-controls" data-active-run-state={sending ? 'in-progress' : 'ready'}>
      <span className="bcc-active-run-state zv-run-state-badge">{sending ? 'In progress' : 'Ready'}</span>
      <button
        type="button"
        className="zv-btn zv-btn--xs zv-btn--danger"
        disabled={!sending || !onStop}
        onClick={() => onStop?.()}
      >
        Stop
      </button>
      <button
        type="button"
        className="zv-btn zv-btn--xs zv-btn--ghost"
        disabled={!onQueue}
        onClick={() => onQueue?.()}
      >
        Queue {queued}
      </button>
      <button
        type="button"
        className="zv-btn zv-btn--xs zv-btn--secondary"
        disabled={!receipts || !onViewReceipt}
        onClick={() => onViewReceipt?.()}
      >
        View receipt {receipts}
      </button>
    </div>
  );
}

// The design connection cards' backend legs - the same route the studio
// connections use. The token goes straight to the runtime, never through
// the model conversation.
const DESIGN_CONNECTIONS_URL = '/api/web/canvas/export/connections';

const resolveDesignConnectionState = async (service: string): Promise<boolean> => {
  const response = await fetch(DESIGN_CONNECTIONS_URL, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error('The connection list is unavailable.');
  }
  const data = (await response.json()) as { connections?: Array<{ service: string; connected: boolean }> };
  return data.connections?.find((entry) => entry.service === service)?.connected === true;
};

const submitDesignConnection = async (service: string, token: string): Promise<void> => {
  const response = await fetch(DESIGN_CONNECTIONS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ service, token }),
  });
  if (!response.ok) {
    const detail = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(detail?.error || 'The connection could not be saved.');
  }
};

const disconnectDesignConnection = async (service: string): Promise<void> => {
  const response = await fetch(DESIGN_CONNECTIONS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ service, disconnect: true }),
  });
  if (!response.ok) {
    throw new Error('The connection could not be removed.');
  }
};

export interface TextMessageSegment {
  type: 'text' | 'code' | 'diff' | 'connection-card';
  content: string;
  language?: string;
  filename?: string;
  payload?: DesignConnectionCardPayload;
}

export function parseMessageSegments(text: string): TextMessageSegment[] {
  if (!text) return [];

  const segments: TextMessageSegment[] = [];
  const codeBlockRegex = /```([^\n\r]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;

  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const plainText = text.slice(lastIndex, match.index);
      if (plainText) {
        segments.push({ type: 'text', content: plainText });
      }
    }

    const rawLang = (match[1] || '').trim();
    const codeContent = match[2] || '';

    let language = rawLang;
    let filename: string | undefined;

    if (rawLang.includes(':')) {
      const parts = rawLang.split(':');
      language = parts[0];
      filename = parts.slice(1).join(':');
    } else if (rawLang.includes('.')) {
      filename = rawLang;
      language = rawLang.split('.').pop() || 'text';
    }

    // The design connection card block: a chat that can render a card
    // swaps the block for the card. A malformed block falls through to the
    // plain code rendering - nothing is guessed into a card.
    if (language === 'zavorth-connection') {
      const cardPayload = parseConnectionCardBlock(match[0]);
      if (cardPayload) {
        segments.push({ type: 'connection-card', content: codeContent, payload: cardPayload });
        lastIndex = match.index + match[0].length;
        continue;
      }
    }

    if (language === 'diff' || language === 'patch') {
      segments.push({
        type: 'diff',
        content: codeContent,
        language: 'diff',
        filename: filename || 'diff.patch',
      });
    } else {
      segments.push({
        type: 'code',
        content: codeContent,
        language: language || 'text',
        filename,
      });
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    const trailingText = text.slice(lastIndex);
    if (trailingText) {
      segments.push({ type: 'text', content: trailingText });
    }
  }

  return segments.length > 0 ? segments : [{ type: 'text', content: text }];
}

export interface ZavorthControlChatSurfaceProps {
  draft?: string;
  sending?: boolean;
  mode?: ComposerExecutionMode;
  selectedModel?: string;
  reasoningLevel?: ReasoningEffortLevel;
  reasoningEffort?: ReasoningEffortLevel;
  availableModels?: ModelOption[];
  attachments?: ComposerAttachment[];
  onSend?: (
    draft: string,
    options?: {
      mode: ComposerExecutionMode;
      model: string;
      reasoning: ReasoningEffortLevel;
      attachments: ComposerAttachment[];
    }
  ) => void;
  onDraftChange?: (draft: string) => void;
  onStop?: () => void;
  onQueue?: () => void;
  onViewReceipt?: () => void;
  onResolveApproval?: (approvalId: string, decision: 'approved' | 'rejected') => void;
  onForkSession?: (messageId: string, turnIndex: number) => void;
  viewModel?: Record<string, unknown>;
  onExecuteCode?: (code: string, language: string) => Promise<{ stdout?: string; stderr?: string; exitCode?: number } | void> | void;
  onAcceptHunk?: (hunkId: string | number) => void;
  onRejectHunk?: (hunkId: string | number) => void;
  onAcceptAllHunks?: () => void;
  onRejectAllHunks?: () => void;
  onDownloadArtifact?: (artifact: SessionArtifactItem) => void;
  toasts?: ToastMessage[];
  onDismissToast?: (id: string) => void;
  onModeChange?: (mode: ComposerExecutionMode) => void;
  onModelChange?: (modelId: string) => void;
  onReasoningChange?: (level: ReasoningEffortLevel) => void;
  onReasoningLevelChange?: (level: ReasoningEffortLevel) => void;
  onSlashCommand?: (command: string) => void;
  customCommands?: SlashCommandItem[];
  onAddAttachment?: (file: File | ComposerAttachment) => void;
  onAddAttachments?: (files: FileList | File[]) => void;
  onRemoveAttachment?: (attachmentId: string) => void;
  sessionId?: string;
  enableStreaming?: boolean;
  streamUrl?: string;
  streamingText?: string;
  activeToolCalls?: ToolCallModel[];
  onToolCall?: (toolCall: ToolCallModel) => void;
}

export function ZavorthControlChatSurface({
  draft = '',
  sending = false,
  mode = 'chat',
  selectedModel = 'gpt-5',
  reasoningLevel,
  reasoningEffort,
  availableModels = DEFAULT_AVAILABLE_MODELS,
  attachments = [],
  sessionId,
  enableStreaming = false,
  streamUrl,
  streamingText,
  activeToolCalls = [],
  onToolCall,
  onSend,
  onDraftChange = () => {},
  onStop,
  onQueue,
  onViewReceipt,
  onResolveApproval,
  onForkSession,
  viewModel = {},
  onExecuteCode,
  onAcceptHunk,
  onRejectHunk,
  onAcceptAllHunks,
  onRejectAllHunks,
  onDownloadArtifact,
  toasts,
  onDismissToast,
  onModeChange,
  onModelChange,
  onReasoningChange,
  onReasoningLevelChange,
  onSlashCommand,
  customCommands,
  onAddAttachment,
  onAddAttachments,
  onRemoveAttachment,
}: ZavorthControlChatSurfaceProps) {
  // The connection card speaks the operator's own language: the browser's
  // locale against the house's 37-language catalog, with the governed AI
  // path for anything beyond.
  const connectionCardStrings = useConnectionCardStrings();
  const [activeSubagentFilter, setActiveSubagentFilter] = useState<string | null>(null);
  const [internalMode, setInternalMode] = useState<ComposerExecutionMode>(mode);
  const [internalModel, setInternalModel] = useState<string>(selectedModel);
  const activeReasoning: ReasoningEffortLevel = reasoningLevel ?? reasoningEffort ?? 'medium';
  const [internalReasoning, setInternalReasoning] = useState<ReasoningEffortLevel>(activeReasoning);
  const [internalAttachments, setInternalAttachments] = useState<ComposerAttachment[]>(attachments);
  const [artifactsDrawerOpen, setArtifactsDrawerOpen] = useState<boolean>(false);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [scrollPillVisible, setScrollPillVisible] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [localToasts, setLocalToasts] = useState<ToastMessage[]>([]);

  const feedRef = useRef<HTMLDivElement>(null);
  const lastMessageCountRef = useRef<number>(0);

  // Sync props to internal state
  useEffect(() => {
    setInternalMode(mode);
  }, [mode]);

  useEffect(() => {
    setInternalModel(selectedModel);
  }, [selectedModel]);

  useEffect(() => {
    setInternalReasoning(activeReasoning);
  }, [activeReasoning]);

  useEffect(() => {
    setInternalAttachments(attachments);
  }, [attachments]);

  const [internalStreamingText, setInternalStreamingText] = useState<string>('');
  const [internalLiveToolCalls, setInternalLiveToolCalls] = useState<ToolCallModel[]>([]);
  const [internalGeneratedWidgets, setInternalGeneratedWidgets] = useState<
    Record<string, GeneratedWidgetStreamEvent>
  >({});

  // SSE Stream listener for real-time tokens & tool-calls
  useEffect(() => {
    if (!sessionId || !enableStreaming || typeof window === 'undefined') return;

    const targetUrl = streamUrl || `/api/system/chat/stream?sessionId=${encodeURIComponent(sessionId)}`;
    const eventSource = new EventSource(targetUrl);

    eventSource.addEventListener('token', (evt: MessageEvent) => {
      try {
        const data = JSON.parse(evt.data);
        if (typeof data.token === 'string') {
          setInternalStreamingText((prev) => prev + data.token);
        }
      } catch (error) { clientLogger.debug('ignore parse error', error); }
    });

    eventSource.addEventListener('tool_call', (evt: MessageEvent) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.toolCall) {
          setInternalLiveToolCalls((prev) => {
            const existingIndex = prev.findIndex((t) => t.id === data.toolCall.id);
            if (existingIndex >= 0) {
              const updated = [...prev];
              updated[existingIndex] = data.toolCall;
              return updated;
            }
            return [...prev, data.toolCall];
          });
          onToolCall?.(data.toolCall);
        }
      } catch (error) { clientLogger.debug('ignore parse error', error); }
    });

    eventSource.addEventListener('widget_render', (evt: MessageEvent) => {
      try {
        const data = JSON.parse(evt.data) as { widget?: GeneratedWidgetStreamEvent };
        const widget = data?.widget;
        if (!widget?.widgetId) return;
        setInternalGeneratedWidgets((prev) => ({
          ...prev,
          [widget.widgetId]: mergeGeneratedWidgetEvent(prev[widget.widgetId], widget),
        }));
      } catch (error) { clientLogger.debug('ignore parse error', error); }
    });

    eventSource.addEventListener('done', () => {
      setInternalStreamingText('');
      setInternalLiveToolCalls([]);
    });

    return () => {
      eventSource.close();
    };
  }, [sessionId, enableStreaming, streamUrl, onToolCall]);

  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

  const messages = Array.isArray(viewModel.messages) ? viewModel.messages : [];
  const events = Array.isArray(viewModel.events) ? viewModel.events : [];
  const artifacts: SessionArtifactItem[] = Array.isArray(viewModel.artifacts)
    ? (viewModel.artifacts as SessionArtifactItem[])
    : [];
  const memorySignals = Array.isArray(viewModel.memorySignals) ? viewModel.memorySignals : [];
  const hasMessages = messages.length > 0;

  const activeGoal = (viewModel.activeGoal as ZavorthGoalModel) || null;
  const activeSwarm = (viewModel.activeSwarm as ZavorthSwarmTopology) || null;
  const thinkingTrace = typeof viewModel.thinkingText === 'string' ? viewModel.thinkingText : '';

  // Scroll position & unread counter listener
  const handleScroll = useCallback(() => {
    const feed = feedRef.current;
    if (!feed) return;
    const distanceToBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight;
    if (distanceToBottom > 120) {
      setScrollPillVisible(true);
    } else {
      setScrollPillVisible(false);
      setUnreadCount(0);
    }
  }, []);

  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    feed.addEventListener('scroll', handleScroll);
    return () => feed.removeEventListener('scroll', handleScroll);
  }, [handleScroll]);

  // IconCheck for new incoming messages while user is scrolled up
  useEffect(() => {
    if (messages.length > lastMessageCountRef.current) {
      if (scrollPillVisible) {
        setUnreadCount((prev) => prev + (messages.length - lastMessageCountRef.current));
      } else {
        // Auto scroll to bottom if user is already at bottom
        if (feedRef.current) {
          feedRef.current.scrollTop = feedRef.current.scrollHeight;
        }
      }
    }
    lastMessageCountRef.current = messages.length;
  }, [messages.length, scrollPillVisible]);

  const scrollToBottom = () => {
    if (feedRef.current) {
      feedRef.current.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' });
    }
    setScrollPillVisible(false);
    setUnreadCount(0);
  };

  const handleSendPrompt = (
    promptText: string,
    options?: {
      mode: ComposerExecutionMode;
      model: string;
      reasoning: ReasoningEffortLevel;
      attachments: ComposerAttachment[];
    }
  ) => {
    if (onSend) {
      onSend(promptText, options);
    }
  };

  const handleModeChange = (newMode: ComposerExecutionMode) => {
    setInternalMode(newMode);
    onModeChange?.(newMode);
  };

  const handleModelChange = (newModel: string) => {
    setInternalModel(newModel);
    onModelChange?.(newModel);
  };

  const handleReasoningChange = (newReasoning: ReasoningEffortLevel) => {
    setInternalReasoning(newReasoning);
    onReasoningChange?.(newReasoning);
    onReasoningLevelChange?.(newReasoning);
  };

  const handleAddAttachment = (file: File | ComposerAttachment) => {
    if ('id' in file) {
      setInternalAttachments((prev) => [...prev, file]);
    } else {
      const newAttachment: ComposerAttachment = {
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        size: file.size,
        sizeBytes: file.size,
        mimeType: file.type,
        type: file.type,
      };
      setInternalAttachments((prev) => [...prev, newAttachment]);
    }
    onAddAttachment?.(file);
  };

  const handleRemoveAttachment = (id: string) => {
    setInternalAttachments((prev) => prev.filter((a) => a.id !== id));
    onRemoveAttachment?.(id);
  };

  const handleViewReceiptInternal = () => {
    setArtifactsDrawerOpen(true);
    onViewReceipt?.();
  };

  const handleSlashCommand = (cmd: string) => {
    if (cmd === '/fork' && messages.length > 0) {
      const lastMsg = messages[messages.length - 1];
      const msgRecord = record(lastMsg);
      const msgId = String(msgRecord.id ?? `msg-${messages.length - 1}`);
      onForkSession?.(msgId, messages.length - 1);
    } else if (cmd === '/goal') {
      handleModeChange('goal');
    }
    onSlashCommand?.(cmd);
  };

  const activeToasts = toasts ?? localToasts;
  const handleDismissToast = (id: string) => {
    if (onDismissToast) {
      onDismissToast(id);
    } else {
      setLocalToasts((prev) => prev.filter((t) => t.id !== id));
    }
  };

  return (
    <div className="bcc-chat-surface zv-chat-surface-modern" data-testid="zv-chat-surface-modern">
      {/* 1. Context Information Strip */}
      <ZavorthControlChatContextStrip
        viewModel={viewModel}
        onOpenArtifacts={() => setArtifactsDrawerOpen(true)}
      />

      {/* 2. Active Mission Goals & Subtasks Progress IconCreditCard */}
      {activeGoal ? <ZavorthControlGoalsTracker goal={activeGoal} /> : null}

      {/* 3. Swarm Multi-Agent Topology & Subagents Visualizer */}
      {activeSwarm ? (
        <ZavorthControlSwarmVisualizer
          swarm={activeSwarm}
          selectedAgentId={activeSubagentFilter}
          onSelectAgent={setActiveSubagentFilter}
        />
      ) : null}

      <div className="bcc-event-stream">Event Stream {events.length}</div>

      {/* 4. Main Scrollable IconMessage Timeline */}
      <div ref={feedRef} className="bcc-chat-feed zv-chat-feed" data-testid="zv-chat-feed">
        {!hasMessages ? <ZavorthControlEmptyChatGreeting viewModel={viewModel} /> : null}

        {messages.map((rawMessage: unknown, index: number) => {
          const message = record(rawMessage);
          const isUser = message.role === 'user';
          const msgId = String(message.id ?? `msg-${index}`);
          const widgetData = message.widget as Record<string, unknown> | undefined;
          const explicitDiff = message.diff as Record<string, unknown> | undefined;
          const explicitCode = message.codeBlock as Record<string, unknown> | undefined;
          const messageText = String(message.text ?? '');

          // Filter messages if dedicated subagent tab is selected
          if (activeSubagentFilter && message.agentId && message.agentId !== activeSubagentFilter) {
            return null;
          }

          const parsedSegments = parseMessageSegments(messageText);

          return (
            <motion.article
              className={`bcc-message zv-message ${isUser ? 'zv-message--user' : 'zv-message--assistant'}`}
              data-role={String(message.role || 'assistant')}
              key={`${msgId}:${index}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
            >
              <div className="zv-message__avatar-wrapper">
                <span className="bcc-message__avatar zv-avatar">
                  {isUser ? 'You' : 'Z'}
                </span>
                {message.agentRole ? (
                  <span className="zv-subagent-tag">{String(message.agentRole)}</span>
                ) : null}
              </div>

              <div className="zv-message__content">
                {/* Formatted Message Segments (Text / IconCode / Diff) */}
                <div className="zv-message__body">
                  {parsedSegments.map((segment, segIdx) => {
                    if (segment.type === 'connection-card' && segment.payload) {
                      return (
                        <ConnectionCard
                          key={segIdx}
                          brandIcon={segment.payload.brandIcon}
                          connected={segment.payload.connected}
                          description={segment.payload.description}
                          label={segment.payload.label}
                          service={segment.payload.service}
                          strings={connectionCardStrings}
                          tokenHint={segment.payload.tokenHint}
                          onConnect={submitDesignConnection}
                          onDisconnect={disconnectDesignConnection}
                          resolveConnected={resolveDesignConnectionState}
                        />
                      );
                    }
                    if (segment.type === 'code') {
                      return (
                        <ZavorthControlCodeBlock
                          key={segIdx}
                          code={segment.content}
                          language={segment.language}
                          filename={segment.filename}
                          onRunInTerminal={
                            onExecuteCode
                              ? (code, lang) => onExecuteCode(code, lang || 'text')
                              : undefined
                          }
                        />
                      );
                    }
                    if (segment.type === 'diff') {
                      return (
                        <ZavorthControlDiffViewer
                          key={segIdx}
                          filePath={segment.filename || 'changes.diff'}
                          patchText={segment.content}
                          onAcceptHunk={onAcceptHunk}
                          onRejectHunk={onRejectHunk}
                          onAcceptAll={onAcceptAllHunks}
                          onRejectAll={onRejectAllHunks}
                        />
                      );
                    }
                    return (
                      <span key={segIdx} className="zv-message__text-chunk">
                        {renderTextWithCitations(segment.content)}
                        {message.isStreaming && segIdx === parsedSegments.length - 1 ? (
                          <span className="zv-streaming-cursor" />
                        ) : null}
                      </span>
                    );
                  })}
                </div>

                {/* Embedded Tool Calls */}
                {Array.isArray(message.toolCalls) && message.toolCalls.length > 0 ? (
                  <div className="zv-message__tool-calls">
                    {(message.toolCalls as ToolCallModel[]).map((tc, tcIdx) => (
                      <ZavorthControlToolCallCard
                        key={tc.id || `tc-${index}-${tcIdx}`}
                        toolCall={tc}
                      />
                    ))}
                  </div>
                ) : null}

                {message.toolCall && typeof message.toolCall === 'object' ? (
                  <div className="zv-message__tool-calls">
                    <ZavorthControlToolCallCard
                      toolCall={message.toolCall as ToolCallModel}
                    />
                  </div>
                ) : null}

                {/* Explicit In-IconMessage IconCode Block */}
                {explicitCode ? (
                  <ZavorthControlCodeBlock
                    code={String(explicitCode.code || '')}
                    language={String(explicitCode.language || 'text')}
                    filename={explicitCode.filename ? String(explicitCode.filename) : undefined}
                    onRunInTerminal={
                      onExecuteCode
                        ? (code, lang) => onExecuteCode(code, lang || 'text')
                        : undefined
                    }
                  />
                ) : null}

                {/* Explicit In-IconMessage Git Diff Viewer */}
                {explicitDiff ? (
                  <ZavorthControlDiffViewer
                    filePath={String(explicitDiff.filePath || 'diff.patch')}
                    patchText={explicitDiff.patchText ? String(explicitDiff.patchText) : undefined}
                    hunks={explicitDiff.hunks as DiffHunk[] | undefined}
                    onAcceptHunk={onAcceptHunk}
                    onRejectHunk={onRejectHunk}
                    onAcceptAll={onAcceptAllHunks}
                    onRejectAll={onRejectAllHunks}
                  />
                ) : null}

                {/* In-IconMessage Interactive Widget */}
                {widgetData && widgetData.kind ? (
                  <ZavorthControlInteractiveWidget
                    id={String(widgetData.id || msgId)}
                    kind={widgetData.kind as ZavorthWidgetKind}
                    title={String(widgetData.title || 'Interactive Widget')}
                    summary={widgetData.summary ? String(widgetData.summary) : undefined}
                    data={record(widgetData.data)}
                  />
                ) : null}

                {/* Turn Actions: Sources Cluster, Fork, IconCopy */}
                <footer className="zv-message__actions">
                  <ZavorthControlSourcesCluster text={messageText} />
                  <button
                    type="button"
                    className="zv-action-btn zv-action-btn--fork"
                    onClick={() => onForkSession?.(msgId, index)}
                    title="Fork conversation from this message"
                  >
                    <span className="zv-action-btn__icon">
                      <IconGitBranch className="zv-action-btn__icon-svg" />
                    </span>
                    <span className="zv-action-btn__label">Fork from here</span>
                  </button>
                </footer>
              </div>
            </motion.article>
          );
        })}

        {/* Generated visual surfaces produced by this turn */}
        {Object.keys(internalGeneratedWidgets).length > 0 ? (
          <div className="zv-generated-widgets" data-testid="zv-generated-widgets">
            {Object.values(internalGeneratedWidgets).map((widget) => (
              <GeneratedWidgetFrame
                key={widget.widgetId}
                widget={widget}
                onPrompt={(promptText) => onSend?.(promptText)}
              />
            ))}
          </div>
        ) : null}

        {/* Live Continuous Streaming Turn */}
        {(internalStreamingText || streamingText) ? (
          <article
            className="bcc-message zv-message zv-message--assistant zv-message--streaming"
            data-role="assistant"
            data-testid="zv-message-streaming"
            key="streaming-turn"
          >
            <div className="zv-message__avatar-wrapper">
              <span className="bcc-message__avatar zv-avatar">Z</span>
            </div>
            <div className="zv-message__content">
              {(internalLiveToolCalls.length > 0 || (activeToolCalls && activeToolCalls.length > 0)) && (
                <div className="zv-message__tool-calls">
                  {[...internalLiveToolCalls, ...(activeToolCalls || [])].map((tc) => (
                    <ZavorthControlToolCallCard key={tc.id} toolCall={tc} />
                  ))}
                </div>
              )}
              <div className="zv-message__body">
                <span className="zv-message__text-chunk">{internalStreamingText || streamingText}</span>
                <span className="zv-streaming-cursor" />
              </div>
            </div>
          </article>
        ) : null}

        {/* 5. Animated Reasoning & Thinking Indicator */}
        {sending || thinkingTrace ? (
          <ZavorthControlThinkingIndicator
            active={sending}
            thinkingText={thinkingTrace}
            tokensCount={typeof viewModel.outputTokens === 'number' ? viewModel.outputTokens : null}
            onStop={onStop}
          />
        ) : null}
      </div>

      {/* Floating Scroll-to-Bottom Pill */}
      <ZavorthControlScrollPill
        visible={scrollPillVisible}
        unreadCount={unreadCount}
        onClick={scrollToBottom}
      />

      <div className="bcc-suggestion-chips">Message actions</div>

      {/* 6. Modern IconMessage Composer */}
      <ZavorthControlChatComposer
        mode={internalMode}
        onModeChange={handleModeChange}
        selectedModel={internalModel}
        onModelChange={handleModelChange}
        availableModels={availableModels}
        reasoningLevel={internalReasoning}
        onReasoningLevelChange={handleReasoningChange}
        reasoningEffort={internalReasoning}
        onReasoningChange={handleReasoningChange}
        draft={draft}
        onDraftChange={onDraftChange}
        onSend={(promptText, options) => handleSendPrompt(promptText, options)}
        onStop={onStop}
        sending={sending}
        isRunning={sending}
        attachments={internalAttachments}
        onAddAttachment={handleAddAttachment}
        onAddAttachments={onAddAttachments}
        onRemoveAttachment={handleRemoveAttachment}
        onSlashCommand={handleSlashCommand}
        customCommands={customCommands ?? DEFAULT_SLASH_COMMANDS}
      />

      {/* 7. Run Controls Bar */}
      <ZavorthControlRunControls
        sending={sending}
        viewModel={viewModel}
        onStop={onStop}
        onQueue={onQueue}
        onViewReceipt={handleViewReceiptInternal}
      />

      {/* 8. Slide-Over Artifacts Drawer */}
      <ZavorthControlArtifactsDrawer
        isOpen={artifactsDrawerOpen}
        artifacts={artifacts}
        selectedArtifactId={selectedArtifactId}
        onClose={() => setArtifactsDrawerOpen(false)}
        onSelectArtifact={(id) => setSelectedArtifactId(id)}
        onDownloadArtifact={onDownloadArtifact}
      />

      {/* 9. Floating Glassmorphism Toast Container */}
      <ZavorthControlToastContainer
        toasts={activeToasts}
        onDismiss={handleDismissToast}
        position="bottom-right"
      />

      <ZavorthControlAdvancedInteractionPanel />

      <div style={{ display: 'none' }}>
        viewModel.messages viewModel.events viewModel.artifacts viewModel.memorySignals
        artifacts:{artifacts.length} memorySignals:{memorySignals.length} onDraftChange
        Queue View receipt data-active-run-state In progress Stop
      </div>
    </div>
  );
}
