import React, { useState, useMemo } from 'react';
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
  IconPlus,
} from '@tabler/icons-react';
import {
  type SessionSummary,
  type SidebarGroupingMode,
  type SidebarSortOrder,
  type DateGroupKey,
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
}

export const SessionsSidebar: React.FC<SessionsSidebarProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onTogglePin,
  onRenameSession,
  onDeleteSession,
  onNewSession,
  initialGroupingMode = 'date',
  initialSortOrder = 'updated',
  referenceNowMs,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [groupingMode, setGroupingMode] = useState<SidebarGroupingMode>(initialGroupingMode);
  const [sortOrder, setSortOrder] = useState<SidebarSortOrder>(initialSortOrder);
  const [isPinnedOpen, setIsPinnedOpen] = useState(true);
  const [openDateGroups, setOpenDateGroups] = useState<Record<DateGroupKey, boolean>>({
    today: true,
    yesterday: true,
    past7days: true,
    past30days: true,
    older: false,
  });
  const [openProjectGroups, setOpenProjectGroups] = useState<Record<string, boolean>>({});

  // Inline rename state
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const handleStartRename = (e: React.MouseEvent, session: SessionSummary) => {
    e.stopPropagation();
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

  const projectGroups = useMemo(() => {
    const map = new Map<string, { name: string; items: SessionSummary[] }>();
    const noProject: SessionSummary[] = [];

    for (const session of unpinnedSessions) {
      if (session.projectId) {
        const existing = map.get(session.projectId);
        if (existing) {
          existing.items.push(session);
        } else {
          map.set(session.projectId, {
            name: session.projectName ?? 'Project',
            items: [session],
          });
        }
      } else {
        noProject.push(session);
      }
    }

    return {
      grouped: Array.from(map.entries()),
      direct: noProject,
    };
  }, [unpinnedSessions]);

  const renderStatusDot = (indicator?: 'blue' | 'amber' | 'green' | 'none') => {
    if (!indicator || indicator === 'none') return null;
    const colors = {
      blue: 'bg-zv-accent-solid',
      amber: 'bg-zv-warning-solid',
      green: 'bg-zv-success-solid',
    };
    return <span className={`w-1.5 h-1.5 rounded-full ${colors[indicator]} shrink-0`} />;
  };

  const renderSessionItem = (session: SessionSummary) => {
    const isActive = session.id === activeSessionId;
    const isRenaming = renamingSessionId === session.id;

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
            title="Save"
          >
            <IconCheck size={12} />
          </button>
          <button
            type="button"
            onClick={handleCancelRename}
            className="p-0.5 text-zv-muted hover:text-zv-primary rounded"
            title="Cancel"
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
            ? 'bg-zv-overlay text-zv-primary font-medium border-l-2 border-zv-violet'
            : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
        }`}
        data-testid={`session-item-${session.id}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1 mr-1">
          {renderStatusDot(session.statusIndicator)}
          <span className="truncate">{session.title}</span>
        </div>

        {/* Hover / Status actions */}
        <div className="flex items-center gap-1 shrink-0">
          {session.totalTokens !== undefined && session.totalTokens > 0 && (
            <span className="text-[10px] font-mono text-zv-disabled group-hover:hidden">
              {(session.totalTokens / 1000).toFixed(1)}k
            </span>
          )}

          <div className="hidden group-hover:flex items-center gap-0.5">
            {onRenameSession && (
              <button
                type="button"
                onClick={(e) => handleStartRename(e, session)}
                className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                title="Rename session"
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
              title={session.isPinned ? 'Unpin session' : 'Pin session'}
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
                  onDeleteSession(session.id);
                }}
                className="p-1 text-zv-muted hover:text-zv-danger rounded transition-colors"
                title="Delete session"
              >
                <IconTrash size={11} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full select-none" data-testid="sessions-sidebar">
      {/* Header controls: Search + Grouping/Sort */}
      <div className="px-2 pt-2 pb-1.5 flex flex-col gap-1.5">
        <div className="relative flex items-center">
          <IconSearch size={13} className="absolute left-2 text-zv-muted pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations..."
            className="w-full h-7 pl-7 pr-6 rounded-md bg-zv-raised border border-zv-line text-[12px] text-zv-primary placeholder:text-zv-disabled focus:border-zv-line-violet outline-none transition-colors"
            data-testid="sessions-search-input"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-1.5 p-0.5 text-zv-muted hover:text-zv-primary"
            >
              <IconX size={12} />
            </button>
          )}
        </div>

        {/* Sub-bar: Group by Date/Project toggle & Sort pill */}
        <div className="flex items-center justify-between text-[11px] text-zv-muted px-0.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setGroupingMode(groupingMode === 'date' ? 'project' : 'date')}
              className="hover:text-zv-primary transition-colors cursor-pointer"
              title="Toggle grouping"
            >
              {groupingMode === 'date' ? 'Group: Date' : 'Group: Project'}
            </button>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-zv-disabled">Sort:</span>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as SidebarSortOrder)}
              className="bg-transparent text-zv-secondary hover:text-zv-primary text-[11px] cursor-pointer outline-none border-none"
            >
              <option value="updated">Recent</option>
              <option value="created">Created</option>
              <option value="tokens">Tokens</option>
              <option value="cost">Cost</option>
            </select>
          </div>
        </div>
      </div>

      {/* Sessions Tree */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-2.5 scrollbar-none">
        {/* Pinned Section */}
        {pinnedSessions.length > 0 && (
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => setIsPinnedOpen(!isPinnedOpen)}
              className="flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold text-zv-muted hover:text-zv-primary transition-colors tracking-wide cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <IconPinFilled size={11} className="text-zv-violet" />
                <span>Pinned</span>
                <span className="text-[10px] font-mono text-zv-disabled">
                  ({pinnedSessions.length})
                </span>
              </div>
              {isPinnedOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
            </button>

            {isPinnedOpen && (
              <div className="flex flex-col gap-0.5">{pinnedSessions.map(renderSessionItem)}</div>
            )}
          </div>
        )}

        {/* Chronological Date Groups */}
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

        {/* Project Grouped View */}
        {groupingMode === 'project' && (
          <div className="flex flex-col gap-2">
            {projectGroups.grouped.map(([projectId, projectData]) => {
              const isOpen = openProjectGroups[projectId] ?? true;
              return (
                <div key={projectId} className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenProjectGroups((prev) => ({ ...prev, [projectId]: !prev[projectId] }))
                    }
                    className="flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold text-zv-secondary hover:text-zv-primary transition-colors tracking-wide cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <IconFolder size={12} className="text-zv-muted shrink-0" />
                      <span className="truncate">{projectData.name}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-mono text-zv-disabled">
                        ({projectData.items.length})
                      </span>
                      {isOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="flex flex-col gap-0.5 ml-2 pl-1.5 border-l border-zv-line">
                      {projectData.items.map(renderSessionItem)}
                    </div>
                  )}
                </div>
              );
            })}

            {projectGroups.direct.length > 0 && (
              <div className="flex flex-col gap-0.5">
                <div className="px-1.5 py-1 text-[11px] font-semibold text-zv-muted tracking-wide">
                  Standalone / Direct
                </div>
                <div className="flex flex-col gap-0.5">
                  {projectGroups.direct.map(renderSessionItem)}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Empty Search State */}
        {filteredAndSortedSessions.length === 0 && (
          <div className="flex flex-col items-center justify-center p-6 text-center text-zv-muted gap-2">
            <span className="text-[12px]">No conversations found</span>
            {onNewSession && (
              <button
                type="button"
                onClick={onNewSession}
                className="mt-1 h-6 px-2.5 rounded bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[11.5px] flex items-center gap-1"
              >
                <IconPlus size={12} />
                <span>New Chat</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
