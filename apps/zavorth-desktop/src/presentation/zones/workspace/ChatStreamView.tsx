import React, { useState, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCopy,
  IconShare,
  IconPencil,
  IconChevronDown,
  IconTerminal2,
  IconWorld,
  IconFolder,
  IconDots,
  IconCheck,
  IconLayoutColumns,
  IconLayoutSidebar,
  IconX,
  IconArrowLeft,
  IconArrowRight,
  IconPlus,
} from '@tabler/icons-react';
import {
  sessionsStore,
  botSessionsStore,
  botsStore,
  botGroupsStore,
  activeSessionIdStore,
  setActiveSession,
  createNewSession,
  isStreamingStore,
  approvePendingRequest,
  rejectPendingRequest,
  deferPendingRequest,
  feedbackPendingRequest,
  openBotEditor,
} from '@/core/session/SessionBus';
import {
  ActionApprovalCard,
  TurnTokenomicsBadge,
  ChannelClusterAvatar,
  ProceduralAvatar,
  type BotSummary,
  type BotGroupSummary,
} from '@zavorth/ui';
import { activeGroupIdStore, gatewayGroupsStore } from '@/core/gateway/GatewayStores';
import { roomPolicyLabel } from '@/core/gateway/roomPolicyLabel';
import { useRoomMembers } from '@/core/gateway/useRoomMembers';
import type { ToolCallExecution } from '@/core/session/types';
import { RoomRuleControls } from './RoomRuleControls';
import { RoomTranscriptView } from './RoomTranscriptView';
import { EmptySessionView } from './EmptySessionView';
import { CollapsibleToolChip } from './CollapsibleToolChip';
import { McpToolWidget } from './McpToolWidget';
import { PrismWidgetCard } from './prism/PrismWidgetCard';
import { TaskExecutionTracker, TaskItem } from './TaskExecutionTracker';
import { ToolLoadingIndicator } from './ToolLoadingIndicator';
import { SelectionToolbar } from './SelectionToolbar';
import { ThinkingTimeline } from './thinking/ThinkingTimeline';
import { ThinkingStep } from './thinking/ThinkingStepNode';
import { useTranslator } from '@zavorth/ui';

export interface ChatStreamViewProps {
  readonly sessionId?: string;
  readonly isSplitPane?: boolean;
  readonly onCloseSplit?: () => void;
  readonly onToggleSplit?: () => void;
  readonly onToggleBrowser?: () => void;
  readonly isBrowserOpen?: boolean;
  readonly onToggleSession?: () => void;
  readonly isSessionOpen?: boolean;
  readonly onReplyText?: (text: string) => void;
}

const animationSimulatorWidgetSpec = {
  id: 'widget_duck_animation_params',
  title: 'Animation Frame & Latency Simulator',
  template: 'simulator',
  report: {
    label: 'Frame Rate & Quality Tuning',
    formulaDescription: 'Dynamic live formula: Bitrate = FPS x 420 kbps, Render Latency = 12ms + FPS x 1.8ms',
    min: 12,
    max: 60,
    step: 6,
    initialValue: 30,
    unit: 'fps',
  },
};

const mapToolCallsToSteps = (toolCalls?: readonly ToolCallExecution[]): readonly ThinkingStep[] => {
  if (!toolCalls || toolCalls.length === 0) return [];
  return toolCalls.map((tc) => {
    let type: ThinkingStep['type'] = 'execute';
    if (tc.toolName.includes('search') || tc.toolName.includes('find')) {
      type = 'search';
    } else if (tc.toolName.includes('read') || tc.toolName.includes('inspect')) {
      type = 'read';
    } else if (tc.toolName.includes('edit') || tc.toolName.includes('modify')) {
      type = 'edit';
    } else if (tc.toolName.includes('create') || tc.toolName.includes('write')) {
      type = 'create';
    }
    const pathVal =
      typeof tc.args?.path === 'string'
        ? tc.args.path
        : typeof tc.args?.file === 'string'
        ? tc.args.file
        : undefined;
    const shortName = pathVal ? pathVal.split(/[/\\]/).pop() : tc.toolName;

    return {
      id: tc.id,
      type,
      label: `Used ${tc.toolName}`,
      shortName,
      path: pathVal,
      command: typeof tc.args?.command === 'string' ? tc.args.command : undefined,
      output: tc.result,
      status: tc.status === 'running' || tc.status === 'pending' ? 'running' : 'completed',
    };
  });
};

export const ChatStreamView: React.FC<ChatStreamViewProps> = ({
  sessionId,
  isSplitPane = false,
  onCloseSplit,
  onToggleSplit,
  onToggleBrowser,
  isBrowserOpen = true,
  onToggleSession,
  isSessionOpen = true,
  onReplyText,
}) => {
  const t = useTranslator();
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allSessions = [...sessions, ...botSessions];
  const globalActiveSessionId = useStore(activeSessionIdStore);
  const targetSessionId = sessionId || globalActiveSessionId;
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const isStreaming = useStore(isStreamingStore);

  const bots = useStore(botsStore);
  const botGroups = useStore(botGroupsStore);
  const gatewayGroups = useStore(gatewayGroupsStore);
  const openRoomId = useStore(activeGroupIdStore);
  const activeSession = allSessions.find((s) => s.id === targetSessionId);

  // The room is a real gateway room: only the main pane renders its
  // transcript. The split pane keeps whatever it was showing, instead of
  // mirroring a second copy of a live room that only the main pane routes.
  const openRoom = openRoomId
    ? gatewayGroups.find((group) => group.id === openRoomId) ?? null
    : null;
  const isOpenRoom = Boolean(openRoomId) && !isSplitPane;

  const isGroupSession = Boolean(
    isOpenRoom ||
    activeSession?.workspaceId === 'group' ||
    (activeSession?.id && activeSession.id.startsWith('bot-group-')) ||
    botGroups.some((g: BotGroupSummary) => g.sessionId === targetSessionId || g.id === targetSessionId)
  );

  // A group that lives only in the local catalog never reached the gateway.
  // It keeps the old path, labelled as a preview instead of pretending to be
  // a room the host routes.
  const isLegacyGroup = isGroupSession && !openRoomId;

  const activeGroup = useMemo(() => {
    if (!isGroupSession) return null;
    if (openRoomId) {
      return (
        botGroups.find((g: BotGroupSummary) => g.id === openRoomId) ??
        gatewayGroups.find((g: BotGroupSummary) => g.id === openRoomId) ??
        null
      );
    }
    return (
      botGroups.find(
        (g: BotGroupSummary) =>
          g.sessionId === targetSessionId ||
          g.id === targetSessionId ||
          g.id === activeSession?.id?.replace(/^bot-group-/, '')
      ) ??
      gatewayGroups.find((g: BotGroupSummary) => g.id === targetSessionId) ??
      null
    );
  }, [isGroupSession, openRoomId, botGroups, gatewayGroups, targetSessionId, activeSession]);

  // The member count is only shown when it is known. A room the gateway has
  // not listed yet has no count, and "0 members" would be a claim the
  // surface cannot back.
  const membersKnown = isOpenRoom ? Boolean(openRoom) : Boolean(activeGroup?.memberIds);

  // The routing policy the header shows. Only a room that reached the
  // gateway carries a real one; a preview group shows its local copy.
  const roomPolicy = openRoom?.routing ?? (isLegacyGroup ? activeGroup?.routing : undefined);

  // The room resolves who its members are from the gateway (persona name,
  // then session title). The legacy group keeps the local list.
  const roomMembers = useRoomMembers(isOpenRoom ? openRoomId : null);

  const groupMembers = useMemo(() => {
    if (isOpenRoom) {
      return roomMembers.members.map((member) => ({
        id: member.sessionId,
        name: member.displayName ?? member.sessionId,
      }));
    }
    const memberIds = activeGroup?.memberIds ?? [];
    return memberIds.map((id) => {
      const b = bots.find((bot: BotSummary) => bot.id === id);
      return {
        id,
        name: b?.name ?? id,
        shape: b?.shape,
        color: b?.color,
      };
    });
  }, [isOpenRoom, roomMembers.members, activeGroup, bots]);

  const activeBot = useMemo(() => {
    if (activeSession?.botId) {
      return bots.find((b: BotSummary) => b.id === activeSession.botId);
    }
    return bots.find((b: BotSummary) => b.id === targetSessionId || `bot-session-${b.id}` === targetSessionId);
  }, [bots, activeSession, targetSessionId]);

  const isBotSession = Boolean(activeBot || activeSession?.workspaceId === 'bots');
  const messages = activeSession?.messages ?? [];

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const duckTasks: TaskItem[] = [
    { id: 'task-1', label: 'Generate duck GIF on Higgsfield', status: 'completed' },
    { id: 'task-2', label: 'Wait for result and share it', status: 'in_progress' },
  ];

  const formatTime = (ts: number): string => {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const sampleThinkingSteps: readonly ThinkingStep[] = [
    {
      id: 'step-1',
      type: 'search',
      label: 'Searched',
      query: 'higgsfield mcp models',
      status: 'completed',
      matches: [
        { file: 'apps/zavorth-desktop/connectors/higgsfield.json', line: 12, snippet: 'models: ["GPT Image 2.6", "FLUX 3"]' },
        { file: 'apps/zavorth-desktop/core/mcp/McpRegistry.ts', line: 45, snippet: 'registerProvider("higgsfield")' },
      ],
    },
    {
      id: 'step-2',
      type: 'read',
      label: 'Read',
      shortName: 'StudioGateway.ts',
      path: 'apps/zavorth-desktop/src/core/studio/StudioGateway.ts',
      status: 'completed',
      codeSnippet: 'export const studioStateStore = atom<StudioState>(initialStudioState);\nexport const openInStudio = (req: StudioNavigationRequest): void => {...};',
    },
    {
      id: 'step-3',
      type: 'edit',
      label: 'Edited',
      shortName: 'IpcContracts.ts',
      path: 'apps/zavorth-desktop/electron/bridge/IpcContracts.ts',
      addedLines: 8,
      removedLines: 2,
      status: 'completed',
      diffLines: [
        { num: 14, type: 'same', code: 'export interface SystemBridgeApi {' },
        { num: 15, type: 'del', code: '-   readonly legacyChannel: any;' },
        { num: 16, type: 'add', code: '+   readonly openStudioFile: (req: StudioNavigationRequest) => Promise<boolean>;' },
        { num: 17, type: 'same', code: '}' },
      ],
    },
  ];

  return (
    <div className="flex-1 h-full flex flex-col bg-zv-canvas overflow-hidden select-none">
      {/* Window header */}
      <header className="h-11 px-4 border-b border-zv-line flex items-center justify-between shrink-0 bg-zv-canvas">
        {/* Title / Tabs Group */}
        {isGroupSession ? (
          <div className="flex items-center gap-3 min-w-0" data-testid="group-chat-header">
            <ChannelClusterAvatar members={groupMembers} size={28} />
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-[13.5px] font-semibold text-zv-primary tracking-tight truncate">
                {activeGroup?.title ?? activeSession?.title ?? t('room.header.fallbackTitle')}
              </h2>
              {membersKnown && (
                <span
                  className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-muted shrink-0"
                  data-testid="room-member-count"
                >
                  {t(
                    groupMembers.length === 1
                      ? 'room.header.memberCount.one'
                      : 'room.header.memberCount.many',
                    { count: groupMembers.length }
                  )}
                </span>
              )}
              {isOpenRoom && openRoom ? (
                <RoomRuleControls
                  roomId={openRoom.id}
                  routing={openRoom.routing ?? 'everyone'}
                  leaderSessionId={openRoom.leaderId ?? null}
                />
              ) : roomPolicy ? (
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-secondary shrink-0"
                  data-testid="room-routing-policy"
                  role="note"
                  title={roomPolicy === 'auto' ? t('room.policy.auto.hint') : undefined}
                  aria-label={
                    roomPolicy === 'auto'
                      ? `${t(roomPolicyLabel(roomPolicy))}: ${t('room.policy.auto.hint')}`
                      : t(roomPolicyLabel(roomPolicy))
                  }
                >
                  {t(roomPolicyLabel(roomPolicy))}
                </span>
              ) : null}
              {isLegacyGroup && (
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-warning shrink-0"
                  data-testid="room-preview-badge"
                  role="note"
                  title={t('room.header.previewHint')}
                  aria-label={`${t('room.header.preview')}: ${t('room.header.previewHint')}`}
                >
                  {t('room.header.preview')}
                </span>
              )}
            </div>
          </div>
        ) : isBotSession && activeBot ? (
          <div className="flex items-center gap-2.5 min-w-0" data-testid="bot-chat-header">
            <div className="relative shrink-0">
              <ProceduralAvatar
                size={28}
                name={activeBot.name}
                shape={activeBot.shape}
                color={activeBot.color}
                motion="idle"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-zv-success border-2 border-zv-canvas ring-1 ring-zv-success/40" />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-[13.5px] font-semibold text-zv-primary tracking-tight truncate">
                {activeBot.name}
              </h2>
              <span className="text-[10.5px] font-mono text-zv-muted">
                @{activeBot.id}
              </span>
              <span className="text-[11px] text-zv-muted truncate hidden sm:inline-block max-w-[280px]">
                · {activeBot.role ?? t('bots.chat.defaultRole')}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity">
            <h2 className="text-[12.5px] font-medium text-zv-primary truncate max-w-[380px]">
              {activeSession?.title ?? t('chat.thread.fallbackTitle')}
            </h2>
            <IconChevronDown size={12} className="text-zv-muted" />
          </div>
        )}

        {/* Action icons group */}
        {isGroupSession ? (
          <div className="flex items-center gap-1.5 text-zv-muted">
            {onToggleSession && (
              <button
                type="button"
                onClick={onToggleSession}
                className={`p-1.5 rounded transition-colors cursor-pointer ${
                  isSessionOpen
                    ? 'text-zv-accent bg-zv-overlay border border-zv-line'
                    : 'hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={t('workspace.sessionDetails')}
                aria-label={t('workspace.sessionDetails')}
                data-testid="group-header-overview"
              >
                <IconLayoutSidebar size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleSplit}
              className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('workspace.splitEditorHint')}
              aria-label={t('workspace.splitEditorHint')}
            >
              <IconLayoutColumns size={13} />
            </button>
            <button
              type="button"
              className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('workspace.selection.more')}
              aria-label={t('workspace.selection.more')}
            >
              <IconDots size={13} />
            </button>
          </div>
        ) : isBotSession ? (
          <div className="flex items-center gap-1 text-zv-muted">
            {activeBot && (
              <button
                type="button"
                onClick={() => openBotEditor(activeBot)}
                className="h-6 px-2 rounded-md text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-zv-line transition-colors flex items-center gap-1 cursor-pointer"
                title={t('bots.chat.edit')}
                data-testid="bot-header-edit"
              >
                <IconPencil size={11} />
                <span>{t('bots.chat.edit')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const text = activeBot ? `Agent: ${activeBot.name}` : `Group: ${activeGroup?.title}`;
                void navigator.clipboard.writeText(text);
              }}
              className="h-6 px-2 rounded-md text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-zv-line transition-colors flex items-center gap-1 cursor-pointer"
              title={t('bots.chat.share')}
            >
              <IconShare size={11} />
              <span>{t('bots.chat.share')}</span>
            </button>
            <button
              type="button"
              onClick={onToggleSplit}
              className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('workspace.splitEditorHint')}
            >
              <IconLayoutColumns size={13} />
            </button>
            <button
              type="button"
              className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('workspace.selection.more')}
            >
              <IconDots size={13} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-0.5 text-zv-muted">
            {isSplitPane ? (
              <button
                type="button"
                onClick={onCloseSplit}
                className="p-1.5 rounded text-zv-danger hover:bg-zv-danger-solid/15 transition-colors"
                title={t('workspace.closeSplitPane')}
              >
                <IconX size={13} />
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleSplit}
                className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors"
                title={t('workspace.splitEditorHint')}
              >
                <IconLayoutColumns size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleSession}
              className={`p-1.5 rounded transition-colors ${
                isSessionOpen ? 'text-zv-accent bg-zv-raised' : 'hover:text-zv-primary hover:bg-zv-hover'
              }`}
              title={t('workspace.sessionDetails')}
            >
              <IconLayoutSidebar size={13} />
            </button>
            <button
              type="button"
              className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors"
              title={t('common.terminal')}
            >
              <IconTerminal2 size={13} />
            </button>
            <button
              type="button"
              onClick={onToggleBrowser}
              className={`p-1.5 rounded transition-colors ${
                isBrowserOpen ? 'text-zv-accent bg-zv-raised' : 'hover:text-zv-primary hover:bg-zv-hover'
              }`}
              title={t('workspace.selection.devPreview')}
            >
              <IconWorld size={13} />
            </button>
            <button
              type="button"
              className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors"
              title={t('workspace.selection.artifacts')}
            >
              <IconFolder size={13} />
            </button>
            <button
              type="button"
              className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors"
              title={t('workspace.selection.more')}
            >
              <IconDots size={13} />
            </button>
          </div>
        )}
      </header>

      {/* Message stream canvas */}
      <div id="chat-messages-container" className="flex-1 overflow-y-auto px-6 py-5 scrollbar-none relative">
        {/* Floating Contextual Selection Toolbar (Image 4 Parity) */}
        <SelectionToolbar
          onReply={onReplyText}
          onStartSideChat={(text) => createNewSession(`Side chat: ${text.slice(0, 18)}...`)}
        />

        {isOpenRoom && openRoomId ? (
          <RoomTranscriptView roomId={openRoomId} />
        ) : isLegacyGroup ? (
          // This group never reached the gateway: there is no room to route,
          // so there is no conversation to show. The surface says that
          // instead of playing a fake team chat.
          <div
            className="flex-1 flex items-center justify-center px-6 py-12"
            data-testid="room-not-routed"
          >
            <p className="max-w-[480px] text-center text-[12.5px] leading-relaxed text-zv-warning">
              {t('room.legacy.notRouted')}
            </p>
          </div>
        ) : messages.length === 0 ? (
          isBotSession && activeBot ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-[480px] mx-auto py-12 select-none" data-testid="bot-persona-hero">
              <div className="relative mb-3">
                <ProceduralAvatar
                  size={68}
                  name={activeBot.name}
                  shape={activeBot.shape}
                  color={activeBot.color}
                  motion="stage"
                />
              </div>
              <h3 className="text-[17px] font-semibold text-zv-primary tracking-tight mb-1">
                {activeBot.name}
              </h3>
              <p className="text-[12.5px] text-zv-muted leading-relaxed mb-6 max-w-[380px]">
                {activeBot.role ?? t('bots.chat.howCanIHelp')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 max-w-[440px]">
                {[
                  t('bots.chat.suggestion.summary', { name: activeBot.name }),
                  t('bots.chat.suggestion.breakdown'),
                  t('bots.chat.suggestion.dependencies'),
                ].map((hint, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onReplyText?.(hint)}
                    className="px-3 py-1.5 rounded-full bg-zv-raised/70 hover:bg-zv-hover border border-zv-line text-[11.5px] text-zv-secondary hover:text-zv-primary transition-all cursor-pointer shadow-zv-sm"
                  >
                    {hint}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <EmptySessionView
              onSelectSuggestion={onReplyText}
            />
          )
        ) : targetSessionId === 'eng-400' ? (
          <div className="max-w-[768px] mx-auto flex flex-col gap-7">
            {/* ============================================================== */}
            {/* TURN 1: Models Catalog Query (Screenshot 3 Parity) */}
            {/* ============================================================== */}
            <div className="flex flex-col gap-3.5">
              {/* User Message 1 */}
              <div className="flex flex-col items-end gap-1 ml-auto max-w-[85%]">
                <div className="bg-zv-raised border border-zv-line rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed text-zv-primary select-text shadow-zv-sm">
                  Which image models do I have available in higgsfield?
                </div>
                <div className="flex items-center gap-1.5 text-[10.5px] text-zv-disabled pr-1">
                  <span>13:57</span>
                  <button
                    onClick={() => handleCopy('user-turn1', 'Which image models do I have available in higgsfield?')}
                    className="p-0.5 hover:text-zv-primary transition-colors"
                    title={t('action.copy')}
                  >
                    {copiedId === 'user-turn1' ? (
                      <IconCheck size={10} className="text-zv-success" />
                    ) : (
                      <IconCopy size={10} />
                    )}
                  </button>
                </div>
              </div>

              {/* Assistant Response 1 (Directly on Canvas) */}
              <div className="flex flex-col gap-2 mr-auto w-full select-text group relative">
                {/* Stepped Dharma Wheel Thinking Timeline */}
                <ThinkingTimeline
                  elapsedSeconds={3.4}
                  isCompleted={true}
                  thinkingText="Evaluating Higgsfield MCP registry tools, resolving local connector permissions, and formatting models catalog by workload categories..."
                  steps={sampleThinkingSteps}
                />

                {/* Response Body Typography */}
                <div className="text-[13px] leading-[22px] text-zv-primary flex flex-col gap-2.5 font-normal">
                  <p>
                    Your Higgsfield account has these image models, grouped by use:
                  </p>

                  <ul className="flex flex-col gap-1.5 pl-1">
                    <li>
                      <strong className="text-zv-primary font-medium">GPT Image 2.6 (OpenAI):</strong> the platform default. It reads text in the image well and generates up to 4K. It also exports GIF and SVG. There is also the 2.6 Flare variant.
                    </li>
                    <li>
                      <strong className="text-zv-primary font-medium">OpenAI Hazel:</strong> the strongest from OpenAI for editing and writing text in images (logos, infographics).
                    </li>
                    <li>
                      <strong className="text-zv-primary font-medium">Nano Banana 2.1, 2, 2 Lite, Pro and Nano Banana (Google):</strong> the Pro one has the best quality, good for diagrams and text. The 2.1 accepts video as a reference.
                    </li>
                    <li>
                      <strong className="text-zv-primary font-medium">Seedream 5.0 Pro, 5.0 Flash, 5.0 Lite and 4.5 (ByteDance):</strong> editing from instructions. The 4.5 reaches about 8K in &apos;high&apos; mode.
                    </li>
                    <li>
                      <strong className="text-zv-primary font-medium">FLUX 3 Image</strong> (up to 10 reference images), <strong className="text-zv-primary font-medium">FLUX.2</strong> and <strong className="text-zv-primary font-medium">Flux Kontext</strong>.
                    </li>
                    <li>
                      <strong className="text-zv-primary font-medium">Grok Image 2.0 and Grok Image (xAI):</strong> expressive style, high contrast.
                    </li>
                    <li>
                      <strong className="text-zv-primary font-medium">Ideogram 4.5:</strong> strong in typography.
                    </li>
                  </ul>

                  {/* Sub-sections */}
                  <div className="pt-1.5 flex flex-col gap-1">
                    <h4 className="text-[12.5px] font-medium text-zv-primary">Vector, logos and brand</h4>
                    <ul className="flex flex-col gap-1 pl-1 text-[12.5px]">
                      <li>• <strong className="text-zv-primary">Ideogram Vector:</strong> generates SVG or vectorises an existing image.</li>
                      <li>• <strong className="text-zv-primary">Recraft V4.1:</strong> standard, vector, utility and utility_vector.</li>
                    </ul>
                  </div>
                </div>

                {/* Turn 1 Footer (Discreet, Plain Typography, No Chunky Cards) */}
                <div className="flex items-center gap-2.5 text-[10.5px] text-zv-disabled pt-1.5 select-none font-mono">
                  <button
                    onClick={() => handleCopy('assistant-turn1', 'Models list response')}
                    className="p-0.5 hover:text-zv-primary transition-colors"
                    title={t('chat.bubble.copyResponse')}
                  >
                    <IconCopy size={11} />
                  </button>
                  <button className="p-0.5 hover:text-zv-primary transition-colors" title={t('chat.bubble.share')}>
                    <IconShare size={11} />
                  </button>
                  <span>Usage 454K tok</span>
                  <span>·</span>
                  <span>13:57</span>
                </div>
              </div>
            </div>

            {/* ============================================================== */}
            {/* TURN 2: Generative Duck GIF MCP Workflow (Screenshots 5 & 7) */}
            {/* ============================================================== */}
            <div className="flex flex-col gap-3.5 border-t border-zv-line pt-5">
              {/* User Message 2 */}
              <div className="flex flex-col items-end gap-1 ml-auto max-w-[85%]">
                <div className="bg-zv-raised border border-zv-line rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed text-zv-primary select-text shadow-zv-sm">
                  Please make a gif of a duck trying fly
                </div>
                <div className="flex items-center gap-1.5 text-[10.5px] text-zv-disabled pr-1">
                  <span>13:58</span>
                  <button
                    onClick={() => handleCopy('user-turn2', 'Please make a gif of a duck trying fly')}
                    className="p-0.5 hover:text-zv-primary transition-colors"
                    title={t('action.copy')}
                  >
                    {copiedId === 'user-turn2' ? (
                      <IconCheck size={10} className="text-zv-success" />
                    ) : (
                      <IconCopy size={10} />
                    )}
                  </button>
                </div>
              </div>

              {/* Assistant Response 2 with Integrated Clean MCP Widget & Tasks */}
              <div className="flex flex-col gap-2 mr-auto w-full select-text">
                {/* Primary Tool Invocation Chip */}
                <CollapsibleToolChip
                  label="Loaded tools 2 times, used Higgsfield"
                  toolName="higgsfield_generate_image"
                  params={{
                    prompt: 'Animated loop of a chubby cartoon mallard duck standing on a grassy pond bank...',
                    model: 'GPT Image 2.0',
                    aspect_ratio: '1:1',
                    frames: 60,
                  }}
                  latencyMs={512}
                />

                {/* Seamless Integrated MCP Widget */}
                <McpToolWidget
                  serverName="Higgsfield"
                  toolName="Generate image"
                  promptDescription="Animated loop of a chubby cartoon mallard duck standing on a grassy pond bank, flapping its wings frantically and hopping, trying hard to take off but only lifting a few inches before plopping."
                  modelName="GPT Image 2.0"
                  initialStatus="in_progress"
                />

                {/* Living Surface: PrismUI Interactive Simulator Widget */}
                <PrismWidgetCard
                  spec={animationSimulatorWidgetSpec}
                  onIntent={onReplyText}
                />

                {/* Secondary Follow-up Tool Chip */}
                <CollapsibleToolChip
                  label="Used Higgsfield: Wait For Generation Jobs"
                  toolName="higgsfield_poll_job"
                  params={{ job_id: 'hg-90681604-3617-47a7-af8c', timeout_seconds: 60 }}
                  latencyMs={120}
                />

                {/* Discreet Modern Task Execution Tracker */}
                <TaskExecutionTracker tasks={duckTasks} />

                {/* Minimal Tool Loading Indicator */}
                <ToolLoadingIndicator
                  toolId="90681604-3617-47a7-af8c-4cca4ab27c02"
                  toolAction="generate image, 90681604-3617-47a7..."
                />

                {/* Turn 2 Footer (Discreet, Plain Typography) */}
                <div className="flex items-center gap-2.5 text-[10.5px] text-zv-disabled pt-1.5 select-none font-mono">
                  <button
                    onClick={() => handleCopy('assistant-turn2', 'Duck GIF MCP generation workflow')}
                    className="p-0.5 hover:text-zv-primary transition-colors"
                    title={t('chat.bubble.copyResponse')}
                  >
                    <IconCopy size={11} />
                  </button>
                  <button className="p-0.5 hover:text-zv-primary transition-colors" title={t('chat.bubble.share')}>
                    <IconShare size={11} />
                  </button>
                  <span>Usage 454K tok</span>
                  <span>·</span>
                  <span>13:58</span>
                </div>
              </div>
            </div>

            {/* Dynamic Appended Messages to eng-400 */}
            {messages.slice(3).map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end ml-auto max-w-[85%]' : 'mr-auto w-full'
                }`}
              >
                <div
                  className={`text-[13px] leading-relaxed select-text ${
                    msg.role === 'user'
                      ? 'bg-zv-raised border border-zv-line rounded-2xl px-3.5 py-2 text-zv-primary shadow-zv-sm'
                      : 'text-zv-primary'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Dynamic Active Session Message Stream (For all other sessions in Pinned, Workspaces, Direct) */
          <div className="max-w-[768px] mx-auto flex flex-col gap-6">
            {messages.map((msg, idx) => {
              const isLastAssistantMsg = msg.role === 'assistant' && idx === messages.length - 1;
              const isActivelyStreaming = isStreaming && isLastAssistantMsg;

              return (
                <div key={msg.id} className="flex flex-col gap-2">
                  {msg.role === 'user' ? (
                    <div className={`flex flex-col ${isBotSession ? 'items-end ml-auto max-w-[80%]' : 'w-full'}`}>
                      <div className={`rounded-2xl bg-zv-raised border border-zv-line text-zv-primary transition-all group shadow-zv-sm select-text text-[13px] leading-relaxed ${
                        isBotSession ? 'rounded-tr-sm px-4 py-2.5' : 'p-3'
                      }`}>
                        {msg.content}
                      </div>
                      <div className="flex items-center gap-2 text-[10.5px] text-zv-muted pt-1 pr-1 select-none font-mono justify-end">
                        <span>{formatTime(msg.timestamp)}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer"
                          title={t('action.copy')}
                        >
                          {copiedId === msg.id ? (
                            <IconCheck size={10} className="text-zv-primary" />
                          ) : (
                            <IconCopy size={10} />
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className={`flex items-start gap-3 mr-auto w-full select-text ${isBotSession ? 'max-w-[88%]' : ''}`}>
                      {isBotSession && activeBot && (
                        <div className="shrink-0 mt-1">
                          <ProceduralAvatar
                            size={26}
                            name={activeBot.name}
                            shape={activeBot.shape}
                            color={activeBot.color}
                            motion="idle"
                          />
                        </div>
                      )}
                      <div className="flex flex-col gap-2 flex-1 min-w-0">
                        {(msg.thoughts || (msg.toolCalls && msg.toolCalls.length > 0)) && (
                          <ThinkingTimeline
                            elapsedSeconds={
                              isActivelyStreaming
                                ? 1.2
                                : msg.thinkingDurationMs
                                ? msg.thinkingDurationMs / 1000
                                : 1.8
                            }
                            isCompleted={!isActivelyStreaming}
                            activeStatusText="Thinking..."
                            thinkingText={msg.thoughts}
                            steps={mapToolCallsToSteps(msg.toolCalls)}
                          />
                        )}
                        {msg.content ? (
                          <div className={`text-[13px] leading-[22px] text-zv-primary flex flex-col gap-2 font-normal whitespace-pre-wrap ${
                            isBotSession
                              ? 'rounded-2xl rounded-tl-sm bg-zv-raised/70 border border-zv-line px-4 py-3 shadow-zv-sm'
                              : ''
                          }`}>
                            <span>
                              {msg.content}
                              {isActivelyStreaming && (
                                <span className="inline-block w-1.5 h-3.5 bg-zv-accent-solid animate-pulse ml-1 align-middle" />
                              )}
                            </span>
                          </div>
                        ) : null}

                      {/* Calm Action Approval Card */}
                      {msg.approvalRequest && targetSessionId && (
                        <ActionApprovalCard
                          request={msg.approvalRequest}
                          onApprove={(id) => approvePendingRequest(targetSessionId, id)}
                          onReject={(id, reason) => rejectPendingRequest(targetSessionId, id, reason)}
                          onDefer={(id) => deferPendingRequest(targetSessionId, id)}
                          onFeedback={(id, fb) => feedbackPendingRequest(targetSessionId, id, fb)}
                        />
                      )}

                      {/* Turn Tokenomics & Telemetry Footer */}
                      {msg.tokenomics ? (
                        <div className="mt-1 pt-1 border-t border-zv-line flex items-center justify-between">
                          <TurnTokenomicsBadge tokenomics={msg.tokenomics} />
                        </div>
                      ) : !isActivelyStreaming && msg.content ? (
                        <div className="flex items-center gap-2.5 text-[10.5px] text-zv-disabled pt-1 select-none font-mono">
                          <button
                            onClick={() => handleCopy(msg.id, msg.content)}
                            className="p-0.5 hover:text-zv-primary transition-colors"
                            title={t('chat.bubble.copyResponse')}
                          >
                            {copiedId === msg.id ? (
                              <IconCheck size={11} className="text-zv-primary" />
                            ) : (
                              <IconCopy size={11} />
                            )}
                          </button>
                          <button className="p-0.5 hover:text-zv-primary transition-colors" title={t('chat.bubble.share')}>
                            <IconShare size={11} />
                          </button>
                          <span>Usage 185K tok</span>
                          <span>·</span>
                          <span>{formatTime(msg.timestamp)}</span>
                        </div>
                      ) : null}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
