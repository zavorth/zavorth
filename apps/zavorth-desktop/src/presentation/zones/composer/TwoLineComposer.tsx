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
  updateSelectedModel,
  updateEffortLevel,
  updatePermissionMode,
  updateActiveWorkspace,
  promptOpenProjectFolder,
  initRuntimeSync,
  isStreamingStore,
  dispatchPromptToAgent,
  deliverPromptToBot,
  cancelActiveStream,
  botsStore,
} from '@/core/session/SessionBus';
import {
  buildMentionCandidates,
  filterMentionCandidates,
  findMentionQuery,
  resolveMentions,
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
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { IPC_CHANNELS, type FileTreeNode, type DevServerCandidate } from '../../../../electron/bridge/IpcContracts.js';
import { CommandMenuPopover } from './CommandMenuPopover';
import { ModelSelectorPopover, AVAILABLE_MODELS, ModelOption } from './ModelSelectorPopover';
import { PermissionPopover } from './PermissionPopover';
import { ConnectorsPopover } from './ConnectorsPopover';
import { MentionPopover } from './MentionPopover';
import { calculateUsageRatio, tokenBreakdownStore } from '@/core/tokens/TokenMeter';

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
  const {
    draft: prompt,
    setDraft: setPrompt,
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
  });
  const selectedModel = useStore(selectedModelStore);
  const effort = useStore(effortLevelStore);
  const mode = useStore(permissionModeStore);
  const pickedElement = useStore(pickedElementStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const projects = useStore(projectsStore);
  const isStreaming = useStore(isStreamingStore);
  const bots = useStore(botsStore);

  // Popover toggle states
  const [isCommandMenuOpen, setIsCommandMenuOpen] = useState(false);
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [isPermissionOpen, setIsPermissionOpen] = useState(false);
  const [isConnectorsOpen, setIsConnectorsOpen] = useState(false);
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);
  const [isEffortPanelOpen, setIsEffortPanelOpen] = useState(false);

  const commandRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<HTMLDivElement>(null);
  const permissionRef = useRef<HTMLDivElement>(null);
  const connectorsRef = useRef<HTMLDivElement>(null);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const effortPanelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Mention autocomplete
  const [mentionQuery, setMentionQuery] = useState<MentionQuery | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const mentionCandidates = useMemo(() => buildMentionCandidates(bots ?? []), [bots]);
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

  const handleSend = () => {
    if (isStreaming || isRunning) {
      triggerHaptic('cancel');
      cancelActiveStream();
      onStop?.();
      return;
    }

    const trimmed = prompt.trim();
    if (!trimmed && !pickedElement) return;

    triggerHaptic('submit');
    recordTurnSnapshot({
      turnId: `turn-${Date.now()}`,
      prompt: trimmed,
      timestamp: Date.now(),
    });
    const element = pickedElement;
    resetDraft('');
    setMentionQuery(null);
    attachPickedElement(null);
    closeAllPopovers();

    void dispatchPromptToAgent(
      trimmed || 'Inspect and refactor attached element',
      element
        ? {
            selector: element.selector,
            text: element.text,
            outerHtml: element.summary,
          }
        : undefined
    );

    deliverToMentionedAgents(trimmed);
  };

  /**
   * Hands the message to every agent the text addresses.
   *
   * The agent the user is already talking to is left alone; every other
   * mentioned agent receives the message in its own session and answers
   * there, without taking the foreground away.
   */
  const deliverToMentionedAgents = (message: string) => {
    if (!message) return;

    const activeBotId = getActiveSession()?.botId;
    for (const mention of resolveMentions(message, mentionCandidates)) {
      if (mention.botId === activeBotId) continue;

      const agent = mentionCandidates.find((candidate) => candidate.id === mention.botId);
      void deliverPromptToBot(mention.botId, message).catch((error: unknown) => {
        toast.error(t('composer.mention.deliveryFailed'), {
          description: agent?.name ?? mention.handle,
          duration: 8000,
        });
        console.error('Failed to deliver a mention:', error);
      });
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    const caret = e.target.selectionStart ?? value.length;
    recordUndoPoint(value, { start: caret, end: caret });
    setPrompt(value);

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
    if (e.key === '/' && prompt === '') {
      setIsCommandMenuOpen(true);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const names = Array.from(files)
      .map((f) => f.name)
      .join(', ');
    setPrompt((prev) => `${prev.trim()} @${names} `.trimStart());
    e.target.value = '';
  };

  const handleExportSession = () => {
    const session = getActiveSession();
    if (!session) return;
    const exportData = {
      app: 'Zavorth Desktop',
      version: '2.0.0',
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
      closeAllPopovers();
      setIsModelOpen((prev) => !prev);
    },
  });

  const tokenBreakdown = useStore(tokenBreakdownStore);
  const contextUsedPercent = calculateUsageRatio(tokenBreakdown).percentUsed;
  const statusStackGroups = useStore(statusStackGroupsStore);
  const compactionNotice = useStore(compactionNoticeStore);
  const checkpoints = useStore(checkpointsStore);
  const canUndoTurn = useStore(canUndoTurnStore);

  const [activeRefToken, setActiveRefToken] = useState<ParsedReferenceToken | null>(null);
  const [refCandidates, setRefCandidates] = useState<readonly ReferenceCandidate[]>([]);
  const [refNotFound, setRefNotFound] = useState(false);

  const refResolverPort = useMemo<ReferenceResolverPort>(() => {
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
        try {
          const nodes = await desktopBridge.sendIpc<readonly FileTreeNode[]>(IPC_CHANNELS.WORKSPACE_READ_TREE, {
            workspacePath: activeWorkspace.path,
            maxDepth: 2,
          });
          const all = Array.isArray(nodes) ? flattenFiles(nodes) : [];
          return all.filter((item) => item.label.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
        } catch {
          return [];
        }
      },
      async searchPaths(q: string) {
        try {
          const nodes = await desktopBridge.sendIpc<readonly FileTreeNode[]>(IPC_CHANNELS.WORKSPACE_READ_TREE, {
            workspacePath: activeWorkspace.path,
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
  }, [activeWorkspace.path]);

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

  const turnCount = activeSession ? Math.ceil(activeSession.messages.length / 2) : 0;
  const activeStreaming = isStreaming || isRunning;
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
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        multiple
        className="hidden"
      />

      <div className="max-w-[700px] mx-auto flex flex-col gap-2 relative">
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
        {isCommandMenuOpen && (
          <div ref={commandRef}>
            <CommandMenuPopover
              onSelectCommand={handleSelectCommand}
              onClose={() => setIsCommandMenuOpen(false)}
            />
          </div>
        )}

        {/* Model & effort selector popover (grouped by provider, search, effort slider) */}
        {isModelOpen && (
          <div ref={modelRef}>
            <ModelSelectorPopover
              currentModelId={selectedModel.id}
              currentEffort={effort}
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
        {isPermissionOpen && (
          <div ref={permissionRef}>
            <PermissionPopover
              currentMode={mode}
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
        {pickedElement && (
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zv-canvas border border-zv-line text-[11px] text-zv-primary w-fit shadow-zv-md transition-all animate-in fade-in duration-150">
            <IconCrosshair size={12} className="text-zv-secondary shrink-0" />
            <span className="font-mono text-zv-primary text-[11px] font-medium">{pickedElement.selector}</span>
            <span className="text-zv-muted text-[10.5px] truncate max-w-[240px]">({pickedElement.text})</span>
            <button
              type="button"
              onClick={() => attachPickedElement(null)}
              className="ml-1 p-0.5 text-zv-muted hover:text-zv-primary rounded cursor-pointer transition-colors"
              title={t('composer.removeAttachment')}
            >
              <IconX size={11} />
            </button>
          </div>
        )}

        {/* Docked workspace tab emerging from composer top (Only in Workspace Sessions) */}
        {!isBotSession && activeWorkspace && (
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

        {/* Compact single-line uniform composer bar */}
        <div className="relative bg-zv-canvas border border-zv-line focus-within:border-zv-line-accent rounded-2xl px-2.5 py-1.5 shadow-zv-xl transition-all flex items-center gap-2">
          {/* Left: Plus Button */}
          <button
            type="button"
            onClick={() => {
              const nextState = !isCommandMenuOpen;
              closeAllPopovers();
              setIsCommandMenuOpen(nextState);
            }}
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isCommandMenuOpen
                ? 'bg-zv-raised text-zv-primary'
                : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
            }`}
            title={t('composer.attachHint')}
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
              className="w-7 h-7 rounded-full flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('composer.voice')}
            >
              <IconMicrophone size={14} />
            </button>

            {isStreaming || isRunning ? (
              <button
                type="button"
                onClick={handleSend}
                className="w-7 h-7 rounded-full bg-zv-danger-solid text-zv-danger-contrast hover:bg-zv-danger-hover flex items-center justify-center shadow-zv-md transition-all cursor-pointer animate-pulse"
                title={t('composer.stopStreaming')}
              >
                <IconPlayerStop size={12} className="fill-white" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!prompt.trim() && !pickedElement}
                onClick={handleSend}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                  prompt.trim() || pickedElement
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
        <div className="flex items-center justify-between text-[11px] text-zv-muted select-none px-1">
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
            <span>{mode}</span>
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
              <span>{selectedModel.name}</span>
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
                <span>{effort}</span>
                <IconChevronDown size={9} className="text-zv-muted" />
              </button>

              {isEffortPanelOpen && (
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
              title="Session context token consumption"
            >
              <span
                className="size-3 rounded-full shrink-0"
                role="img"
                aria-label={`Context ${contextUsedPercent}%`}
                style={{
                  background: `conic-gradient(var(--zv-alias-text-secondary) ${contextUsedPercent * 3.6}deg, var(--zv-alias-border-default) 0)`,
                  WebkitMaskImage: 'radial-gradient(circle, transparent 0 55%, #000 57%)',
                  maskImage: 'radial-gradient(circle, transparent 0 55%, #000 57%)',
                }}
              />
              <span>{contextUsedPercent}%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
