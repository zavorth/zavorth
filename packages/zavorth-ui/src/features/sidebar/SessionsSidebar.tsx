import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  IconSearch,
  IconPin,
  IconPinFilled,
  IconTrash,
  IconEdit,
  IconChevronDown,
  IconChevronRight,
  IconCheck,
  IconX,
  IconFolder,
  IconFolderPlus,
  IconDotsVertical,
  IconPlus,
  IconFilter,
  IconLayoutColumns,
} from '@tabler/icons-react';
import { useTranslator, type MessageKey } from '../../i18n';
import {
  type SessionSummary,
  type ProjectSummary,
  type SidebarGroupingMode,
  type SidebarSortOrder,
  type DateGroupKey,
  type SessionTriageFilter,
  type TriagePillItem,
  DATE_GROUP_LABELS,
  groupSessionsByDate,
} from './types';

export interface SessionsSidebarProps {
  readonly sessions: readonly SessionSummary[];
  readonly activeSessionId?: string | undefined;
  readonly onSelectSession: (id: string, isSplit?: boolean) => void;
  readonly onTogglePin: (id: string) => void;
  readonly onRenameSession?: ((id: string, newTitle: string) => void) | undefined;
  readonly onDeleteSession?: ((id: string) => void) | undefined;
  readonly onNewSession?: (() => void) | undefined;
  readonly initialGroupingMode?: SidebarGroupingMode | undefined;
  readonly initialSortOrder?: SidebarSortOrder | undefined;
  readonly referenceNowMs?: number | undefined;
  // Triage filter pills
  readonly triagePills?: readonly TriagePillItem[] | undefined;
  readonly activeTriageFilter?: SessionTriageFilter | undefined;
  readonly onSelectTriageFilter?: ((filter: SessionTriageFilter) => void) | undefined;
  // Project Workspaces Integration
  readonly projects?: readonly ProjectSummary[] | undefined;
  readonly activeProjectId?: string | undefined;
  readonly onSelectProject?: ((id: string) => void) | undefined;
  readonly onOpenFolderDialog?: (() => void) | undefined;
  readonly onNewSessionInProject?: ((projectId: string) => void) | undefined;
  readonly onOpenProjectContextMenu?: ((projectId: string, e: React.MouseEvent) => void) | undefined;
  readonly isSearchOpen?: boolean | undefined;
  readonly onToggleSearch?: (() => void) | undefined;
}

export const SessionsSidebar: React.FC<SessionsSidebarProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onTogglePin,
  onRenameSession,
  onDeleteSession,
  onNewSession,
  initialGroupingMode = 'project',
  initialSortOrder = 'updated',
  referenceNowMs,
  triagePills,
  activeTriageFilter = 'all',
  onSelectTriageFilter,
  projects,
  activeProjectId,
  onSelectProject,
  onOpenFolderDialog,
  onNewSessionInProject,
  onOpenProjectContextMenu,
  isSearchOpen,
  onToggleSearch,
}) => {
  const t = useTranslator();
  const [searchQuery, setSearchQuery] = useState('');
  const [groupingMode, setGroupingMode] = useState<SidebarGroupingMode>(initialGroupingMode);
  const [sortOrder, setSortOrder] = useState<SidebarSortOrder>(initialSortOrder);
  const [isPinnedOpen, setIsPinnedOpen] = useState(true);
  const [isProjectsSectionOpen, setIsProjectsSectionOpen] = useState(true);
  const [isDirectSectionOpen, setIsDirectSectionOpen] = useState(true);

  const [openDateGroups, setOpenDateGroups] = useState<Record<DateGroupKey, boolean>>({
    today: true,
    yesterday: true,
    past7days: true,
    past30days: true,
    older: false,
  });

  const [openWorkspaces, setOpenWorkspaces] = useState<Record<string, boolean>>({
    'dev-workspace': true,
    quantbrasil: true,
    'app-mobile': true,
  });

  const toggleWorkspace = (id: string) => {
    setOpenWorkspaces((prev) => ({
      ...prev,
      [id]: prev[id] === undefined ? false : !prev[id],
    }));
  };

  // Inline rename state
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [isTriageMenuOpen, setIsTriageMenuOpen] = useState(false);
  const triageMenuRef = useRef<HTMLDivElement | null>(null);

  // Two-step delete confirmation state (auto-resets after 3s)
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isTriageMenuOpen) return;
    const handleOutside = (event: MouseEvent): void => {
      if (triageMenuRef.current && !triageMenuRef.current.contains(event.target as Node)) {
        setIsTriageMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setIsTriageMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isTriageMenuOpen]);

  useEffect(() => {
    if (!confirmingDeleteId) return;
    const timerId = window.setTimeout(() => {
      setConfirmingDeleteId(null);
    }, 3000);
    return () => {
      window.clearTimeout(timerId);
    };
  }, [confirmingDeleteId]);

  const triageFilterLabel = t('display.triageFilter');
  const clearTriageFilterLabel = t('display.clearTriageFilter');

  const activeTriagePillLabel = useMemo(() => {
    if (activeTriageFilter === 'all') return null;
    const matched = triagePills?.find((pill) => pill.id === activeTriageFilter);
    if (matched) return matched.label;
    if (activeTriageFilter === 'needs-attention') return t('sidebar.triage.needsAttention');
    if (activeTriageFilter === 'working') return t('sidebar.triage.working');
    if (activeTriageFilter === 'unread') return t('sidebar.triage.unread');
    return null;
  }, [activeTriageFilter, t, triagePills]);

  const handleStartRename = (e: React.MouseEvent, session: SessionSummary) => {
    e.stopPropagation();
    setConfirmingDeleteId(null);
    setRenamingSessionId(session.id);
    setRenameValue(session.title);
  };

  const handleConfirmRename = (e: React.MouseEvent | React.FormEvent, id: string) => {
    e.stopPropagation();
    e.preventDefault();
    if (renameValue.trim() && onRenameSession) {
      onRenameSession(id, renameValue.trim());
    }
    setRenamingSessionId(null);
  };

  const handleCancelRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRenamingSessionId(null);
  };

  // Filter and sort sessions
  const filteredAndSortedSessions = useMemo(() => {
    let list = sessions.filter((s) => !s.isArchived);

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          (s.projectName && s.projectName.toLowerCase().includes(q)) ||
          (s.modelId && s.modelId.toLowerCase().includes(q))
      );
    }

    return [...list].sort((a, b) => {
      switch (sortOrder) {
        case 'created':
          return b.createdAt - a.createdAt;
        case 'tokens':
          return (b.totalTokens ?? 0) - (a.totalTokens ?? 0);
        case 'cost':
          return (b.costCents ?? 0) - (a.costCents ?? 0);
        case 'updated':
        default:
          return (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt);
      }
    });
  }, [sessions, searchQuery, sortOrder]);

  const pinnedSessions = useMemo(
    () => filteredAndSortedSessions.filter((s) => s.isPinned),
    [filteredAndSortedSessions]
  );

  const unpinnedSessions = useMemo(
    () => filteredAndSortedSessions.filter((s) => !s.isPinned),
    [filteredAndSortedSessions]
  );

  const dateGroups = useMemo(
    () => groupSessionsByDate(unpinnedSessions, referenceNowMs),
    [unpinnedSessions, referenceNowMs]
  );

  // Group unpinned sessions by workspace / project
  const projectGroups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; items: SessionSummary[] }>();

    // Seed known projects so they appear in order
    if (projects && projects.length > 0) {
      for (const p of projects) {
        map.set(p.id, { id: p.id, name: p.name, items: [] });
      }
    }

    const noProject: SessionSummary[] = [];

    for (const session of unpinnedSessions) {
      if (session.projectId) {
        const existing = map.get(session.projectId);
        if (existing) {
          existing.items.push(session);
        } else {
          map.set(session.projectId, {
            id: session.projectId,
            name: session.projectName ?? 'Project',
            items: [session],
          });
        }
      } else {
        noProject.push(session);
      }
    }

    return {
      grouped: Array.from(map.entries()).map(([id, data]) => ({
        id,
        name: data.name,
        items: data.items,
      })),
      direct: noProject,
    };
  }, [unpinnedSessions, projects]);

  const renderStatusDot = (indicator?: 'blue' | 'amber' | 'green' | 'none') => {
    if (!indicator || indicator === 'none') return null;
    const colors = {
      blue: 'bg-zv-accent-solid',
      amber: 'bg-zv-warning-solid',
      green: 'bg-zv-success-solid',
    };
    return <span className={`w-1.5 h-1.5 rounded-full ${colors[indicator]} shrink-0`} />;
  };

  const rawConfirmDeleteLabel = t('sidebar.confirmDelete' as MessageKey);
  const confirmDeleteLabel =
    rawConfirmDeleteLabel === 'sidebar.confirmDelete' ? 'Confirm' : rawConfirmDeleteLabel;

  const renderSessionItem = (session: SessionSummary) => {
    const isActive = session.id === activeSessionId;
    const isRenaming = renamingSessionId === session.id;
    const isConfirmingDelete = confirmingDeleteId === session.id;

    if (isRenaming) {
      return (
        <form
          key={session.id}
          onSubmit={(e) => handleConfirmRename(e, session.id)}
          className="h-7 px-2 flex items-center gap-1 bg-zv-raised border border-zv-line-violet rounded-md"
        >
          <input
            type="text"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            className="flex-1 bg-transparent text-[12px] text-zv-primary outline-none"
            autoFocus
          />
          <button
            type="button"
            onClick={(e) => handleConfirmRename(e, session.id)}
            className="p-0.5 text-zv-success hover:bg-zv-hover rounded"
            title={t('action.save')}
          >
            <IconCheck size={12} />
          </button>
          <button
            type="button"
            onClick={handleCancelRename}
            className="p-0.5 text-zv-muted hover:text-zv-primary rounded"
            title={t('action.cancel')}
          >
            <IconX size={12} />
          </button>
        </form>
      );
    }

    return (
      <div
        key={session.id}
        onClick={(e) => onSelectSession(session.id, e.altKey)}
        className={`h-7 px-2 rounded-md flex items-center justify-between text-[12.5px] cursor-pointer group transition-colors ${
          isActive
            ? 'bg-zv-overlay text-zv-primary font-medium'
            : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
        }`}
        data-testid={`session-item-${session.id}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1 mr-1">
          {renderStatusDot(session.statusIndicator)}
          <span className="truncate">{session.title}</span>
        </div>

        {/* Hover / Status / Delete Confirmation actions */}
        <div className="flex items-center gap-1 shrink-0">
          {isConfirmingDelete && onDeleteSession ? (
            <div
              className="flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-zv-raised border border-zv-line-danger/40 shrink-0"
              onClick={(e) => e.stopPropagation()}
              data-testid={`session-delete-confirm-pill-${session.id}`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmingDeleteId(null);
                  onDeleteSession(session.id);
                }}
                className="px-1.5 py-0.5 rounded-full text-[10.5px] font-medium bg-zv-danger-solid text-zv-danger-contrast hover:bg-zv-danger-hover transition-colors cursor-pointer"
                title={confirmDeleteLabel}
                aria-label={confirmDeleteLabel}
                data-testid={`session-delete-confirm-${session.id}`}
              >
                {confirmDeleteLabel}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmingDeleteId(null);
                }}
                className="px-1.5 py-0.5 rounded-full text-[10.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                title={t('action.cancel')}
                aria-label={t('action.cancel')}
                data-testid={`session-delete-cancel-${session.id}`}
              >
                {t('action.cancel')}
              </button>
            </div>
          ) : (
            <>
              {session.totalTokens !== undefined && session.totalTokens > 0 && (
                <span className="text-[10px] font-mono text-zv-disabled group-hover:hidden">
                  {(session.totalTokens / 1000).toFixed(1)}k
                </span>
              )}

              <div className="hidden group-hover:flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectSession(session.id, true);
                  }}
                  className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                  title={t('workspace.splitEditorHint')}
                  aria-label={t('workspace.splitEditorHint')}
                  data-testid={`session-split-btn-${session.id}`}
                >
                  <IconLayoutColumns size={11} />
                </button>

                {onRenameSession && (
                  <button
                    type="button"
                    onClick={(e) => handleStartRename(e, session)}
                    className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                    title={t('sidebar.renameConversation')}
                  >
                    <IconEdit size={11} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePin(session.id);
                  }}
                  className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                  title={session.isPinned ? t('sidebar.unpinConversation') : t('sidebar.pinConversation')}
                >
                  {session.isPinned ? (
                    <IconPinFilled size={11} className="text-zv-violet" />
                  ) : (
                    <IconPin size={11} />
                  )}
                </button>

                {onDeleteSession && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmingDeleteId(session.id);
                    }}
                    className="p-1 text-zv-muted hover:text-zv-danger rounded transition-colors cursor-pointer"
                    title={t('sidebar.deleteConversation')}
                    aria-label={t('sidebar.deleteConversation')}
                    data-testid={`session-delete-btn-${session.id}`}
                  >
                    <IconTrash size={11} />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full select-none" data-testid="sessions-sidebar">
      {/* Search Input Bar (Visible if toggled open, or if has query, or by default if not explicitly hidden) */}
      {(isSearchOpen ?? true) && (
        <div className="px-2 pt-1 pb-1.5 flex flex-col">
          <div className="relative flex items-center">
            <IconSearch size={13} className="absolute left-2.5 text-zv-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('sidebar.searchPlaceholder')}
              className="w-full h-7 pl-7 pr-6 rounded-md bg-zv-raised border border-zv-line text-[12px] text-zv-primary placeholder:text-zv-disabled focus:border-zv-line-violet outline-none transition-colors"
              data-testid="sessions-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1.5 p-0.5 text-zv-muted hover:text-zv-primary cursor-pointer"
                title={t('action.clearSearch')}
              >
                <IconX size={12} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Triage Filter Chip (shown ONLY when filtered away from 'all') */}
      {activeTriageFilter !== 'all' && activeTriagePillLabel && (
        <div className="px-2 pb-1.5 flex items-center" data-testid="sidebar-active-triage-chip">
          <div className="inline-flex items-center gap-1.5 h-5 pl-2 pr-1 rounded-full bg-zv-raised border border-zv-line text-[11px] text-zv-secondary">
            <span className="truncate">
              {triageFilterLabel}: <span className="text-zv-primary font-medium">{activeTriagePillLabel}</span>
            </span>
            {onSelectTriageFilter && (
              <button
                type="button"
                onClick={() => onSelectTriageFilter('all')}
                className="p-0.5 rounded-full text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                aria-label={clearTriageFilterLabel}
                title={clearTriageFilterLabel}
                data-testid="sidebar-active-triage-clear"
              >
                <IconX size={10} />
              </button>
            )}
          </div>
        </div>
      )}


      {/* Sessions Hierarchy Tree */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-3 scrollbar-none">
        {/* ===================================================================== */}
        {/* SECTION 1: PINNED CONVERSATIONS                                       */}
        {/* ===================================================================== */}
        {pinnedSessions.length > 0 && (
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => setIsPinnedOpen(!isPinnedOpen)}
              className="flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold text-zv-muted hover:text-zv-primary transition-colors tracking-wide cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <span>{t('sidebar.pinned')}</span>
                <span className="text-[10px] font-mono text-zv-disabled">
                  ({pinnedSessions.length})
                </span>
              </div>
              {isPinnedOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
            </button>

            {isPinnedOpen && (
              <div className="flex flex-col gap-0.5">
                {pinnedSessions.map((session) => {
                  const isActive = session.id === activeSessionId;
                  return (
                    <div
                      key={session.id}
                      onClick={(e) => onSelectSession(session.id, e.altKey)}
                      className={`h-7 px-2 rounded-md flex items-center justify-between text-[12.5px] cursor-pointer group transition-colors ${
                        isActive
                          ? 'bg-zv-overlay text-zv-primary font-medium'
                          : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="text-zv-muted text-[11px] font-mono shrink-0">#</span>
                        <span className="truncate">{session.title}</span>
                      </div>

                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectSession(session.id, true);
                          }}
                          className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                          title={t('workspace.splitEditorHint')}
                          aria-label={t('workspace.splitEditorHint')}
                          data-testid={`pinned-session-split-btn-${session.id}`}
                        >
                          <IconLayoutColumns size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePin(session.id);
                          }}
                          className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                          title={t('sidebar.unpinConversation')}
                        >
                          <IconPinFilled size={11} className="text-zv-violet" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* SECTION 2: WORKSPACES / PROJECTS TREE (Default Mode)                  */}
        {/* ===================================================================== */}
        {groupingMode === 'project' && (
          <div className="flex flex-col gap-1">
            {/* Header: PROJECTS */}
            <div className="flex items-center justify-between px-1.5 py-1">
              <button
                type="button"
                onClick={() => setIsProjectsSectionOpen(!isProjectsSectionOpen)}
                className="flex items-center gap-1 text-[11px] font-semibold text-zv-muted hover:text-zv-primary transition-colors tracking-wide cursor-pointer"
              >
                <span>{t('sidebar.tabs.projects')}</span>
                {isProjectsSectionOpen ? (
                  <IconChevronDown size={11} />
                ) : (
                  <IconChevronRight size={11} />
                )}
              </button>

              <div className="flex items-center gap-0.5 relative" ref={triageMenuRef}>
                {triagePills && triagePills.length > 0 && onSelectTriageFilter && (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsTriageMenuOpen((prev) => !prev)}
                      className={`p-1 rounded transition-colors cursor-pointer ${
                        activeTriageFilter !== 'all' || isTriageMenuOpen
                          ? 'text-zv-primary bg-zv-hover'
                          : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                      }`}
                      title={triageFilterLabel}
                      aria-label={triageFilterLabel}
                      aria-expanded={isTriageMenuOpen}
                      data-testid="sidebar-triage-filter-button"
                    >
                      <IconFilter size={12} />
                    </button>

                    {isTriageMenuOpen && (
                      <div
                        role="group"
                        aria-label={triageFilterLabel}
                        data-testid="sidebar-triage-menu"
                        className="absolute right-0 top-full mt-1 w-44 rounded-lg bg-zv-canvas border border-zv-line shadow-zv-xl p-1 z-40 flex flex-col gap-0.5"
                      >
                        {triagePills.map((pill) => {
                          const isSelected = activeTriageFilter === pill.id;
                          return (
                            <button
                              key={pill.id}
                              type="button"
                              onClick={() => {
                                onSelectTriageFilter(pill.id);
                                setIsTriageMenuOpen(false);
                              }}
                              aria-pressed={isSelected}
                              data-testid={pill.testId ?? `triage-option-${pill.id}`}
                              className={`h-6 px-2 rounded-md text-[11.5px] flex items-center justify-between transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-zv-overlay text-zv-primary font-medium'
                                  : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                              }`}
                            >
                              <span className="truncate">{pill.label}</span>
                              <span className="text-[10px] font-mono text-zv-muted">
                                {pill.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {onOpenFolderDialog && (
                  <button
                    type="button"
                    onClick={onOpenFolderDialog}
                    className="p-1 text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded transition-colors cursor-pointer"
                    title={t('sidebar.openProjectFolder')}
                  >
                    <IconFolderPlus size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Workspaces & Nested Chats */}
            {isProjectsSectionOpen && (
              <div className="flex flex-col gap-1.5">
                {projectGroups.grouped.map((group) => {
                  const isWsOpen = openWorkspaces[group.id] ?? true;
                  const isCurrentActive = activeProjectId === group.id;

                  return (
                    <div key={group.id} className="flex flex-col gap-0.5">
                      {/* Workspace Header Row */}
                      <div
                        onClick={() => {
                          onSelectProject?.(group.id);
                          toggleWorkspace(group.id);
                        }}
                        className={`h-7 px-1.5 rounded-md flex items-center justify-between text-left transition-colors cursor-pointer group select-none ${
                          isCurrentActive
                            ? 'text-zv-primary font-semibold'
                            : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleWorkspace(group.id);
                            }}
                            className="p-0.5 text-zv-muted hover:text-zv-primary"
                          >
                            {isWsOpen ? (
                              <IconChevronDown size={12} />
                            ) : (
                              <IconChevronRight size={12} />
                            )}
                          </button>
                          <IconFolder
                            size={13}
                            className="text-zv-muted"
                          />
                          <span className="truncate text-[12px] uppercase tracking-wide">
                            {group.name}
                          </span>
                          <span className="text-[10px] font-mono text-zv-disabled">
                            ({group.items.length})
                          </span>
                        </div>

                        {/* Hover Workspace Actions: + New Chat & ⋮ Context Menu */}
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          {onNewSessionInProject && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onNewSessionInProject(group.id);
                              }}
                              className="p-1 text-zv-muted hover:text-zv-primary hover:bg-zv-overlay rounded"
                              title={`New chat in ${group.name}`}
                            >
                              <IconPlus size={12} />
                            </button>
                          )}
                          {onOpenProjectContextMenu && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenProjectContextMenu(group.id, e);
                              }}
                              className="p-1 text-zv-muted hover:text-zv-primary hover:bg-zv-overlay rounded"
                              title={t('sidebar.workspaceOptions')}
                            >
                              <IconDotsVertical size={12} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Nested Sessions Indented Under Workspace */}
                      {isWsOpen && (
                        <div className="flex flex-col gap-0.5 ml-2.5 pl-2 border-l border-zv-line/70">
                          {group.items.length === 0 ? (
                            <div className="px-2 py-1 text-[11px] text-zv-disabled italic">
                              {t('sidebar.noConversations')}</div>
                          ) : (
                            group.items.map(renderSessionItem)
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* SECTION 3: DIRECT STANDALONE SESSIONS                                 */}
        {/* ===================================================================== */}
        {groupingMode === 'project' && projectGroups.direct.length > 0 && (
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => setIsDirectSectionOpen(!isDirectSectionOpen)}
              className="flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold text-zv-muted hover:text-zv-primary transition-colors tracking-wide cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <span>{t('sidebar.directSessions')}</span>
                <span className="text-[10px] font-mono text-zv-disabled">
                  ({projectGroups.direct.length})
                </span>
              </div>
              {isDirectSectionOpen ? (
                <IconChevronDown size={11} />
              ) : (
                <IconChevronRight size={11} />
              )}
            </button>

            {isDirectSectionOpen && (
              <div className="flex flex-col gap-0.5">
                {projectGroups.direct.map(renderSessionItem)}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* DATE GROUPED VIEW (Alternative Mode)                                  */}
        {/* ===================================================================== */}
        {groupingMode === 'date' && (
          <div className="flex flex-col gap-2">
            {(['today', 'yesterday', 'past7days', 'past30days', 'older'] as DateGroupKey[]).map(
              (groupKey) => {
                const groupItems = dateGroups[groupKey];
                if (groupItems.length === 0) return null;
                const isOpen = Boolean(searchQuery.trim()) || (openDateGroups[groupKey] ?? true);

                return (
                  <div key={groupKey} className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenDateGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }))
                      }
                      className="flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold text-zv-muted hover:text-zv-primary transition-colors tracking-wide cursor-pointer"
                    >
                      <span>{DATE_GROUP_LABELS[groupKey]}</span>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-mono text-zv-disabled">
                          ({groupItems.length})
                        </span>
                        {isOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="flex flex-col gap-0.5">
                        {groupItems.map(renderSessionItem)}
                      </div>
                    )}
                  </div>
                );
              }
            )}
          </div>
        )}

        {/* Empty Search State */}
        {filteredAndSortedSessions.length === 0 && (
          <div className="flex flex-col items-center justify-center py-10 px-4 text-center text-zv-muted">
            <span className="text-[12px]">{t('sidebar.noConversationsFound')}</span>
          </div>
        )}
      </div>
    </div>
  );
};
