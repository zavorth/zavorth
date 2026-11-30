import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconPlus,
  IconArrowUp,
  IconChevronDown,
  IconMicrophone,
  IconPlayerStop,
  IconCrosshair,
  IconX,
  IconFolder,
  IconFolderPlus,
  IconCheck,
} from '@tabler/icons-react';
import {
  addMessageToActiveSession,
  getActiveSession,
  selectedModelStore,
  effortLevelStore,
  permissionModeStore,
  pickedElementStore,
  activeWorkspaceStore,
  projectsStore,
  attachPickedElement,
  type PickedElement,
  updateSelectedModel,
  updateEffortLevel,
  updatePermissionMode,
  updateActiveWorkspace,
  promptOpenProjectFolder,
  initRuntimeSync,
  isStreamingStore,
  cancelActiveStream,
  botsStore,
} from '@/core/session/SessionBus';
import {
  buildMentionCandidates,
  filterMentionCandidates,
  findMentionQuery,
  type MentionCandidate,
  type MentionQuery,
} from '@/core/session/mentions';
import {
  defaultActionRegistry,
  parseReferenceToken,
  resolveReferences,
  type ParsedReferenceToken,
  type ReferenceCandidate,
  type ReferenceResolverPort,
  type ComposerDraftAttachment,
} from '@zavorth/core';
import {
  CheckpointBadge,
  ContextCompactionNotice,
  EffortPanel,
  GlyphSpinner,
  StatusStack,
  normalizeEffortAlias,
  triggerHaptic,
  useComposerDraftUndo,
  useKeybinding,
  useToast,
  useTranslator,
} from '@zavorth/ui';
import {
  canUndoTurnStore,
  checkpointsStore,
  compactionNoticeStore,
  dismissStatusStackItem,
  recordTurnSnapshot,
  statusStackGroupsStore,
  undoLastTurn,
} from '@/core/shell/LayoutBus';
import { systemInfoStore } from '@/core/settings/SettingsBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  IPC_CHANNELS,
  type FileTreeNode,
  type DevServerCandidate,
  type NativePickedFile,
} from '../../../../electron/bridge/IpcContracts.js';
import { registerComposerFileAttachmentConsumer } from '@/core/composer/ComposerFileAttachments';
import { CommandMenuPopover } from './CommandMenuPopover';
import { ModelSelectorPopover, type ModelOption } from './ModelSelectorPopover';
import { PermissionPopover } from './PermissionPopover';
import { ConnectorsPopover } from './ConnectorsPopover';
import { MentionPopover } from './MentionPopover';
import { contextWindowStore } from '@/core/context/ContextWindowStore';
import {
  activeGroupIdStore,
  chatMessagesStore,
  chatStreamingStore,
} from '@/core/gateway/GatewayStores';
import { sendConversationMessage } from '@/core/conversation/DesktopConversationService';
import { selectedConversationStore } from '@/core/conversation/ConversationStore';

export interface ComposerProps {
  readonly isRunning?: boolean;
  readonly onStop?: () => void;
  readonly initialPrompt?: string;
  readonly onTriggerPick?: () => void;
}

export const TwoLineComposer: React.FC<ComposerProps> = ({
  isRunning = false,
  onStop,
  initialPrompt = '',
  onTriggerPick,
}) => {
  const t = useTranslator();
  const toast = useToast();
  const activeSession = getActiveSession();
  const lastAppliedPickedRef = useRef<ReturnType<typeof pickedElementStore.get>>(null);
  const skipPickedAttachmentEffectRef = useRef(false);
  const syncPickedFromAttachments = React.useCallback(
    (nextAttachments: readonly ComposerDraftAttachment[]) => {
      const elementAttachment = nextAttachments.find(
        (item) => item.kind === 'element' && typeof item.selector === 'string',
      );
      if (elementAttachment && elementAttachment.selector) {
        const currentPicked = pickedElementStore.get();
        if (currentPicked?.selector !== elementAttachment.selector) {
          const nextPicked: PickedElement = {
            id: elementAttachment.elementId ?? elementAttachment.id,
            selector: elementAttachment.selector,
            tag: elementAttachment.tag ?? '',
            text: elementAttachment.text ?? '',
            summary: elementAttachment.summary ?? elementAttachment.text ?? '',
          };
          lastAppliedPickedRef.current = nextPicked;
          skipPickedAttachmentEffectRef.current = true;
          attachPickedElement(nextPicked);
        }
      } else if (pickedElementStore.get() !== null) {
        lastAppliedPickedRef.current = null;
        skipPickedAttachmentEffectRef.current = true;
        attachPickedElement(null);
      }
    },
    [],
  );
  const {
    draft: prompt,
    setDraft: setPrompt,
    attachments,
    setAttachments,
    recordUndoPoint,
    withUndoPoint,
    undo: undoDraft,
    redo: redoDraft,
    canUndo: canUndoDraft,
    canRedo: canRedoDraft,
    reset: resetDraft,
    handleKeyDown: handleDraftKeyDown,
  } = useComposerDraftUndo({
    initialText: initialPrompt,
    sessionId: activeSession?.id,
    onAttachmentsChange: syncPickedFromAttachments,
  });
  const selectedModel = useStore(selectedModelStore);
  const effort = useStore(effortLevelStore);
  const mode = useStore(permissionModeStore);
  const pickedElement = useStore(pickedElementStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const projects = useStore(projectsStore);
  const sessionIsStreaming = useStore(isStreamingStore);
  const gatewayIsStreaming = useStore(chatStreamingStore);
  const activeGroupId = useStore(activeGroupIdStore);
  const groupMessages = useStore(chatMessagesStore);
  const bots = useStore(botsStore);
  const isGroupSession = activeGroupId !== null;
  const activeStreaming = isGroupSession ? gatewayIsStreaming : sessionIsStreaming || isRunning;

  // Popover toggle states
  const [isCommandMenuOpen, setIsCommandMenuOpen] = useState(false);
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [isPermissionOpen, setIsPermissionOpen] = useState(false);
  const [isConnectorsOpen, setIsConnectorsOpen] = useState(false);
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);
  const [isEffortPanelOpen, setIsEffortPanelOpen] = useState(false);
  const [groupDeliveryUnavailable, setGroupDeliveryUnavailable] = useState(false);

  useEffect(() => {
    setGroupDeliveryUnavailable(false);
    setIsCommandMenuOpen(false);
    setIsModelOpen(false);
    setIsPermissionOpen(false);
    setIsConnectorsOpen(false);
    setIsWorkspaceMenuOpen(false);
    setIsEffortPanelOpen(false);
  }, [activeGroupId]);

  const commandRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<HTMLDivElement>(null);
  const permissionRef = useRef<HTMLDivElement>(null);
  const connectorsRef = useRef<HTMLDivElement>(null);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const effortPanelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const composerFileAttachmentHandlerRef = useRef<(files: readonly NativePickedFile[]) => boolean>(() => false);

  // Mention autocomplete
  const [mentionQuery, setMentionQuery] = useState<MentionQuery | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const mentionCandidates = useMemo(() => buildMentionCandidates(bots ?? []), [bots]);
  const mentionRouteCandidates = useMemo(
    () => mentionCandidates.map((candidate) => ({
      sessionId: candidate.id,
      agentId: candidate.id,
      name: candidate.name,
      role: candidate.role,
    })),
    [mentionCandidates],
  );
  const mentionMatches = useMemo(
    () => (mentionQuery ? filterMentionCandidates(mentionCandidates, mentionQuery.text) : []),
    [mentionCandidates, mentionQuery],
  );
  const isMentionOpen = mentionQuery !== null && mentionMatches.length > 0;

  useEffect(() => {
    void initRuntimeSync();
  }, []);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (commandRef.current && !commandRef.current.contains(target)) {
        setIsCommandMenuOpen(false);
      }
      if (modelRef.current && !modelRef.current.contains(target)) {
        setIsModelOpen(false);
      }
      if (permissionRef.current && !permissionRef.current.contains(target)) {
        setIsPermissionOpen(false);
      }
      if (connectorsRef.current && !connectorsRef.current.contains(target)) {
        setIsConnectorsOpen(false);
      }
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(target)) {
        setIsWorkspaceMenuOpen(false);
      }
      if (effortPanelRef.current && !effortPanelRef.current.contains(target)) {
        setIsEffortPanelOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const closeAllPopovers = () => {
    setIsCommandMenuOpen(false);
    setIsModelOpen(false);
    setIsPermissionOpen(false);
    setIsConnectorsOpen(false);
    setIsWorkspaceMenuOpen(false);
    setIsEffortPanelOpen(false);
  };

  const resetSubmittedComposer = () => {
    resetDraft('');
    setAttachments([]);
    setMentionQuery(null);
    attachPickedElement(null);
    closeAllPopovers();
  };

  const handleSend = async (): Promise<void> => {
    if (activeStreaming) {
      if (isGroupSession) {
        setGroupDeliveryUnavailable(true);
        toast.error(t('statusbar.state.unavailable'));
        return;
      }
      triggerHaptic('cancel');
      cancelActiveStream();
      onStop?.();
      return;
    }

    const trimmed = prompt.trim();
    const target = selectedConversationStore.get();
    if (!target || (isGroupSession && (!trimmed || target.kind !== 'channel'))) {
      if (isGroupSession) setGroupDeliveryUnavailable(true);
      toast.error(t('statusbar.state.unavailable'));
      return;
    }
    if (!isGroupSession && !trimmed && !pickedElement) return;

    const element = pickedElement;
    const activeAgentId = getActiveSession()?.botId;
    try {
      const result = await sendConversationMessage({
        target,
        message: trimmed,
        elementContext: !isGroupSession && element
          ? {
              selector: element.selector,
              text: element.text,
              outerHtml: element.summary,
            }
          : undefined,
        mentionCandidates: isGroupSession ? [] : mentionRouteCandidates,
        activeAgentId,
      });
      if (selectedConversationStore.get()?.id !== result.conversationId) return;
      if (result.status === 'rejected') throw new Error('The conversation backend rejected the message.');

      triggerHaptic('submit');
      recordTurnSnapshot({
        turnId: `turn-${Date.now()}`,
        prompt: trimmed,
        timestamp: Date.now(),
      });
      resetSubmittedComposer();
      if (isGroupSession) setGroupDeliveryUnavailable(false);

      for (const mention of result.mentionDeliveries.filter((delivery) => !delivery.ok)) {
        const agent = mentionCandidates.find((candidate) => candidate.id === mention.agentId);
        toast.error(t('composer.mention.deliveryFailed'), {
          description: agent?.name ?? mention.agentId,
          duration: 8000,
        });
        console.error('Failed to deliver a mention:', mention.error);
      }
    } catch (error) {
      if (selectedConversationStore.get()?.id !== target.id) return;
      if (isGroupSession) setGroupDeliveryUnavailable(true);
      toast.error(t('statusbar.state.unavailable'));
      console.error('[TwoLineComposer] Failed to send conversation message:', error);
    }
  };

  const isComposingRef = useRef(false);
  const lastKnownSelectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });

  const syncSelectionRef = (el: HTMLInputElement | null) => {
    if (!el) return;
    lastKnownSelectionRef.current = {
      start: el.selectionStart ?? prompt.length,
      end: el.selectionEnd ?? prompt.length,
    };
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
    const sel = inputRef.current
      ? {
          start: inputRef.current.selectionStart ?? prompt.length,
          end: inputRef.current.selectionEnd ?? prompt.length,
        }
      : lastKnownSelectionRef.current;
    recordUndoPoint(prompt, sel, { forceNew: true });
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = false;
    const value = e.currentTarget.value;
    const caret = e.currentTarget.selectionStart ?? value.length;
    setPrompt(value);
    setMentionQuery(findMentionQuery(value, caret));
    setMentionIndex(0);
    setActiveRefToken(parseReferenceToken(value, caret));
    lastKnownSelectionRef.current = { start: caret, end: caret };
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    const caret = e.target.selectionStart ?? value.length;

    if (!isComposingRef.current) {
      const prevSel = lastKnownSelectionRef.current;
      const hadSelection = prevSel.start !== prevSel.end;
      const isSingleCharInsert = value.length === prompt.length + 1 && !hadSelection;
      recordUndoPoint(prompt, prevSel, { forceNew: !isSingleCharInsert });
    }

    setPrompt(value);
    lastKnownSelectionRef.current = { start: caret, end: caret };

    setMentionQuery(findMentionQuery(value, caret));
    setMentionIndex(0);

    const refToken = parseReferenceToken(value, caret);
    setActiveRefToken(refToken);
  };

  const acceptMention = (candidate: MentionCandidate) => {
    if (!mentionQuery) return;

    withUndoPoint(() => {
      const before = prompt.slice(0, mentionQuery.start);
      const after = prompt.slice(mentionQuery.end);
      const insertion = `@${candidate.handle} `;
      const caret = (before + insertion).length;

      setPrompt(before + insertion + after);
      setMentionQuery(null);

      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.setSelectionRange(caret, caret);
      });
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (handleDraftKeyDown(e)) {
      return;
    }

    if (isMentionOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex((index) => (index + 1) % mentionMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex((index) => (index - 1 + mentionMatches.length) % mentionMatches.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        const candidate = mentionMatches[mentionIndex];
        if (!candidate) return;
        e.preventDefault();
        acceptMention(candidate);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionQuery(null);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    if (e.key === '/' && prompt === '' && !isGroupSession) {
      setIsCommandMenuOpen(true);
    }
  };

  const appendFilesToDraft = (
    files: ReadonlyArray<{ readonly name: string; readonly path?: string }>,
  ) => {
    const names = files.map((file) => file.name).join(', ');
    const nextAttachments: ComposerDraftAttachment[] = files.map((file, index) => ({
      id: `file-${Date.now()}-${index}-${file.name}`,
      name: file.name,
      kind: 'file',
      path: file.path,
    }));
    withUndoPoint(() => {
      setAttachments((prev) => [...prev, ...nextAttachments]);
      setPrompt((prev) => `${prev.trim()} @${names} `.trimStart());
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    appendFilesToDraft(Array.from(files));
    e.target.value = '';
  };

  composerFileAttachmentHandlerRef.current = (files) => {
    if (files.length === 0) return false;
    appendFilesToDraft(files);
    return true;
  };

  const activeSessionId = activeSession?.id;
  useEffect(() => registerComposerFileAttachmentConsumer({
    sessionId: activeSessionId,
    attach: (files) => composerFileAttachmentHandlerRef.current(files),
  }), [activeSessionId]);

  const handleRemoveAttachment = (attachmentId: string) => {
    const removed = attachments.find((item) => item.id === attachmentId);
    withUndoPoint(() => {
      setAttachments((prev) => prev.filter((item) => item.id !== attachmentId));
    });
    if (removed?.kind === 'element' && pickedElementStore.get()?.selector === removed.selector) {
      lastAppliedPickedRef.current = null;
      attachPickedElement(null);
    }
  };

  const withUndoPointRef = useRef(withUndoPoint);
  withUndoPointRef.current = withUndoPoint;

  useEffect(() => {
    if (skipPickedAttachmentEffectRef.current) {
      skipPickedAttachmentEffectRef.current = false;
      return;
    }
    if (!pickedElement) {
      lastAppliedPickedRef.current = null;
      return;
    }
    if (lastAppliedPickedRef.current === pickedElement) return;
    lastAppliedPickedRef.current = pickedElement;
    const elId = `el-${pickedElement.selector}`;
    withUndoPointRef.current(() => {
      setAttachments((prev) => {
        if (prev.some((item) => item.id === elId)) return prev;
        return [
          ...prev,
          {
            id: elId,
            name: pickedElement.selector,
            kind: 'element',
            selector: pickedElement.selector,
            text: pickedElement.text,
            elementId: pickedElement.id,
            tag: pickedElement.tag,
            summary: pickedElement.summary,
          },
        ];
      });
    });
  }, [pickedElement, setAttachments]);

  const handleExportSession = () => {
    const session = getActiveSession();
    if (!session) return;
    const exportData = {
      app: 'Zavorth Desktop',
      version: systemInfoStore.get()?.appVersion ?? 'unknown',
      exportedAt: new Date().toISOString(),
      session,
    };
    const jsonStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportData, null, 2));
    const anchor = document.createElement('a');
    anchor.setAttribute('href', jsonStr);
    anchor.setAttribute('download', `zavorth-session-${session.id}.json`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleSelectCommand = (cmd: string) => {
    setIsCommandMenuOpen(false);

    if (cmd === 'file') {
      fileInputRef.current?.click();
    } else if (cmd === '/permission') {
      setIsPermissionOpen(true);
    } else if (cmd === '/model') {
      setIsModelOpen(true);
    } else if (cmd === '/export') {
      handleExportSession();
    } else if (cmd === '/preview-select') {
      onTriggerPick?.();
    } else if (cmd === '/connectors') {
      setIsConnectorsOpen(true);
    } else if (cmd.startsWith('/')) {
      withUndoPoint(() => {
        setPrompt(`${cmd} `);
      });
    }
  };

  useKeybinding({
    'composer.focus': () => {
      inputRef.current?.focus();
    },
    'composer.modelPicker': () => {
      if (isGroupSession) return;
      closeAllPopovers();
      setIsModelOpen((prev) => !prev);
    },
  });

  const contextWindow = useStore(contextWindowStore);
  const contextUsedPercent = contextWindow.breakdown?.percentUsed ?? null;
  const statusStackGroups = useStore(statusStackGroupsStore);
  const compactionNotice = useStore(compactionNoticeStore);
  const checkpoints = useStore(checkpointsStore);
  const canUndoTurn = useStore(canUndoTurnStore);

  const [activeRefToken, setActiveRefToken] = useState<ParsedReferenceToken | null>(null);
  const [refCandidates, setRefCandidates] = useState<readonly ReferenceCandidate[]>([]);
  const [refNotFound, setRefNotFound] = useState(false);

  const refResolverPort = useMemo<ReferenceResolverPort>(() => {
    const workspacePath = activeWorkspace?.path;
    const flattenFiles = (nodes: readonly FileTreeNode[], acc: ReferenceCandidate[] = []): ReferenceCandidate[] => {
      for (const n of nodes) {
        if (!n.isDirectory) {
          acc.push({
            kind: 'file',
            id: n.relativePath,
            label: n.name,
            insertText: `@${n.relativePath} `,
            detail: n.relativePath,
          });
        } else if (n.children) {
          flattenFiles(n.children, acc);
        }
      }
      return acc;
    };

    return {
      async searchFiles(q: string) {
        if (!workspacePath) return [];
        try {
          const nodes = await desktopBridge.sendIpc<readonly FileTreeNode[]>(IPC_CHANNELS.WORKSPACE_READ_TREE, {
            workspacePath,
            maxDepth: 2,
          });
          const all = Array.isArray(nodes) ? flattenFiles(nodes) : [];
          return all.filter((item) => item.label.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
        } catch {
          return [];
        }
      },
      async searchPaths(q: string) {
        if (!workspacePath) return [];
        try {
          const nodes = await desktopBridge.sendIpc<readonly FileTreeNode[]>(IPC_CHANNELS.WORKSPACE_READ_TREE, {
            workspacePath,
            maxDepth: 2,
          });
          const dirs = Array.isArray(nodes)
            ? nodes
                .filter((n) => n.isDirectory && n.relativePath.toLowerCase().includes(q.toLowerCase()))
                .map((n): ReferenceCandidate => ({
                  kind: 'path',
                  id: n.relativePath,
                  label: n.relativePath,
                  insertText: `#${n.relativePath} `,
                }))
            : [];
          return dirs.slice(0, 8);
        } catch {
          return [];
        }
      },
      async listCommands(q: string) {
        const lower = q.toLowerCase();
        return defaultActionRegistry
          .list()
          .filter((a) => a.id.toLowerCase().includes(lower) || (a.label?.toLowerCase().includes(lower) ?? false))
          .slice(0, 8)
          .map((a): ReferenceCandidate => ({
            kind: 'command',
            id: a.id,
            label: `/${a.id}`,
            insertText: `/${a.id} `,
            detail: a.label,
          }));
      },
      async searchUrls(q: string) {
        try {
          const servers = await desktopBridge.sendIpc<readonly DevServerCandidate[]>(IPC_CHANNELS.DEVSERVER_LIST);
          const lower = q.toLowerCase();
          return (Array.isArray(servers) ? servers : [])
            .filter((s) => s.url.toLowerCase().includes(lower))
            .map((s): ReferenceCandidate => ({
              kind: 'url',
              id: s.url,
              label: s.url,
              insertText: `${s.url} `,
            }));
        } catch {
          return [];
        }
      },
    };
  }, [activeWorkspace?.path]);

  useEffect(() => {
    if (!activeRefToken) {
      setRefCandidates([]);
      setRefNotFound(false);
      return;
    }
    let cancelled = false;
    void resolveReferences(refResolverPort, activeRefToken.trigger, activeRefToken.query).then((res) => {
      if (cancelled) return;
      setRefCandidates(res.items);
      setRefNotFound(res.notFound);
    });
    return () => {
      cancelled = true;
    };
  }, [activeRefToken, refResolverPort]);

  const applyReferenceCandidate = (candidate: ReferenceCandidate) => {
    if (!activeRefToken) return;
    withUndoPoint(() => {
      const before = prompt.slice(0, activeRefToken.startIndex);
      const after = prompt.slice(activeRefToken.endIndex);
      setPrompt(before + candidate.insertText + after);
      setActiveRefToken(null);
    });
  };

  const turnCount = isGroupSession
    ? Math.ceil(groupMessages.length / 2)
    : activeSession
      ? Math.ceil(activeSession.messages.length / 2)
      : 0;
  const isBotSession = activeSession?.workspaceId === 'bots';
  const composerPlaceholder = isBotSession
    ? `Mensagem para ${activeSession.workspaceName || 'Agente'}...`
    : t('composer.placeholder');

  return (
    <div
      data-testid="composer-root"
      data-streaming={activeStreaming ? 'true' : 'false'}
      className="relative px-6 pb-4 pt-1 shrink-0 bg-zv-canvas select-none"
    >
      {/* Hidden File Picker Input */}
      {!isGroupSession && (
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          multiple
          className="hidden"
        />
      )}

      <div className="max-w-[700px] mx-auto flex flex-col gap-2 relative">
        {isGroupSession && groupDeliveryUnavailable && (
          <div
            className="text-[11.5px] text-zv-warning px-1"
            data-testid="group-composer-unavailable"
          >
            {t('statusbar.state.unavailable')}
          </div>
        )}
        {/* Status Stack (§7.1), Compaction Notice & Checkpoints */}
        <StatusStack groups={statusStackGroups} onDismissItem={dismissStatusStackItem} />
        <ContextCompactionNotice state={compactionNotice} />
        {checkpoints.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {checkpoints.slice(-2).map((cp) => (
              <CheckpointBadge key={cp.id} checkpoint={cp} />
            ))}
          </div>
        )}
        {canUndoTurn && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="composer-undo-turn"
              onClick={() => {
                const restored = undoLastTurn();
                if (restored) {
                  setPrompt(restored.prompt);
                }
              }}
              className="text-[11px] text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] underline"
            >
              {t('chat.undo.label')}
            </button>
          </div>
        )}

        {/* Inline Reference Autocomplete (@file, #path, /cmd, :url) */}
        {activeRefToken && (
          <div
            data-testid="composer-reference-popover"
            className="rounded-lg border border-[var(--zv-alias-border-default)] bg-[var(--zv-alias-surface-overlay)] p-1.5 shadow-[var(--zv-alias-shadow-md)] text-xs"
          >
            {refNotFound ? (
              <div data-testid="composer-reference-not-found" className="px-2 py-1 text-[var(--zv-alias-text-muted)]">
                {t('chat.refs.notFound')}
              </div>
            ) : (
              <ul className="flex flex-col gap-0.5 max-h-36 overflow-y-auto">
                {refCandidates.map((c) => (
                  <li key={`${c.kind}-${c.id}`}>
                    <button
                      type="button"
                      onClick={() => applyReferenceCandidate(c)}
                      className="w-full text-left px-2 py-1 rounded hover:bg-[var(--zv-alias-surface-hover)] flex items-center justify-between gap-2"
                    >
                      <span className="font-mono truncate">{c.label}</span>
                      {c.detail && <span className="text-[10px] text-[var(--zv-alias-text-muted)] truncate">{c.detail}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Command Menu Popover (+ Button) */}
        {!isGroupSession && isCommandMenuOpen && (
          <div ref={commandRef}>
            <CommandMenuPopover
              onSelectCommand={handleSelectCommand}
              onClose={() => setIsCommandMenuOpen(false)}
            />
          </div>
        )}

        {/* Model & effort selector popover (grouped by provider, search, effort slider) */}
        {!isGroupSession && isModelOpen && (
          <div ref={modelRef}>
            <ModelSelectorPopover
              currentModelId={selectedModel?.id ?? ''}
              currentEffort={effort ?? ''}
              onSelectModel={(m) => {
                void updateSelectedModel(m);
              }}
              onSelectEffort={(eff) => {
                void updateEffortLevel(eff);
              }}
              onClose={() => setIsModelOpen(false)}
            />
          </div>
        )}

        {/* Permission Presets Popover */}
        {!isGroupSession && isPermissionOpen && (
          <div ref={permissionRef}>
            <PermissionPopover
              currentMode={mode ?? ''}
              onSelectMode={(m) => {
                void updatePermissionMode(m);
              }}
              onClose={() => setIsPermissionOpen(false)}
            />
          </div>
        )}

        {/* Connectors Management Popover */}
        {isConnectorsOpen && (
          <div ref={connectorsRef}>
            <ConnectorsPopover onClose={() => setIsConnectorsOpen(false)} />
          </div>
        )}

        {/* Attached Picked Element Context Pill (Discreet Dark Charcoal) */}
        {!isGroupSession && pickedElement && (
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zv-canvas border border-zv-line text-[11px] text-zv-primary w-fit shadow-zv-md transition-all animate-in fade-in duration-150">
            <IconCrosshair size={12} className="text-zv-secondary shrink-0" />
            <span className="font-mono text-zv-primary text-[11px] font-medium">{pickedElement.selector}</span>
            <span className="text-zv-muted text-[10.5px] truncate max-w-[240px]">({pickedElement.text})</span>
            <button
              type="button"
              data-testid="composer-picked-remove"
              onClick={() => handleRemoveAttachment(`el-${pickedElement.selector}`)}
              className="ml-1 p-0.5 text-zv-muted hover:text-zv-primary rounded cursor-pointer transition-colors"
              title={t('composer.removeAttachment')}
            >
              <IconX size={11} />
            </button>
          </div>
        )}

        {/* Docked workspace tab emerging from composer top (Only in Workspace Sessions) */}
        {!isBotSession && !isGroupSession && activeWorkspace && (
          <div className="relative z-10 -mb-[1px] ml-3 self-start">
            <button
              type="button"
              onClick={() => setIsWorkspaceMenuOpen(!isWorkspaceMenuOpen)}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-t-xl bg-zv-canvas border-t border-l border-r border-zv-line text-[11.5px] text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer select-none shadow-zv-sm"
              title={t('composer.projectHint')}
            >
              <IconFolder size={15} className="text-zv-secondary shrink-0" />
              <span className="font-medium text-zv-primary">{activeWorkspace.name}</span>
              <IconChevronDown size={11} className="text-zv-muted ml-0.5" />
            </button>

            {/* Project Switcher Dropdown (Refined Charcoal Card) */}
            {isWorkspaceMenuOpen && (
              <div
                ref={workspaceMenuRef}
                className="absolute bottom-full left-0 mb-1.5 w-[260px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1.5 z-50 flex flex-col gap-0.5 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="px-2.5 py-1 text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
                  {t('composer.activeProject')}</div>
                {projects.map((p) => {
                  const isActive = p.id === activeWorkspace.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        void updateActiveWorkspace(p);
                        setIsWorkspaceMenuOpen(false);
                      }}
                      className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-zv-raised text-zv-primary font-medium'
                          : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <IconFolder size={16} className={isActive ? 'text-zv-primary' : 'text-zv-muted'} />
                        <div className="flex flex-col min-w-0">
                          <span className="truncate text-[12px] leading-tight">{p.name}</span>
                          {p.path && (
                            <span className="truncate text-[10px] text-zv-disabled font-mono leading-tight pt-0.5">
                              {p.path}
                            </span>
                          )}
                        </div>
                      </div>
                      {isActive && <IconCheck size={13} className="text-zv-primary shrink-0 ml-2" />}
                    </button>
                  );
                })}
                <div className="border-t border-zv-line my-1" />
                <button
                  type="button"
                  onClick={async () => {
                    setIsWorkspaceMenuOpen(false);
                    await promptOpenProjectFolder(t('sidebar.openProjectFolder'));
                  }}
                  className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                >
                  <IconFolderPlus size={16} className="text-zv-muted" />
                  <span className="text-[12px]">{t('composer.openAnotherFolder')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Attachments bar */}
        {!isGroupSession && attachments.length > 0 && (
          <div data-testid="composer-attachments" className="flex flex-wrap gap-1.5 pb-1.5">
            {attachments.map((att) => (
              <span
                key={att.id}
                data-testid={`composer-attachment-${att.id}`}
                title={att.path ?? att.name}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-zv-raised border border-zv-line text-zv-secondary"
              >
                <span className="truncate max-w-[160px]">{att.name}</span>
                <button
                  type="button"
                  data-testid={`composer-attachment-remove-${att.id}`}
                  onClick={() => handleRemoveAttachment(att.id)}
                  className="text-zv-muted hover:text-zv-primary cursor-pointer"
                  aria-label={att.name}
                >
                  <IconX size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Compact single-line uniform composer bar */}
        <div className="relative bg-zv-canvas border border-zv-line focus-within:border-zv-line-accent rounded-2xl px-2.5 py-1.5 shadow-zv-xl transition-all flex items-center gap-2">
          {/* Left: Plus Button */}
          <button
            type="button"
            disabled={isGroupSession}
            aria-disabled={isGroupSession}
            onClick={() => {
              const nextState = !isCommandMenuOpen;
              closeAllPopovers();
              setIsCommandMenuOpen(nextState);
            }}
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              isGroupSession
                ? 'text-zv-disabled cursor-not-allowed'
                : `cursor-pointer ${
                    isCommandMenuOpen
                      ? 'bg-zv-raised text-zv-primary'
                      : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                  }`
            }`}
            title={isGroupSession ? t('statusbar.state.unavailable') : t('composer.attachHint')}
          >
            <IconPlus size={14} />
          </button>

          {/* Center: Single-Line Uniform Input */}
          <input
            ref={inputRef}
            type="text"
            value={prompt}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onSelect={(e) => syncSelectionRef(e.currentTarget)}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
            placeholder={composerPlaceholder}
            className="flex-1 bg-transparent border-0 outline-none text-[13px] leading-normal text-zv-primary placeholder-zv-muted font-normal"
            aria-autocomplete="list"
            aria-expanded={isMentionOpen}
            data-testid="composer-input"
          />

          {/* Right: Voice Dictation + Send Button */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="w-7 h-7 rounded-full flex items-center justify-center text-zv-disabled transition-colors cursor-not-allowed"
              title={t('composer.voice')}
            >
              <IconMicrophone size={14} />
            </button>

            {activeStreaming ? (
              isGroupSession ? (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="w-7 h-7 rounded-full bg-zv-raised text-zv-disabled flex items-center justify-center cursor-not-allowed"
                  title={t('statusbar.state.unavailable')}
                >
                  <IconArrowUp size={14} className="stroke-[2.5]" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSend}
                  className="w-7 h-7 rounded-full bg-zv-danger-solid text-zv-danger-contrast hover:bg-zv-danger-hover flex items-center justify-center shadow-zv-md transition-all cursor-pointer animate-pulse"
                  title={t('composer.stopStreaming')}
                >
                  <IconPlayerStop size={12} className="fill-white" />
                </button>
              )
            ) : (
              <button
                type="button"
                data-testid="composer-send"
                disabled={isGroupSession ? !prompt.trim() : !prompt.trim() && !pickedElement}
                onClick={handleSend}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                  (isGroupSession ? prompt.trim() : prompt.trim() || pickedElement)
                    ? 'bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover shadow-zv-md cursor-pointer'
                    : 'bg-zv-raised text-zv-disabled cursor-not-allowed'
                }`}
                title={t('composer.sendMessage')}
              >
                <IconArrowUp size={14} className="stroke-[2.5]" />
              </button>
            )}
          </div>

          {/* Mention autocomplete */}
          {isMentionOpen && (
            <MentionPopover
              candidates={mentionMatches}
              activeIndex={mentionIndex}
              onSelect={acceptMention}
              onHover={setMentionIndex}
            />
          )}
        </div>

        {/* Clean Sub-bar Below Composer (Directly on Background, No Clunky Card Border) */}
        {!isGroupSession && (
        <div
          data-testid="composer-session-controls"
          className="flex items-center justify-between text-[11px] text-zv-muted select-none px-1"
        >
          {/* Left: Execution Permission Mode */}
          <button
            type="button"
            onClick={() => {
              const nextState = !isPermissionOpen;
              closeAllPopovers();
              setIsPermissionOpen(nextState);
            }}
            className="flex items-center gap-1 text-[11.5px] font-medium text-zv-muted hover:text-zv-primary px-1 py-0.5 rounded transition-colors cursor-pointer"
            title={t('composer.permissionHint')}
          >
            <span>{mode ?? t('common.unknown')}</span>
            <IconChevronDown size={10} className="text-zv-disabled" />
          </button>

          {/* Right: Unified Model + Effort Button, Context Ring, and Turn Info */}
          <div className="flex items-center gap-3 font-mono text-[11px]">
            {activeStreaming && (
              <span
                data-testid="composer-streaming-badge"
                className="inline-flex items-center gap-1 text-[var(--zv-alias-accent-solid)] text-[10.5px]"
              >
                <GlyphSpinner label="Streaming" />
                <span>streaming</span>
              </span>
            )}
            {/* Subtle Turn Counter */}
            <span className="text-zv-muted text-[10.5px]">{turnCount} turns</span>

            {/* Model Selector Button */}
            <button
              type="button"
              onClick={() => {
                const nextState = !isModelOpen;
                closeAllPopovers();
                setIsModelOpen(nextState);
              }}
              className="flex items-center gap-1.5 text-[11px] font-sans font-medium text-zv-secondary hover:text-zv-primary px-1 py-0.5 rounded transition-colors cursor-pointer"
              title={t('composer.modelHint')}
            >
              <span>{selectedModel?.name ?? t('common.unknown')}</span>
              <IconChevronDown size={10} className="text-zv-disabled" />
            </button>

            {/* Dedicated Cognitive Effort Button with EffortPanel */}
            <div className="relative" ref={effortPanelRef}>
              <button
                type="button"
                onClick={() => {
                  const nextState = !isEffortPanelOpen;
                  closeAllPopovers();
                  setIsEffortPanelOpen(nextState);
                }}
                className={`flex items-center gap-1 font-mono text-[10.5px] px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                  isEffortPanelOpen
                    ? 'bg-zv-overlay text-zv-violet'
                    : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                }`}
                title={t('effort.selector.hint')}
              >
                <span>{effort ?? t('common.unknown')}</span>
                <IconChevronDown size={9} className="text-zv-muted" />
              </button>

              {isEffortPanelOpen && effort !== null && (
                <div className="absolute bottom-full right-0 mb-2 w-[340px] z-50 animate-in fade-in zoom-in-95 duration-100">
                  <EffortPanel
                    currentLevel={normalizeEffortAlias(effort)}
                    onSelectLevel={(lvl) => {
                      updateEffortLevel(lvl);
                      setIsEffortPanelOpen(false);
                    }}
                    onClose={() => setIsEffortPanelOpen(false)}
                  />
                </div>
              )}
            </div>

            {/* Radial Context Token Gauge with Percent */}
            <div
              className="flex items-center gap-1 text-zv-muted text-[10.5px]"
              title={t('context.window')}
            >
              <span
                className="size-3 rounded-full shrink-0"
                role="img"
                aria-label={
                  contextUsedPercent === null
                    ? t('context.unavailable')
                    : t('context.usageAria', { pct: String(contextUsedPercent) })
                }
                style={{
                  background: `conic-gradient(var(--zv-alias-text-secondary) ${(contextUsedPercent ?? 0) * 3.6}deg, var(--zv-alias-border-default) 0)`,
                  WebkitMaskImage: 'radial-gradient(circle, transparent 0 55%, #000 57%)',
                  maskImage: 'radial-gradient(circle, transparent 0 55%, #000 57%)',
                }}
              />
              <span>{contextUsedPercent === null ? '—' : `${contextUsedPercent}%`}</span>
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
