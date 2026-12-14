import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  IconSearch,
  IconPin,
  IconPinFilled,
  IconTrash,
  IconEdit,
  IconPencil,
  IconChevronDown,
  IconChevronRight,
  IconCheck,
  IconX,
  IconFolder,
  IconFolderPlus,
  IconDots,
  IconDotsVertical,
  IconPlus,
  IconFilter,
  IconLayoutColumns,
  IconArchive,
  IconArchiveOff,
  IconArrowUp,
  IconAlertCircle,
  IconArrowDown,
  IconGitBranch,
  IconLoader2,
  IconMail,
  IconMailOpened,
  IconMessageCircleQuestion,
} from '@tabler/icons-react';
import { useTranslator } from '../../i18n';
import { SidebarWorkingBallsBadge } from '../bots/ProceduralAvatar';
import {
  DISPLAY_OPTIONS_POPOVER_ID,
  type SessionSummary,
  type ProjectSummary,
  type SidebarGroupingMode,
  type SidebarSortOrder,
  type ProjectSortOrder,
  type DateGroupKey,
  type SessionTriageFilter,
  type TriagePillItem,
  type SidebarDisplayFlags,
  type SidebarActiveFilterChip,
  type SidebarTriageStatus,
  type SessionEnvironment,
  DATE_GROUP_LABELS,
  groupSessionsByDate,
} from './types';
import { sessionMatchesSearch } from './sessionSearch';

export interface SessionsSidebarProps {
  readonly sessions: readonly SessionSummary[];
  readonly activeSessionId?: string | undefined;
  readonly onSelectSession: (id: string, isSplit?: boolean) => void;
  readonly onTogglePin: (id: string) => void;
  readonly onToggleUnreadSession?: ((id: string, nextUnread: boolean) => void) | undefined;
  readonly onRenameSession?: ((id: string, newTitle: string) => void) | undefined;
  readonly onDeleteSession?: ((id: string) => void) | undefined;
  readonly onArchiveSession?: ((id: string) => void) | undefined;
  readonly onUnarchiveSession?: ((id: string) => void) | undefined;
  readonly onNewSession?: (() => void) | undefined;
  readonly groupingMode?: SidebarGroupingMode | undefined;
  readonly sortOrder?: SidebarSortOrder | undefined;
  readonly projectSortOrder?: ProjectSortOrder | undefined;
  readonly customSessionOrder?: readonly string[] | undefined;
  readonly customProjectOrder?: readonly string[] | undefined;
  readonly onMoveSession?: ((id: string, direction: 'up' | 'down', visibleIds: readonly string[]) => void) | undefined;
  readonly onMoveProject?: ((id: string, direction: 'up' | 'down', visibleIds: readonly string[]) => void) | undefined;
  readonly onReorderSession?: ((draggedId: string, targetId: string, visibleIds: readonly string[]) => void) | undefined;
  readonly onReorderProject?: ((draggedId: string, targetId: string, visibleIds: readonly string[]) => void) | undefined;
  readonly archivedOnly?: boolean | undefined;
  readonly displayFlags?: SidebarDisplayFlags | undefined;
  readonly activeFilterChips?: readonly SidebarActiveFilterChip[] | undefined;
  readonly hasActiveFilters?: boolean | undefined;
  readonly onOpenDisplayOptions?: ((trigger: HTMLButtonElement) => void) | undefined;
  readonly displayOptionsOpen?: boolean | undefined;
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

const DEFAULT_DISPLAY_FLAGS: SidebarDisplayFlags = {
  showWorktree: true,
  showDecorations: true,
};

function buildCustomIndexMap(order: readonly string[] | undefined): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  if (!order) return map;
  order.forEach((id, index) => {
    if (!map.has(id)) map.set(id, index);
  });
  return map;
}

function resolveSessionTriage(session: SessionSummary): SidebarTriageStatus {
  if (session.triageStatus) return session.triageStatus;
  if (session.statusIndicator === 'amber') return 'needs-attention';
  if (session.statusIndicator === 'blue') return 'working';
  if (session.statusIndicator === 'green') return 'unread';
  return 'ready';
}

function resolveSessionEnvironment(session: SessionSummary): SessionEnvironment {
  if (session.environment) return session.environment;
  if (session.worktreeBranch) return 'worktree';
  return 'local';
}

function formatDiffDecoration(
  additions?: number,
  deletions?: number,
  dirtyCount?: number,
): string | null {
  if (
    (additions !== undefined && additions > 0) ||
    (deletions !== undefined && deletions > 0)
  ) {
    return `+${additions ?? 0} -${deletions ?? 0}`;
  }
  if (dirtyCount !== undefined && dirtyCount > 0) {
    return `${dirtyCount}M`;
  }
  return null;
}

export const SessionsSidebar: React.FC<SessionsSidebarProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onTogglePin,
  onToggleUnreadSession,
  onRenameSession,
  onDeleteSession,
  onArchiveSession,
  onUnarchiveSession,
  groupingMode: controlledGroupingMode,
  sortOrder: controlledSortOrder,
  projectSortOrder = 'updated',
  customSessionOrder,
  customProjectOrder,
  onMoveSession,
  onMoveProject,
  onReorderSession,
  onReorderProject,
  archivedOnly = false,
  displayFlags,
  activeFilterChips,
  hasActiveFilters = false,
  onOpenDisplayOptions,
  displayOptionsOpen = false,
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
}) => {
  const t = useTranslator();
  const [searchQuery, setSearchQuery] = useState('');
  const [isPinnedOpen, setIsPinnedOpen] = useState(true);
  const [isProjectsSectionOpen, setIsProjectsSectionOpen] = useState(true);
  const [isDirectSectionOpen, setIsDirectSectionOpen] = useState(true);

  const activeGroupingMode = controlledGroupingMode ?? initialGroupingMode;
  const activeSortOrder = controlledSortOrder ?? initialSortOrder;
  const effectiveDisplayFlags = displayFlags ?? DEFAULT_DISPLAY_FLAGS;

  const [openDateGroups, setOpenDateGroups] = useState<Record<DateGroupKey, boolean>>({
    today: true,
    yesterday: true,
    past7days: true,
    past30days: true,
    older: false,
  });

  const [openWorkspaces, setOpenWorkspaces] = useState<Record<string, boolean>>({});
  const [expandedWorkspaceCaps, setExpandedWorkspaceCaps] = useState<Record<string, boolean>>({});
  const [openDynamicGroups, setOpenDynamicGroups] = useState<Record<string, boolean>>({});
  const DEFAULT_PROJECT_SESSION_CAP = 5;

  const toggleWorkspace = (id: string) => {
    setOpenWorkspaces((prev) => ({
      ...prev,
      [id]: prev[id] === undefined ? false : !prev[id],
    }));
  };

  const setAllWorkspacesExpanded = (expanded: boolean) => {
    const next: Record<string, boolean> = {};
    for (const group of projectGroups.grouped) {
      next[group.id] = expanded;
    }
    setOpenWorkspaces(next);
  };

  const toggleDynamicGroup = (key: string) => {
    setOpenDynamicGroups((prev) => ({
      ...prev,
      [key]: prev[key] === undefined ? false : !prev[key],
    }));
  };

  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [actionsMenuSessionId, setActionsMenuSessionId] = useState<string | null>(null);
  const [triageMenuOpen, setTriageMenuOpen] = useState(false);
  const triageMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!triageMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (triageMenuRef.current && !triageMenuRef.current.contains(event.target as Node)) {
        setTriageMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTriageMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [triageMenuOpen]);

  useEffect(() => {
    if (!actionsMenuSessionId) return;
    const handlePointerDown = () => {
      setActionsMenuSessionId(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActionsMenuSessionId(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [actionsMenuSessionId]);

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

  const combinedFilterChips = useMemo<readonly SidebarActiveFilterChip[]>(() => {
    const chips: SidebarActiveFilterChip[] = [];
    if (activeTriageFilter !== 'all' && activeTriagePillLabel && onSelectTriageFilter) {
      chips.push({
        id: `triage-${activeTriageFilter}`,
        label: `${triageFilterLabel}: ${activeTriagePillLabel}`,
        onClear: () => onSelectTriageFilter('all'),
      });
    }
    if (activeFilterChips && activeFilterChips.length > 0) {
      chips.push(...activeFilterChips);
    }
    return chips;
  }, [activeFilterChips, activeTriageFilter, activeTriagePillLabel, onSelectTriageFilter, triageFilterLabel]);

  const showFilterActiveDot =
    hasActiveFilters || activeTriageFilter !== 'all' || archivedOnly || combinedFilterChips.length > 0;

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

  const customSessionIndex = useMemo(
    () => buildCustomIndexMap(customSessionOrder),
    [customSessionOrder],
  );

  const customProjectIndex = useMemo(
    () => buildCustomIndexMap(customProjectOrder),
    [customProjectOrder],
  );

  const filteredAndSortedSessions = useMemo(() => {
    let list = archivedOnly
      ? sessions.filter((s) => Boolean(s.isArchived))
      : sessions.filter((s) => !s.isArchived);

    if (searchQuery.trim()) {
      list = list.filter((session) => sessionMatchesSearch(session, searchQuery));
    }

    return [...list].sort((a, b) => {
      switch (activeSortOrder) {
        case 'last-prompt':
          return (b.lastPromptAt ?? b.createdAt) - (a.lastPromptAt ?? a.createdAt);
        case 'custom': {
          const idxA = customSessionIndex.get(a.id);
          const idxB = customSessionIndex.get(b.id);
          if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
          if (idxA !== undefined) return -1;
          if (idxB !== undefined) return 1;
          return (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt);
        }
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
  }, [sessions, archivedOnly, searchQuery, activeSortOrder, customSessionIndex]);

  const pinnedSessions = useMemo(
    () => filteredAndSortedSessions.filter((s) => s.isPinned),
    [filteredAndSortedSessions],
  );

  const unpinnedSessions = useMemo(
    () => filteredAndSortedSessions.filter((s) => !s.isPinned),
    [filteredAndSortedSessions],
  );

  const dateGroups = useMemo(
    () => groupSessionsByDate(unpinnedSessions, referenceNowMs),
    [unpinnedSessions, referenceNowMs],
  );

  const projectGroups = useMemo(() => {
    interface ProjectGroupAccumulator {
      readonly id: string;
      readonly name: string;
      readonly project?: ProjectSummary | undefined;
      readonly items: SessionSummary[];
    }
    const map = new Map<string, ProjectGroupAccumulator>();

    if (projects && projects.length > 0) {
      for (const p of projects) {
        map.set(p.id, { id: p.id, name: p.name, project: p, items: [] });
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

    const grouped = Array.from(map.values()).sort((a, b) => {
      const aUpdated = Math.max(
        a.project?.lastOpenedAt ?? a.project?.createdAt ?? 0,
        ...a.items.map((item) => item.updatedAt || item.createdAt),
      );
      const bUpdated = Math.max(
        b.project?.lastOpenedAt ?? b.project?.createdAt ?? 0,
        ...b.items.map((item) => item.updatedAt || item.createdAt),
      );
      const aPrompt = Math.max(
        a.project?.createdAt ?? 0,
        ...a.items.map((item) => item.lastPromptAt ?? item.createdAt),
      );
      const bPrompt = Math.max(
        b.project?.createdAt ?? 0,
        ...b.items.map((item) => item.lastPromptAt ?? item.createdAt),
      );

      switch (projectSortOrder) {
        case 'last-prompt':
          return bPrompt - aPrompt;
        case 'custom': {
          const idxA = customProjectIndex.get(a.id);
          const idxB = customProjectIndex.get(b.id);
          if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
          if (idxA !== undefined) return -1;
          if (idxB !== undefined) return 1;
          return bUpdated - aUpdated;
        }
        case 'updated':
        default:
          return bUpdated - aUpdated;
      }
    });

    return { grouped, direct: noProject };
  }, [unpinnedSessions, projects, projectSortOrder, customProjectIndex]);

  const repoGroups = useMemo(() => {
    const map = new Map<string, { readonly id: string; readonly label: string; readonly items: SessionSummary[] }>();
    const noRepoLabel = t('sidebar.groupNoRepo');
    for (const session of unpinnedSessions) {
      const label = session.repoName || session.projectName || noRepoLabel;
      const key = `repo:${label}`;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(session);
      } else {
        map.set(key, { id: key, label, items: [session] });
      }
    }
    return Array.from(map.values());
  }, [unpinnedSessions, t]);

  const environmentGroups = useMemo(() => {
    const buckets: Record<SessionEnvironment, SessionSummary[]> = {
      local: [],
      worktree: [],
      remote: [],
    };
    for (const session of unpinnedSessions) {
      buckets[resolveSessionEnvironment(session)].push(session);
    }
    const ordered: readonly {
      readonly id: string;
      readonly label: string;
      readonly items: readonly SessionSummary[];
    }[] = [
      { id: 'env:local', label: t('display.envLocal'), items: buckets.local },
      { id: 'env:worktree', label: t('display.envWorktree'), items: buckets.worktree },
      { id: 'env:remote', label: t('display.envRemote'), items: buckets.remote },
    ];
    return ordered.filter((group) => group.items.length > 0);
  }, [unpinnedSessions, t]);

  const statusGroups = useMemo(() => {
    const buckets: Record<SidebarTriageStatus, SessionSummary[]> = {
      'needs-attention': [],
      working: [],
      unread: [],
      ready: [],
    };
    for (const session of unpinnedSessions) {
      buckets[resolveSessionTriage(session)].push(session);
    }
    const ordered: readonly {
      readonly id: string;
      readonly label: string;
      readonly items: readonly SessionSummary[];
    }[] = [
      {
        id: 'status:needs-attention',
        label: t('sidebar.triage.needsAttention'),
        items: buckets['needs-attention'],
      },
      { id: 'status:working', label: t('sidebar.triage.working'), items: buckets.working },
      { id: 'status:unread', label: t('sidebar.triage.unread'), items: buckets.unread },
      { id: 'status:ready', label: t('display.statusIdle'), items: buckets.ready },
    ];
    return ordered.filter((group) => group.items.length > 0);
  }, [unpinnedSessions, t]);

  const renderSessionStatusIndicator = (
    triage: SidebarTriageStatus,
    sessionId: string,
  ) => {
    if (triage === 'needs-attention') {
      return (
        <span
          data-testid={`session-status-attention-${sessionId}`}
          title={t('sidebar.triage.needsAttention')}
          className="inline-flex items-center justify-center text-zv-warning group-hover:hidden shrink-0"
        >
          <IconAlertCircle size={13} stroke={1.8} />
        </span>
      );
    }
    if (triage === 'working') {
      return (
        <span
          data-testid={`session-status-working-${sessionId}`}
          title={t('sidebar.triage.working')}
          className="inline-flex items-center justify-center text-zv-accent group-hover:hidden shrink-0"
          aria-label={t('sidebar.triage.working')}
        >
          <SidebarWorkingBallsBadge />
        </span>
      );
    }
    if (triage === 'unread') {
      return (
        <span
          data-testid={`session-status-unread-${sessionId}`}
          title={t('sidebar.triage.unread')}
          className="h-1.5 w-1.5 rounded-full bg-zv-accent-solid group-hover:hidden shrink-0"
          aria-label={t('sidebar.triage.unread')}
        />
      );
    }
    return null;
  };

  const confirmDeleteLabel = t('sidebar.confirmDelete');

  const isCustomSessionSort = activeSortOrder === 'custom' && Boolean(onMoveSession);
  const isCustomProjectSort =
    activeGroupingMode === 'project' && projectSortOrder === 'custom' && Boolean(onMoveProject);

  const [collapsedBranchParents, setCollapsedBranchParents] = useState<Record<string, boolean>>({});
  const [draggedSessionId, setDraggedSessionId] = useState<string | null>(null);
  const [dragOverSessionId, setDragOverSessionId] = useState<string | null>(null);
  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null);
  const [dragOverProjectId, setDragOverProjectId] = useState<string | null>(null);

  const { visibleSessionIds, childrenByParentId } = useMemo(() => {
    const idSet = new Set(filteredAndSortedSessions.map((s) => s.id));
    const childMap = new Map<string, SessionSummary[]>();
    for (const s of filteredAndSortedSessions) {
      if (s.parentSessionId && idSet.has(s.parentSessionId)) {
        const list = childMap.get(s.parentSessionId) ?? [];
        list.push(s);
        childMap.set(s.parentSessionId, list);
      }
    }
    return { visibleSessionIds: idSet, childrenByParentId: childMap };
  }, [filteredAndSortedSessions]);

  const renderSessionItem = (
    session: SessionSummary,
    index: number,
    siblingIds: readonly string[],
    depth = 0,
  ): React.ReactNode => {
    if (depth === 0 && session.parentSessionId && visibleSessionIds.has(session.parentSessionId)) {
      return null;
    }

    const childBranches = childrenByParentId.get(session.id) ?? [];
    const hasBranches = childBranches.length > 0;
    const isBranchExpanded = !collapsedBranchParents[session.id];
    const isActive = session.id === activeSessionId;
    const isRenaming = renamingSessionId === session.id;
    const isConfirmingDelete = confirmingDeleteId === session.id;
    const sessionTriage = resolveSessionTriage(session);
    const isUnread = sessionTriage === 'unread';
    const isActionsMenuOpen = actionsMenuSessionId === session.id;
    const diffBadge = effectiveDisplayFlags.showDecorations
      ? formatDiffDecoration(session.diffAdditions, session.diffDeletions, session.dirtyCount)
      : null;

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

    const isSessionDropTarget = dragOverSessionId === session.id && draggedSessionId !== null && draggedSessionId !== session.id;
    const rowNode = (
      <div
        key={session.id}
        draggable={Boolean(onReorderSession)}
        onDragStart={(e) => {
          if (!onReorderSession) return;
          setDraggedSessionId(session.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('application/x-zavorth-session-id', session.id);
        }}
        onDragOver={(e) => {
          if (!onReorderSession || !draggedSessionId || draggedSessionId === session.id) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dragOverSessionId !== session.id) setDragOverSessionId(session.id);
        }}
        onDragLeave={() => {
          if (dragOverSessionId === session.id) setDragOverSessionId(null);
        }}
        onDrop={(e) => {
          if (!onReorderSession) return;
          const dragged = draggedSessionId || e.dataTransfer.getData('application/x-zavorth-session-id');
          setDraggedSessionId(null);
          setDragOverSessionId(null);
          if (!dragged || dragged === session.id) return;
          e.preventDefault();
          e.stopPropagation();
          onReorderSession(dragged, session.id, siblingIds);
        }}
        onDragEnd={() => {
          setDraggedSessionId(null);
          setDragOverSessionId(null);
        }}
        onClick={(e) => onSelectSession(session.id, e.altKey)}
        className={`h-7 px-2 rounded-md flex items-center justify-between text-[12.5px] cursor-pointer group transition-colors ${
          isActive
            ? 'bg-zv-overlay text-zv-primary font-medium'
            : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
        } ${isSessionDropTarget ? 'ring-1 ring-zv-accent-solid/80 bg-zv-accent-soft/30' : ''} ${
          draggedSessionId === session.id ? 'opacity-50' : ''
        }`}
        data-testid={`session-item-${session.id}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1 mr-1">
          {hasBranches ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setCollapsedBranchParents((prev) => ({ ...prev, [session.id]: !prev[session.id] }));
              }}
              className="p-0.5 -ml-1 rounded text-zv-muted hover:text-zv-primary transition-colors shrink-0 cursor-pointer"
              aria-label={isBranchExpanded ? 'Collapse branches' : 'Expand branches'}
              data-testid={`session-branch-toggle-${session.id}`}
            >
              {isBranchExpanded ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
            </button>
          ) : depth > 0 ? (
            <IconGitBranch size={11} className="text-zv-muted shrink-0" />
          ) : null}
          <span className="truncate">{session.title}</span>
          {effectiveDisplayFlags.showWorktree && session.worktreeBranch && (
            <span
              className="inline-flex items-center gap-0.5 px-1 py-px rounded bg-zv-raised border border-zv-line/60 text-[9.5px] text-zv-muted shrink-0 max-w-[74px]"
              title={session.worktreeBranch}
              data-testid={`session-worktree-badge-${session.id}`}
            >
              <IconGitBranch size={9} className="shrink-0" />
              <span className="truncate">{session.worktreeBranch}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {session.todoProgress && (
            <span
              data-testid={`session-todo-progress-${session.id}`}
              className="font-mono text-[9.5px] tabular-nums text-zv-muted shrink-0"
              title={t('sidebar.todoProgress')}
            >
              {session.todoProgress}
            </span>
          )}
          {session.hasDraft && !isConfirmingDelete && (
            <span
              data-testid={`session-draft-indicator-${session.id}`}
              className="inline-flex items-center justify-center text-zv-muted/90 group-hover:text-zv-secondary transition-colors shrink-0"
              title={t('sidebar.unsentDraft')}
              aria-label={t('sidebar.unsentDraft')}
            >
              <IconPencil size={12.5} stroke={1.65} />
            </span>
          )}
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
              {renderSessionStatusIndicator(sessionTriage, session.id)}
              {diffBadge && (
                <span
                  className="text-[10px] font-mono text-zv-muted group-hover:hidden"
                  data-testid={`session-decoration-badge-${session.id}`}
                >
                  {diffBadge}
                </span>
              )}
              {!diffBadge && session.totalTokens !== undefined && session.totalTokens > 0 && (
                <span className="text-[10px] font-mono text-zv-disabled group-hover:hidden">
                  {(session.totalTokens / 1000).toFixed(1)}k
                </span>
              )}

              <div
                className={`relative items-center gap-0.5 ${
                  isActionsMenuOpen ? 'flex' : 'hidden group-hover:flex'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActionsMenuSessionId((prev) => (prev === session.id ? null : session.id));
                  }}
                  className={`p-1 rounded-md transition-colors cursor-pointer ${
                    isActionsMenuOpen
                      ? 'bg-zv-hover text-zv-primary'
                      : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover/80'
                  }`}
                  title={t('sidebar.moreActions')}
                  aria-label={t('sidebar.moreActions')}
                  aria-expanded={isActionsMenuOpen}
                  data-testid={`session-actions-menu-trigger-${session.id}`}
                >
                  <IconDots size={13} />
                </button>

                {isActionsMenuOpen && (
                  <div
                    role="menu"
                    data-testid={`session-actions-menu-${session.id}`}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-full mt-1 w-48 rounded-xl bg-zv-surface/95 backdrop-blur-xl border border-zv-line shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[11.5px]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuSessionId(null);
                        onSelectSession(session.id, true);
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      data-testid={`session-split-btn-${session.id}`}
                    >
                      <IconLayoutColumns size={13} className="text-zv-muted shrink-0" />
                      <span className="truncate">{t('sidebar.openSideBySide')}</span>
                    </button>

                    {onRenameSession && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={(e) => {
                          setActionsMenuSessionId(null);
                          handleStartRename(e, session);
                        }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                        data-testid={`session-rename-btn-${session.id}`}
                      >
                        <IconEdit size={13} className="text-zv-muted shrink-0" />
                        <span className="truncate">{t('sidebar.renameConversation')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuSessionId(null);
                        onTogglePin(session.id);
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      data-testid={`session-pin-btn-${session.id}`}
                    >
                      {session.isPinned ? (
                        <IconPinFilled size={13} className="text-zv-accent shrink-0" />
                      ) : (
                        <IconPin size={13} className="text-zv-muted shrink-0" />
                      )}
                      <span className="truncate">
                        {session.isPinned ? t('sidebar.unpinConversation') : t('sidebar.pinConversation')}
                      </span>
                    </button>

                    {onToggleUnreadSession && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuSessionId(null);
                          onToggleUnreadSession(session.id, !isUnread);
                        }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                        data-testid={`session-unread-btn-${session.id}`}
                      >
                        {isUnread ? (
                          <IconMailOpened size={13} className="text-zv-muted shrink-0" />
                        ) : (
                          <IconMail size={13} className="text-zv-muted shrink-0" />
                        )}
                        <span className="truncate">
                          {isUnread ? t('sidebar.markRead') : t('sidebar.markUnread')}
                        </span>
                      </button>
                    )}

                    {isCustomSessionSort && onMoveSession && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={index === 0}
                          onClick={() => {
                            setActionsMenuSessionId(null);
                            onMoveSession(session.id, 'up', siblingIds);
                          }}
                          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors disabled:opacity-35 cursor-pointer disabled:cursor-default"
                          data-testid={`session-move-up-${session.id}`}
                        >
                          <IconArrowUp size={13} className="text-zv-muted shrink-0" />
                          <span className="truncate">{t('sidebar.moveUp')}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={index === siblingIds.length - 1}
                          onClick={() => {
                            setActionsMenuSessionId(null);
                            onMoveSession(session.id, 'down', siblingIds);
                          }}
                          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors disabled:opacity-35 cursor-pointer disabled:cursor-default"
                          data-testid={`session-move-down-${session.id}`}
                        >
                          <IconArrowDown size={13} className="text-zv-muted shrink-0" />
                          <span className="truncate">{t('sidebar.moveDown')}</span>
                        </button>
                      </>
                    )}

                    {session.isArchived && onUnarchiveSession && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuSessionId(null);
                          onUnarchiveSession(session.id);
                        }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                        data-testid={`session-unarchive-btn-${session.id}`}
                      >
                        <IconArchiveOff size={13} className="text-zv-muted shrink-0" />
                        <span className="truncate">{t('sidebar.unarchiveConversation')}</span>
                      </button>
                    )}

                    {!session.isArchived && onArchiveSession && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuSessionId(null);
                          onArchiveSession(session.id);
                        }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                        data-testid={`session-archive-btn-${session.id}`}
                      >
                        <IconArchive size={13} className="text-zv-muted shrink-0" />
                        <span className="truncate">{t('sidebar.archiveConversation')}</span>
                      </button>
                    )}

                    {onDeleteSession && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuSessionId(null);
                          setConfirmingDeleteId(session.id);
                        }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-zv-danger hover:bg-zv-danger-soft/60 transition-colors cursor-pointer"
                        data-testid={`session-delete-btn-${session.id}`}
                      >
                        <IconTrash size={13} className="shrink-0" />
                        <span className="truncate">{t('sidebar.deleteConversation')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );

    if (!hasBranches) {
      return rowNode;
    }

    const childIds = childBranches.map((c) => c.id);
    return (
      <div key={session.id} className="flex flex-col">
        {rowNode}
        {isBranchExpanded && (
          <div
            data-testid={`session-branch-children-${session.id}`}
            className="ml-3 pl-2 border-l border-zv-line/80 flex flex-col gap-0.5 mt-0.5"
          >
            {childBranches.map((child, childIdx) =>
              renderSessionItem(child, childIdx, childIds, depth + 1),
            )}
          </div>
        )}
      </div>
    );
  };

  const renderCollapsibleGroupList = (
    groups: readonly { readonly id: string; readonly label: string; readonly items: readonly SessionSummary[] }[],
  ) => (
    <div className="flex flex-col gap-1.5">
      {groups.map((group) => {
        const isOpen = Boolean(searchQuery.trim()) || (openDynamicGroups[group.id] ?? true);
        const siblingIds = group.items.map((item) => item.id);
        return (
          <div key={group.id} className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => toggleDynamicGroup(group.id)}
              className="flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold text-zv-muted hover:text-zv-primary transition-colors tracking-wide cursor-pointer"
            >
              <span className="truncate">{group.label}</span>
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-[10px] font-mono text-zv-disabled">({group.items.length})</span>
                {isOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
              </div>
            </button>

            {isOpen && (
              <div className="flex flex-col gap-0.5">
                {group.items.map((session, idx) => renderSessionItem(session, idx, siblingIds))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const primaryHeaderLabel = useMemo(() => {
    switch (activeGroupingMode) {
      case 'repo':
        return t('display.groupByRepo');
      case 'environment':
        return t('display.groupByEnvironment');
      case 'status':
        return t('display.groupByStatus');
      case 'none':
        return t('sidebar.groupFlatList');
      case 'date':
        return t('sidebar.group.date');
      case 'project':
      default:
        return t('sidebar.tabs.projects');
    }
  }, [activeGroupingMode, t]);

  const pinnedIds = useMemo(() => pinnedSessions.map((s) => s.id), [pinnedSessions]);
  const unpinnedIds = useMemo(() => unpinnedSessions.map((s) => s.id), [unpinnedSessions]);
  const projectGroupIds = useMemo(
    () => projectGroups.grouped.map((group) => group.id),
    [projectGroups.grouped],
  );
  const directIds = useMemo(
    () => projectGroups.direct.map((session) => session.id),
    [projectGroups.direct],
  );

  return (
    <div className="flex flex-col h-full select-none" data-testid="sessions-sidebar">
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

      {combinedFilterChips.length > 0 && (
        <div
          className="px-2 pb-1.5 flex flex-wrap items-center gap-1"
          data-testid="sidebar-active-triage-chip"
        >
          {combinedFilterChips.map((chip) => (
            <div
              key={chip.id}
              className="inline-flex items-center gap-1 h-5 pl-2 pr-1 rounded-full bg-zv-raised border border-zv-line text-[11px] text-zv-secondary max-w-full"
            >
              <span className="truncate">{chip.label}</span>
              <button
                type="button"
                onClick={chip.onClear}
                className="p-0.5 rounded-full text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
                aria-label={clearTriageFilterLabel}
                title={clearTriageFilterLabel}
                data-testid={
                  chip.id.startsWith('triage-')
                    ? 'sidebar-active-triage-clear'
                    : `sidebar-active-filter-clear-${chip.id}`
                }
              >
                <IconX size={10} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-3 scrollbar-none">
        {triagePills &&
          onSelectTriageFilter &&
          (activeTriageFilter !== 'all' ||
            triagePills.some((pill) => pill.id !== 'all' && pill.count > 0)) && (
            <div ref={triageMenuRef} className="relative">
              <div
                data-testid="sidebar-triage-pills"
                role="tablist"
                aria-label={triageFilterLabel}
                className="zv-sidebar-triage-tabs"
              >
                {triagePills
                  .filter(
                    (pill) =>
                      pill.id === 'all' ||
                      pill.count > 0 ||
                      activeTriageFilter === pill.id,
                  )
                  .map((pill) => {
                    const isSelected = activeTriageFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        data-testid={`sidebar-triage-pill-${pill.id}`}
                        onClick={() => onSelectTriageFilter(pill.id)}
                        className={`zv-sidebar-triage-tab${
                          isSelected ? ' is-active' : ''
                        }`}
                      >
                        {pill.id !== 'all' && (
                          <span
                            aria-hidden="true"
                            className={`zv-sidebar-triage-tab__dot is-${pill.id}`}
                          />
                        )}
                        <span className="zv-sidebar-triage-tab__label">{pill.label}</span>
                        {pill.count > 0 && (
                          <span className="zv-sidebar-triage-tab__count">{pill.count}</span>
                        )}
                      </button>
                    );
                  })}

                <button
                  type="button"
                  data-testid="sidebar-triage-menu-trigger"
                  aria-label={triageFilterLabel}
                  aria-expanded={triageMenuOpen}
                  onClick={() => setTriageMenuOpen((prev) => !prev)}
                  className={`zv-sidebar-triage-chevron${triageMenuOpen ? ' is-open' : ''}`}
                >
                  <IconChevronDown size={11} />
                </button>
              </div>

              {triageMenuOpen && (
                <div
                  role="menu"
                  data-testid="sidebar-triage-menu"
                  className="zv-sidebar-triage-menu"
                >
                  {triagePills.map((pill) => {
                    const isSelected = activeTriageFilter === pill.id;
                    return (
                      <button
                        key={`menu-${pill.id}`}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isSelected}
                        data-testid={`sidebar-triage-option-${pill.id}`}
                        onClick={() => {
                          onSelectTriageFilter(pill.id);
                          setTriageMenuOpen(false);
                        }}
                        className={`zv-sidebar-triage-menu-item${isSelected ? ' is-active' : ''}`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {pill.id !== 'all' ? (
                            <span
                              aria-hidden="true"
                              className={`zv-sidebar-triage-tab__dot is-${pill.id}`}
                            />
                          ) : (
                            <span aria-hidden="true" className="w-1.5 h-1.5 shrink-0" />
                          )}
                          <span className="truncate">{pill.label}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="zv-sidebar-triage-tab__count">{pill.count}</span>
                          {isSelected && <IconCheck size={11} className="text-zv-primary" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        {(() => {
          const needsAttentionList = sessions.filter(
            (s) => !s.isArchived && resolveSessionTriage(s) === 'needs-attention',
          );
          if (needsAttentionList.length === 0) return null;
          return (
            <section
              data-testid="sidebar-needs-you-sessions"
              aria-label={t('sidebar.triage.needsAttention')}
              className="flex flex-col gap-1 border-b border-zv-line pb-2.5"
            >
              <header className="flex items-center gap-2 px-2 py-0.5 text-[11.5px] font-normal text-zv-secondary">
                <span>{t('sidebar.triage.needsAttention')}</span>
                <span className="inline-grid h-4 min-w-4 place-items-center rounded-full bg-zv-warning-solid px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
                  {needsAttentionList.length}
                </span>
              </header>
              <div className="flex flex-col gap-1">
                {needsAttentionList.map((session) => (
                  <button
                    key={`needs-you-${session.id}`}
                    type="button"
                    onClick={() => onSelectSession(session.id)}
                    className="flex items-center justify-between gap-2 rounded-xl bg-zv-raised/55 px-2.5 py-2 text-left transition-colors hover:bg-zv-hover/85 cursor-pointer"
                  >
                    <span className="truncate text-[12.5px] font-medium text-zv-primary">
                      {session.title}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zv-warning-soft px-2 py-0.5 text-[10.5px] font-medium text-zv-warning">
                      <IconMessageCircleQuestion size={11} stroke={2} />
                      <span>{t('action.open')}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          );
        })()}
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
                {pinnedSessions.map((session, idx) => {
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
                      <div className="flex items-center gap-2 min-w-0 flex-1 mr-1">
                        <span className="text-zv-muted text-[11px] font-mono shrink-0">#</span>
                        <span className="truncate">{session.title}</span>
                        {effectiveDisplayFlags.showWorktree && session.worktreeBranch && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1 py-px rounded bg-zv-raised border border-zv-line/60 text-[9.5px] text-zv-muted shrink-0 max-w-[70px]"
                            title={session.worktreeBranch}
                          >
                            <IconGitBranch size={9} className="shrink-0" />
                            <span className="truncate">{session.worktreeBranch}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {session.hasDraft && (
                          <span
                            data-testid={`session-draft-indicator-${session.id}`}
                            className="inline-flex items-center justify-center text-zv-muted/90 group-hover:text-zv-secondary transition-colors shrink-0"
                            title={t('sidebar.unsentDraft')}
                            aria-label={t('sidebar.unsentDraft')}
                          >
                            <IconPencil size={12.5} stroke={1.65} />
                          </span>
                        )}
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        {isCustomSessionSort && onMoveSession && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onMoveSession(session.id, 'up', pinnedIds);
                              }}
                              className="p-0.5 text-zv-muted hover:text-zv-primary rounded transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-default"
                              title={t('sidebar.moveUp')}
                              aria-label={t('sidebar.moveUp')}
                            >
                              <IconArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === pinnedIds.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                onMoveSession(session.id, 'down', pinnedIds);
                              }}
                              className="p-0.5 text-zv-muted hover:text-zv-primary rounded transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-default"
                              title={t('sidebar.moveDown')}
                              aria-label={t('sidebar.moveDown')}
                            >
                              <IconArrowDown size={11} />
                            </button>
                          </>
                        )}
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
                        {session.isArchived && onUnarchiveSession && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUnarchiveSession(session.id);
                            }}
                            className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                            title={t('sidebar.unarchiveConversation')}
                          >
                            <IconArchiveOff size={11} />
                          </button>
                        )}
                        {!session.isArchived && onArchiveSession && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onArchiveSession(session.id);
                            }}
                            className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                            title={t('sidebar.archiveConversation')}
                          >
                            <IconArchive size={11} />
                          </button>
                        )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col gap-1">
          {/* Primary Section Header with Filter/Display Button & + New Folder */}
          <div className="group/projects-header flex items-center justify-between px-1.5 py-1">
            {activeGroupingMode === 'project' ? (
              <button
                type="button"
                onClick={() => setIsProjectsSectionOpen(!isProjectsSectionOpen)}
                className="flex items-center gap-1 text-[11px] font-semibold text-zv-muted hover:text-zv-primary transition-colors tracking-wide cursor-pointer"
              >
                <span>{primaryHeaderLabel}</span>
                {isProjectsSectionOpen ? (
                  <IconChevronDown size={11} />
                ) : (
                  <IconChevronRight size={11} />
                )}
              </button>
            ) : (
              <span className="text-[11px] font-semibold text-zv-muted tracking-wide">
                {primaryHeaderLabel}
              </span>
            )}

            <div
              className={`flex items-center gap-0.5 transition-opacity duration-150 ${
                displayOptionsOpen || showFilterActiveDot
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none group-hover/projects-header:opacity-100 group-hover/projects-header:pointer-events-auto group-focus-within/projects-header:opacity-100 group-focus-within/projects-header:pointer-events-auto'
              }`}
            >
              <button
                type="button"
                onClick={(e) => onOpenDisplayOptions?.(e.currentTarget)}
                className={`relative p-1 rounded transition-colors cursor-pointer ${
                  showFilterActiveDot || displayOptionsOpen
                    ? 'text-zv-primary bg-zv-hover'
                    : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={t('display.options')}
                aria-label={t('display.options')}
                aria-expanded={displayOptionsOpen}
                aria-controls={DISPLAY_OPTIONS_POPOVER_ID}
                data-testid="sidebar-display-options-button"
              >
                <IconFilter size={12} />
                {showFilterActiveDot && (
                  <span
                    className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-zv-primary"
                    aria-hidden="true"
                    data-testid="sidebar-filter-active-dot"
                  />
                )}
              </button>

              {activeGroupingMode === 'project' && projectGroups.grouped.length > 1 && (() => {
                const anyOpen = projectGroups.grouped.some((g) => openWorkspaces[g.id] ?? true);
                return (
                  <button
                    type="button"
                    data-testid="sidebar-projects-collapse-all"
                    onClick={() => setAllWorkspacesExpanded(!anyOpen)}
                    className="p-1 text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded transition-colors cursor-pointer"
                    title={anyOpen ? t('changes.collapseAll') : t('changes.expandAll')}
                    aria-label={anyOpen ? t('changes.collapseAll') : t('changes.expandAll')}
                  >
                    {anyOpen ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
                  </button>
                );
              })()}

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

          {/* MODE 1: PROJECT */}
          {activeGroupingMode === 'project' && isProjectsSectionOpen && (
            <div className="flex flex-col gap-1.5">
              {projectGroups.grouped.map((group, groupIdx) => {
                const isWsOpen = openWorkspaces[group.id] ?? true;
                const isCurrentActive = activeProjectId === group.id;
                const itemIds = group.items.map((item) => item.id);
                const worktreeCount = group.project?.worktrees?.length ?? 0;
                const projectBranch = group.project?.branch;
                const projectDecoration = effectiveDisplayFlags.showDecorations
                  ? formatDiffDecoration(
                      group.project?.diffAdditions,
                      group.project?.diffDeletions,
                      group.project?.dirtyCount,
                    )
                  : null;

                const isProjectDropTarget = dragOverProjectId === group.id && draggedProjectId !== null && draggedProjectId !== group.id;
                return (
                  <div key={group.id} className="flex flex-col gap-0.5">
                    <div
                      draggable={Boolean(onReorderProject)}
                      onDragStart={(e) => {
                        if (!onReorderProject) return;
                        setDraggedProjectId(group.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('application/x-zavorth-project-id', group.id);
                      }}
                      onDragOver={(e) => {
                        if (!onReorderProject || !draggedProjectId || draggedProjectId === group.id) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverProjectId !== group.id) setDragOverProjectId(group.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverProjectId === group.id) setDragOverProjectId(null);
                      }}
                      onDrop={(e) => {
                        if (!onReorderProject) return;
                        const dragged = draggedProjectId || e.dataTransfer.getData('application/x-zavorth-project-id');
                        setDraggedProjectId(null);
                        setDragOverProjectId(null);
                        if (!dragged || dragged === group.id) return;
                        e.preventDefault();
                        e.stopPropagation();
                        onReorderProject(dragged, group.id, projectGroupIds);
                      }}
                      onDragEnd={() => {
                        setDraggedProjectId(null);
                        setDragOverProjectId(null);
                      }}
                      onClick={() => {
                        onSelectProject?.(group.id);
                        toggleWorkspace(group.id);
                      }}
                      className={`h-7 px-1.5 rounded-md flex items-center justify-between text-left transition-colors cursor-pointer group select-none ${
                        isCurrentActive
                          ? 'text-zv-primary font-semibold'
                          : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                      } ${isProjectDropTarget ? 'ring-1 ring-zv-accent-solid/80 bg-zv-accent-soft/30' : ''} ${
                        draggedProjectId === group.id ? 'opacity-50' : ''
                      }`}
                      data-testid={`project-group-${group.id}`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1 mr-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleWorkspace(group.id);
                          }}
                          className="p-0.5 text-zv-muted hover:text-zv-primary shrink-0"
                        >
                          {isWsOpen ? (
                            <IconChevronDown size={12} />
                          ) : (
                            <IconChevronRight size={12} />
                          )}
                        </button>
                        <IconFolder size={13} className="text-zv-muted shrink-0" />
                        <span className="truncate text-[12px] uppercase tracking-wide">
                          {group.name}
                        </span>
                        <span className="text-[10px] font-mono text-zv-disabled shrink-0">
                          ({group.items.length})
                        </span>
                        {effectiveDisplayFlags.showWorktree && (projectBranch || worktreeCount > 1) && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1 py-px rounded bg-zv-raised border border-zv-line/60 text-[9.5px] text-zv-muted shrink-0 max-w-[74px]"
                            title={projectBranch ?? String(worktreeCount)}
                            data-testid={`project-worktree-badge-${group.id}`}
                          >
                            <IconGitBranch size={9} className="shrink-0" />
                            <span className="truncate">
                              {projectBranch ?? `${worktreeCount}`}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {projectDecoration && (
                          <span
                            className="text-[10px] font-mono text-zv-muted group-hover:hidden"
                            data-testid={`project-decoration-badge-${group.id}`}
                          >
                            {projectDecoration}
                          </span>
                        )}

                        <div className="hidden group-hover:flex items-center gap-0.5">
                          {isCustomProjectSort && onMoveProject && (
                            <>
                              <button
                                type="button"
                                disabled={groupIdx === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMoveProject(group.id, 'up', projectGroupIds);
                                }}
                                className="p-0.5 text-zv-muted hover:text-zv-primary hover:bg-zv-overlay rounded disabled:opacity-30 cursor-pointer disabled:cursor-default"
                                title={t('sidebar.moveUp')}
                                aria-label={t('sidebar.moveUp')}
                                data-testid={`project-move-up-${group.id}`}
                              >
                                <IconArrowUp size={11} />
                              </button>
                              <button
                                type="button"
                                disabled={groupIdx === projectGroupIds.length - 1}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMoveProject(group.id, 'down', projectGroupIds);
                                }}
                                className="p-0.5 text-zv-muted hover:text-zv-primary hover:bg-zv-overlay rounded disabled:opacity-30 cursor-pointer disabled:cursor-default"
                                title={t('sidebar.moveDown')}
                                aria-label={t('sidebar.moveDown')}
                                data-testid={`project-move-down-${group.id}`}
                              >
                                <IconArrowDown size={11} />
                              </button>
                            </>
                          )}
                          {onNewSessionInProject && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onNewSessionInProject(group.id);
                              }}
                              className="p-1 text-zv-muted hover:text-zv-primary hover:bg-zv-overlay rounded"
                              title={t('sidebar.newChatInProject')}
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
                    </div>

                    {isWsOpen && (
                      <div className="flex flex-col gap-0.5 ml-2.5 pl-2 border-l border-zv-line/70">
                        {group.items.length === 0 ? (
                          <div className="px-2 py-1 text-[11px] text-zv-disabled italic">
                            {t('sidebar.noConversations')}
                          </div>
                        ) : (() => {
                          const isUncapped = Boolean(expandedWorkspaceCaps[group.id]);
                          const prioritized = isUncapped
                            ? group.items
                            : group.items.filter((item, idx) => {
                                if (idx < DEFAULT_PROJECT_SESSION_CAP) return true;
                                if (item.id === activeSessionId) return true;
                                const triage = resolveSessionTriage(item);
                                return triage === 'needs-attention' || triage === 'working' || triage === 'unread';
                              });
                          const hiddenCount = group.items.length - prioritized.length;
                          return (
                            <>
                              {prioritized.map((session, idx) => renderSessionItem(session, idx, itemIds))}
                              {hiddenCount > 0 && (
                                <button
                                  type="button"
                                  data-testid={`sidebar-project-expand-${group.id}`}
                                  onClick={() =>
                                    setExpandedWorkspaceCaps((prev) => ({ ...prev, [group.id]: true }))
                                  }
                                  className="px-2 py-1 text-left text-[11px] font-medium text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                                >
                                  {`+${hiddenCount}`}
                                </button>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* MODE 2: REPO */}
          {activeGroupingMode === 'repo' && renderCollapsibleGroupList(repoGroups)}

          {/* MODE 3: ENVIRONMENT */}
          {activeGroupingMode === 'environment' && renderCollapsibleGroupList(environmentGroups)}

          {/* MODE 4: STATUS */}
          {activeGroupingMode === 'status' && renderCollapsibleGroupList(statusGroups)}

          {/* MODE 5: NONE (Flat sorted list) */}
          {activeGroupingMode === 'none' && (
            <div className="flex flex-col gap-0.5">
              {unpinnedSessions.map((session, idx) => renderSessionItem(session, idx, unpinnedIds))}
            </div>
          )}

          {/* MODE 6: DATE (Legacy chronological) */}
          {activeGroupingMode === 'date' && (
            <div className="flex flex-col gap-2">
              {(['today', 'yesterday', 'past7days', 'past30days', 'older'] as DateGroupKey[]).map(
                (groupKey) => {
                  const groupItems = dateGroups[groupKey];
                  if (groupItems.length === 0) return null;
                  const isOpen = Boolean(searchQuery.trim()) || (openDateGroups[groupKey] ?? true);
                  const itemIds = groupItems.map((item) => item.id);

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
                          {groupItems.map((session, idx) => renderSessionItem(session, idx, itemIds))}
                        </div>
                      )}
                    </div>
                  );
                },
              )}
            </div>
          )}
        </div>

        {/* DIRECT STANDALONE SESSIONS (Project grouping mode) */}
        {activeGroupingMode === 'project' && projectGroups.direct.length > 0 && (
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
                {projectGroups.direct.map((session, idx) =>
                  renderSessionItem(session, idx, directIds),
                )}
              </div>
            )}
          </div>
        )}

        {filteredAndSortedSessions.length === 0 && (
          <div className="flex flex-col items-center justify-center py-10 px-4 text-center text-zv-muted">
            <span className="text-[12px]">{t('sidebar.noConversationsFound')}</span>
          </div>
        )}
      </div>
    </div>
  );
};
