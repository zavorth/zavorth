import React from 'react';
import {
  IconSearch,
  IconChevronDown,
  IconChevronRight,
  IconTrash,
  IconPlus,
  IconMessage,
  IconLayoutSidebarLeftCollapse,
} from '@tabler/icons-react';
import type { WorkspaceSessionEntry, WorkspaceSessionDirectory, SessionTemporalGroup } from '../../domain/mission/WorkspaceSessionDirectory';

interface SovereignMissionSidebarProps {
  readonly directory: WorkspaceSessionDirectory;
  readonly visibleSessions: readonly WorkspaceSessionEntry[];
  readonly activeMissionId: string;
  readonly isCollapsed: boolean;
  readonly onSelectMission: (id: string) => void;
  readonly onNewMission: () => void;
  readonly onDeleteMission: (id: string) => void;
  readonly onFilterChange: (query: string) => void;
  readonly onToggleGroup: (group: SessionTemporalGroup) => void;
  readonly onToggleCollapse: () => void;
}

const GROUP_LABELS: Record<SessionTemporalGroup, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  previous_week: 'Previous 7 Days',
  archived: 'Archived Missions',
};

export const SovereignMissionSidebar: React.FC<SovereignMissionSidebarProps> = ({
  directory,
  visibleSessions,
  activeMissionId,
  isCollapsed,
  onSelectMission,
  onNewMission,
  onDeleteMission,
  onFilterChange,
  onToggleGroup,
  onToggleCollapse,
}) => {
  if (isCollapsed) return null;

  // Group sessions
  const groups: SessionTemporalGroup[] = ['today', 'yesterday', 'previous_week', 'archived'];

  return (
    <aside
      aria-label="Mission Session Directory"
      className="w-[230px] min-w-[230px] h-full bg-[#0a0d14] border-r border-white/6 flex flex-col z-20 select-none animate-in fade-in duration-150"
    >
      {/* Header with Title & Collapse Toggle */}
      <div className="flex items-center justify-between px-3 py-3 border-b border-white/6">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Missions</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onNewMission}
            title="Create New Mission"
            className="p-1 rounded text-slate-400 hover:text-emerald-400 hover:bg-white/5 transition-colors"
          >
            <IconPlus size={16} />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse Sidebar"
            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors"
          >
            <IconLayoutSidebarLeftCollapse size={16} />
          </button>
        </div>
      </div>

      {/* Search Input Filter */}
      <div className="p-2 border-b border-white/4">
        <div className="relative flex items-center">
          <IconSearch size={14} className="absolute left-2.5 text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={directory.filterQuery}
            onChange={(e) => onFilterChange(e.target.value)}
            placeholder="Filter missions..."
            className="w-full bg-[#07090e] text-xs text-slate-200 placeholder-slate-500 rounded-lg pl-8 pr-2 py-1.5 border border-white/6 focus:outline-none focus:border-emerald-500/50 transition-colors"
          />
        </div>
      </div>

      {/* Grouped Session List */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-3 custom-scrollbar">
        {groups.map((group) => {
          const groupSessions = visibleSessions.filter((s) => s.group === group);
          if (groupSessions.length === 0) return null;
          const isCollapsedGroup = directory.collapsedGroups.includes(group);

          return (
            <div key={group} className="space-y-1">
              <button
                type="button"
                onClick={() => onToggleGroup(group)}
                className="w-full flex items-center justify-between px-1.5 py-1 text-[11px] font-medium text-slate-400 hover:text-slate-200 transition-colors"
              >
                <span>{GROUP_LABELS[group]}</span>
                {isCollapsedGroup ? <IconChevronRight size={13} /> : <IconChevronDown size={13} />}
              </button>

              {!isCollapsedGroup && (
                <div className="space-y-0.5">
                  {groupSessions.map((session) => {
                    const isActive = session.id === activeMissionId;
                    return (
                      <div
                        key={session.id}
                        onClick={() => onSelectMission(session.id)}
                        role="button"
                        tabIndex={0}
                        className={`group relative flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-all duration-100 ${
                          isActive
                            ? 'bg-emerald-500/10 text-emerald-300 font-medium border border-emerald-500/30'
                            : 'text-slate-300 hover:bg-white/4 hover:text-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <IconMessage size={14} className={isActive ? 'text-emerald-400 shrink-0' : 'text-slate-500 shrink-0'} />
                          <span className="truncate">{session.title}</span>
                        </div>

                        {/* Action buttons on hover */}
                        <div className="hidden group-hover:flex items-center gap-1 pl-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteMission(session.id);
                            }}
                            title="Delete Mission"
                            className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                          >
                            <IconTrash size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {visibleSessions.length === 0 && (
          <div className="p-4 text-center text-xs text-slate-500">
            No missions found matching query.
          </div>
        )}
      </div>
    </aside>
  );
};
