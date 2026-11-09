import React, { useState, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconPlus,
  IconSearch,
  IconFolders,
  IconSparkles,
  IconClock,
  IconAdjustmentsHorizontal,
  IconLayoutSidebar,
  IconChevronDown,
  IconChevronRight,
  IconChevronLeft,
  IconSettings,
  IconCode,
  IconPin,
  IconPinFilled,
  IconFolder,
  IconMessageCircle,
} from '@tabler/icons-react';
import {
  sessionsStore,
  activeSessionIdStore,
  setActiveSession,
  createNewSession,
  togglePinSession,
} from '@/core/session/SessionBus';
import type { WorkspaceSession } from '@/core/session/types';

export interface SidebarRailProps {
  readonly onToggleCollapse?: () => void;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({ onToggleCollapse }) => {
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const [searchQuery, setSearchQuery] = useState('');
  const [isPinnedOpen, setIsPinnedOpen] = useState(true);
  const [isWorkspacesOpen, setIsWorkspacesOpen] = useState(true);
  const [isDirectOpen, setIsDirectOpen] = useState(true);
  const [openWorkspaces, setOpenWorkspaces] = useState<Record<string, boolean>>({
    quantbrasil: true,
    'zavorth-core': true,
  });

  const toggleWorkspace = (id: string) => {
    setOpenWorkspaces((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Filtered lists
  const filteredSessions = useMemo(() => {
    if (!searchQuery.trim()) return sessions;
    const q = searchQuery.toLowerCase();
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.workspaceName && s.workspaceName.toLowerCase().includes(q))
    );
  }, [sessions, searchQuery]);

  // 1. Pinned conversations
  const pinnedSessions = useMemo(
    () => filteredSessions.filter((s) => s.isPinned),
    [filteredSessions]
  );

  // 2. Workspaces with their grouped sessions
  const workspaceGroups = useMemo(() => {
    const groups: Record<string, { id: string; name: string; sessions: WorkspaceSession[] }> = {};
    for (const s of filteredSessions) {
      if (!s.isPinned && s.workspaceId) {
        if (!groups[s.workspaceId]) {
          groups[s.workspaceId] = {
            id: s.workspaceId,
            name: s.workspaceName ?? s.workspaceId,
            sessions: [],
          };
        }
        groups[s.workspaceId].sessions.push(s);
      }
    }
    return Object.values(groups);
  }, [filteredSessions]);

  // 3. Direct standalone sessions (sem projeto / workspace)
  const directSessions = useMemo(
    () => filteredSessions.filter((s) => !s.isPinned && !s.workspaceId),
    [filteredSessions]
  );

  const renderStatusDot = (indicator?: 'blue' | 'amber' | 'green' | 'none') => {
    if (!indicator || indicator === 'none') return null;
    const colors = {
      blue: 'bg-[#388bfd]',
      amber: 'bg-[#e5a93c]',
      green: 'bg-[#4ade80]',
    };
    return <span className={`w-1.5 h-1.5 rounded-full ${colors[indicator]} shrink-0`} />;
  };

  return (
    <aside className="w-[250px] h-full bg-[#161519] border-r border-[#23222a] flex flex-col justify-between select-none text-[13px] shrink-0">
      {/* Top Header: macOS Traffic Lights + History Navigation */}
      <div className="p-3 pb-1 flex flex-col gap-2.5">
        <div className="flex items-center justify-between pt-0.5 px-0.5">
          {/* macOS Traffic Light Dots */}
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#ed6a5e] border border-[#d35347] inline-block shadow-sm" />
            <span className="w-3 h-3 rounded-full bg-[#f4bf4f] border border-[#d8a335] inline-block shadow-sm" />
            <span className="w-3 h-3 rounded-full bg-[#61c554] border border-[#48a93c] inline-block shadow-sm" />
          </div>

          {/* Navigation < > and Sidebar Toggle */}
          <div className="flex items-center gap-1 text-[#8c8998]">
            <button
              className="p-1 hover:text-[#f0edf5] hover:bg-[#201f26] rounded transition-colors"
              title="Back"
            >
              <IconChevronLeft size={14} />
            </button>
            <button
              className="p-1 hover:text-[#f0edf5] hover:bg-[#201f26] rounded transition-colors"
              title="Forward"
            >
              <IconChevronRight size={14} />
            </button>
            <button
              onClick={onToggleCollapse}
              className="p-1 hover:text-[#f0edf5] hover:bg-[#201f26] rounded transition-colors ml-1"
              title="Toggle Sidebar (⌘B)"
            >
              <IconLayoutSidebar size={15} />
            </button>
          </div>
        </div>

        {/* Global Navigation Rows (Claude Desktop Exact) */}
        <div className="flex flex-col gap-0.5 pt-1">
          {/* + New Button (Clean Action Row) */}
          <button
            onClick={() => createNewSession()}
            className="h-7 px-2.5 rounded-md flex items-center gap-2 text-[#a09da8] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors font-medium text-[12.5px] cursor-pointer"
          >
            <IconPlus size={14} className="text-[#787584]" />
            <span>New</span>
          </button>

          {/* Search Row */}
          <div className="h-7 px-2.5 rounded-md flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors cursor-pointer">
            <div className="flex items-center gap-2 w-full">
              <IconSearch size={14} className="text-[#787584]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search"
                className="bg-transparent border-0 outline-none text-[12.5px] text-[#f0edf5] placeholder-[#787584] w-full"
              />
            </div>
            <span className="text-[10px] font-mono text-[#625f6e] px-1 py-0.2 rounded bg-[#1e1d24]">
              ⌘K
            </span>
          </div>

          {/* Projects (Beta) */}
          <button className="h-7 px-2.5 rounded-md flex items-center justify-between text-[#a09da8] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px]">
            <div className="flex items-center gap-2">
              <IconFolders size={14} className="text-[#787584]" />
              <span>Projects</span>
            </div>
            <span className="text-[9.5px] font-medium px-1.5 py-0.2 rounded bg-[#2b253b] text-[#c084fc] border border-[#3b3252]">
              Beta
            </span>
          </button>

          {/* Artifacts */}
          <button className="h-7 px-2.5 rounded-md flex items-center gap-2 text-[#a09da8] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px]">
            <IconSparkles size={14} className="text-[#787584]" />
            <span>Artifacts</span>
          </button>

          {/* Scheduled */}
          <button className="h-7 px-2.5 rounded-md flex items-center gap-2 text-[#a09da8] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px]">
            <IconClock size={14} className="text-[#787584]" />
            <span>Scheduled</span>
          </button>

          {/* Customize */}
          <button className="h-7 px-2.5 rounded-md flex items-center gap-2 text-[#a09da8] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px]">
            <IconAdjustmentsHorizontal size={14} className="text-[#787584]" />
            <span>Customize</span>
          </button>
        </div>
      </div>

      {/* Center Scrollable Area: 3 Sovereign Sections */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-3 scrollbar-none">
        {/* ========================================================================= */}
        {/* SECTION 1: PINNED CONVERSATIONS */}
        {/* ========================================================================= */}
        <div className="flex flex-col gap-0.5">
          <button
            onClick={() => setIsPinnedOpen(!isPinnedOpen)}
            className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[#6e6b78] hover:text-[#a09da8] transition-colors tracking-wide"
          >
            <div className="flex items-center gap-1.5">
              <span>Pinned</span>
              {pinnedSessions.length > 0 && (
                <span className="text-[10px] font-mono text-[#524f60]">({pinnedSessions.length})</span>
              )}
            </div>
            {isPinnedOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
          </button>

          {isPinnedOpen && (
            <div className="flex flex-col gap-0.5">
              {pinnedSessions.map((session) => {
                const isActive = session.id === activeSessionId;
                return (
                  <div
                    key={session.id}
                    onClick={() => setActiveSession(session.id)}
                    className={`h-7 px-2 rounded-md flex items-center justify-between text-[12.5px] cursor-pointer group transition-colors ${
                      isActive
                        ? 'bg-[#2a2835] text-[#ededef] font-medium'
                        : 'text-[#8c8998] hover:bg-[#201f26] hover:text-[#ededef]'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-[#787584] text-[11px] font-mono shrink-0">#</span>
                      <span className="truncate">{session.title}</span>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePinSession(session.id);
                      }}
                      className="p-1 text-[#6c6978] hover:text-[#f0edf5] opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Unpin conversation"
                    >
                      <IconPinFilled size={11} className="text-[#c084fc]" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* SECTION 2: WORKSPACES / PROJECTS */}
        {/* ========================================================================= */}
        <div className="flex flex-col gap-0.5">
          <button
            onClick={() => setIsWorkspacesOpen(!isWorkspacesOpen)}
            className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[#6e6b78] hover:text-[#a09da8] transition-colors tracking-wide"
          >
            <span>Workspaces</span>
            {isWorkspacesOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
          </button>

          {isWorkspacesOpen && (
            <div className="flex flex-col gap-1.5">
              {workspaceGroups.map((group) => {
                const isGroupOpen = openWorkspaces[group.id] ?? true;
                return (
                  <div key={group.id} className="flex flex-col gap-0.5">
                    {/* Workspace Header */}
                    <button
                      onClick={() => toggleWorkspace(group.id)}
                      className="h-7 px-2 rounded-md flex items-center justify-between text-[#a09da8] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px] font-medium"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        {isGroupOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
                        <IconCode size={13} className="text-[#787584]" />
                        <span className="truncate">{group.name}</span>
                      </div>
                      <span className="text-[10px] font-mono text-[#524f60]">{group.sessions.length}</span>
                    </button>

                    {/* Sessions inside this Workspace */}
                    {isGroupOpen && (
                      <div className="flex flex-col gap-0.5 ml-3 pl-2 border-l border-[#23222a]">
                        {group.sessions.map((session) => {
                          const isActive = session.id === activeSessionId;
                          return (
                            <div
                              key={session.id}
                              onClick={() => setActiveSession(session.id)}
                              className={`h-6 px-2 rounded-md flex items-center justify-between transition-colors text-[12px] cursor-pointer group ${
                                isActive
                                  ? 'bg-[#2a2835] text-[#ededef] font-medium'
                                  : 'text-[#8c8998] hover:bg-[#201f26] hover:text-[#ededef]'
                              }`}
                            >
                              <span className="truncate pr-1">{session.title}</span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    togglePinSession(session.id);
                                  }}
                                  className="p-0.5 text-[#6c6978] hover:text-[#ededef] opacity-0 group-hover:opacity-100 transition-opacity"
                                  title="Pin conversation"
                                >
                                  <IconPin size={11} />
                                </button>
                                {renderStatusDot(session.statusIndicator)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* SECTION 3: DIRECT SESSIONS (Ad-hoc / Sem Workspace) */}
        {/* ========================================================================= */}
        <div className="flex flex-col gap-0.5">
          <button
            onClick={() => setIsDirectOpen(!isDirectOpen)}
            className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[#6e6b78] hover:text-[#a09da8] transition-colors tracking-wide"
          >
            <span>Direct Sessions</span>
            {isDirectOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
          </button>

          {isDirectOpen && (
            <div className="flex flex-col gap-0.5">
              {directSessions.map((session) => {
                const isActive = session.id === activeSessionId;
                return (
                  <div
                    key={session.id}
                    onClick={() => setActiveSession(session.id)}
                    className={`h-7 px-2.5 rounded-md flex items-center justify-between text-left transition-colors cursor-pointer group ${
                      isActive
                        ? 'bg-[#2a2835] text-[#ededef] font-medium'
                        : 'text-[#8c8998] hover:bg-[#201f26] hover:text-[#c4c1d0]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <IconMessageCircle size={13} className="text-[#6c6978] shrink-0" />
                      <span className="truncate text-[12.5px]">{session.title}</span>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePinSession(session.id);
                      }}
                      className="p-1 text-[#6c6978] hover:text-[#f0edf5] opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Pin conversation"
                    >
                      <IconPin size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Profile Row (Claude Desktop / Harness Studio Exact) */}
      <div className="p-3 border-t border-[#23222a] flex items-center justify-between bg-[#161519]">
        <div className="flex items-center gap-2 cursor-pointer hover:opacity-90 transition-opacity">
          <div className="w-6 h-6 rounded-full bg-[#3d324f] border border-[#52446d] flex items-center justify-center text-[#d8b4fe] text-[11.5px] font-semibold">
            R
          </div>
          <div className="flex items-center gap-1 text-[12.5px] font-medium text-[#f0edf5]">
            <span>Rafael - Ultra</span>
            <IconChevronDown size={12} className="text-[#8c8998]" />
          </div>
        </div>

        <button
          className="p-1.5 text-[#787584] hover:text-[#f0edf5] hover:bg-[#201f26] rounded-md transition-colors"
          title="Settings"
        >
          <IconSettings size={15} />
        </button>
      </div>
    </aside>
  );
};
