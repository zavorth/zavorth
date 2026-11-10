import React, { useState, useMemo, useRef, useEffect } from 'react';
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
  IconFolderPlus,
  IconDotsVertical,
  IconMessageCircle,
} from '@tabler/icons-react';
import {
  sessionsStore,
  activeSessionIdStore,
  projectsStore,
  setActiveSession,
  setSplitSession,
  createNewSession,
  createNewSessionInWorkspace,
  togglePinSession,
  promptOpenProjectFolder,
  updateActiveWorkspace,
} from '@/core/session/SessionBus';
import { activeSurfaceStore, openMarketplace } from '@/core/marketplace/MarketplaceBus';
import type { WorkspaceSession, WorkspaceProject } from '@/core/session/types';
import { ProjectContextMenu } from './ProjectContextMenu';
import { DisplayOptionsPopover } from './DisplayOptionsPopover';

export interface SidebarRailProps {
  readonly onToggleCollapse?: () => void;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({ onToggleCollapse }) => {
  const sessions = useStore(sessionsStore);
  const projects = useStore(projectsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const activeSurface = useStore(activeSurfaceStore);
  const [searchQuery, setSearchQuery] = useState('');
  const [isPinnedOpen, setIsPinnedOpen] = useState(true);
  const [isProjectsOpen, setIsProjectsOpen] = useState(true);
  const [isDirectOpen, setIsDirectOpen] = useState(true);

  // Popovers & menus
  const [isDisplayOptionsOpen, setIsDisplayOptionsOpen] = useState(false);
  const [activeContextMenuProjectId, setActiveContextMenuProjectId] = useState<string | null>(null);
  const [displayOptionsTop, setDisplayOptionsTop] = useState(120);
  const [contextMenuTop, setContextMenuTop] = useState(200);

  const displayOptionsRef = useRef<HTMLDivElement>(null);

  const [openWorkspaces, setOpenWorkspaces] = useState<Record<string, boolean>>({
    'dev-workspace': true,
    quantbrasil: true,
    'app-mobile': true,
  });

  const toggleWorkspace = (id: string) => {
    setOpenWorkspaces((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Filtered sessions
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

  // 2. Direct standalone sessions (sem projeto / workspace)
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

  const handleOpenFolderDialog = async () => {
    await promptOpenProjectFolder();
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
              type="button"
              className="p-1 hover:text-[#f0edf5] hover:bg-[#201f26] rounded transition-colors"
              title="Back"
            >
              <IconChevronLeft size={13} />
            </button>
            <button
              type="button"
              className="p-1 hover:text-[#f0edf5] hover:bg-[#201f26] rounded transition-colors"
              title="Forward"
            >
              <IconChevronRight size={13} />
            </button>
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1 hover:text-[#f0edf5] hover:bg-[#201f26] rounded transition-colors ml-1"
              title="Toggle sidebar"
            >
              <IconLayoutSidebar size={13} />
            </button>
          </div>
        </div>

        {/* "+ New" Action Button */}
        <button
          type="button"
          onClick={() => createNewSession()}
          className="w-full h-8 px-2.5 rounded-lg bg-[#201f27] hover:bg-[#272632] border border-[#2b2a38] text-[#f0edf5] font-medium flex items-center justify-between shadow-sm transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-2">
            <IconPlus size={14} className="text-[#8c8998] group-hover:text-[#f0edf5]" />
            <span className="text-[12.5px]">New</span>
          </div>
          <span className="text-[10px] text-[#656372] font-mono">⌘N</span>
        </button>

        {/* Global Navigation Shortcuts */}
        <div className="flex flex-col gap-0.5 pt-0.5 text-[#8c8998]">
          <button
            type="button"
            className="h-7 px-2 rounded-md flex items-center justify-between hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors"
          >
            <div className="flex items-center gap-2 text-[12.5px]">
              <IconSearch size={14} className="text-[#6c6978]" />
              <span>Search</span>
            </div>
            <span className="text-[10px] text-[#555260] font-mono">⌘K</span>
          </button>

          <button
            type="button"
            className="h-7 px-2 rounded-md flex items-center justify-between hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors"
          >
            <div className="flex items-center gap-2 text-[12.5px]">
              <IconFolders size={14} className="text-[#6c6978]" />
              <span>Projects</span>
            </div>
            <span className="text-[9.5px] px-1 rounded bg-[#201f27] text-[#8c8998] border border-[#2a2936]">
              Beta
            </span>
          </button>

          <button
            type="button"
            className="h-7 px-2 rounded-md flex items-center gap-2 hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px]"
          >
            <IconSparkles size={14} className="text-[#6c6978]" />
            <span>Artifacts</span>
          </button>

          <button
            type="button"
            className="h-7 px-2 rounded-md flex items-center gap-2 hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px]"
          >
            <IconClock size={14} className="text-[#6c6978]" />
            <span>Scheduled</span>
          </button>

          <button
            type="button"
            onClick={openMarketplace}
            className={`h-7 px-2 rounded-md flex items-center gap-2 transition-colors text-[12.5px] cursor-pointer ${
              activeSurface === 'marketplace'
                ? 'bg-[#282634] text-[#f0edf5] font-medium'
                : 'hover:bg-[#201f26] hover:text-[#f0edf5] text-[#a09da8]'
            }`}
            title="Customizar Workspace: Plugins, Bridges, Servidores MCP & Skills"
          >
            <IconAdjustmentsHorizontal
              size={14}
              className={activeSurface === 'marketplace' ? 'text-[#818cf8]' : 'text-[#6c6978]'}
            />
            <span>Customize</span>
          </button>
        </div>
      </div>

      {/* Main Scrollable Tree */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-3 scrollbar-none">
        {/* ========================================================================= */}
        {/* SECTION 1: PINNED CONVERSATIONS */}
        {/* ========================================================================= */}
        <div className="flex flex-col gap-0.5">
          <button
            type="button"
            onClick={() => setIsPinnedOpen(!isPinnedOpen)}
            className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[#6e6b78] hover:text-[#a09da8] transition-colors tracking-wide cursor-pointer"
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
                    onClick={(e) => {
                      if (e.altKey) {
                        setSplitSession(session.id);
                      } else {
                        setActiveSession(session.id);
                      }
                    }}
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
                      type="button"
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
        {/* SECTION 2: PROJECTS / WORKSPACES (User Reference Images 1, 2, 3) */}
        {/* ========================================================================= */}
        <div className="flex flex-col gap-0.5 relative">
          {/* Projects Header Row (Image 1: Title + Filter Display Options + FolderPlus) */}
          <div className="flex items-center justify-between px-2 py-1 relative">
            <button
              type="button"
              onClick={() => setIsProjectsOpen(!isProjectsOpen)}
              className="flex items-center gap-1 text-[11px] font-semibold text-[#6e6b78] hover:text-[#a09da8] transition-colors tracking-wide cursor-pointer"
            >
              <span>Projects</span>
              {isProjectsOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
            </button>

            {/* Header Right Action Icons */}
            <div className="flex items-center gap-1 text-[#656372] relative">
              {/* Display Options Filter Icon */}
              <div className="relative" ref={displayOptionsRef}>
                <button
                  type="button"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setDisplayOptionsTop(rect.top);
                    setIsDisplayOptionsOpen(!isDisplayOptionsOpen);
                  }}
                  className="p-1 hover:text-[#ededef] hover:bg-[#201f26] rounded transition-colors cursor-pointer"
                  title="Display Options"
                >
                  <IconAdjustmentsHorizontal size={13} />
                </button>

                {/* Display Options Menu Popover (Anchored Right) */}
                {isDisplayOptionsOpen && (
                  <DisplayOptionsPopover
                    top={displayOptionsTop}
                    onClose={() => setIsDisplayOptionsOpen(false)}
                  />
                )}
              </div>

              {/* Add / Open Project Folder Icon (Image 1: Folder with +) */}
              <button
                type="button"
                onClick={handleOpenFolderDialog}
                className="p-1 hover:text-[#ededef] hover:bg-[#201f26] rounded transition-colors cursor-pointer"
                title="Open or Add Project Folder"
              >
                <IconFolderPlus size={13} />
              </button>
            </div>
          </div>

          {/* Projects List */}
          {isProjectsOpen && (
            <div className="flex flex-col gap-1.5">
              {projects.map((project) => {
                const isGroupOpen = openWorkspaces[project.id] ?? true;
                const projectSessions = filteredSessions.filter(
                  (s) => !s.isPinned && s.workspaceId === project.id
                );

                return (
                  <div key={project.id} className="flex flex-col gap-0.5 relative">
                    {/* Project Header Row on Hover (Images 1 & 2) */}
                    <div
                      onClick={() => {
                        toggleWorkspace(project.id);
                        void updateActiveWorkspace(project);
                      }}
                      className="h-7 px-2 rounded-md flex items-center justify-between text-[#a09da8] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px] font-medium cursor-pointer group"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <IconFolder size={13} className="text-[#787584] shrink-0" />
                        <span className="truncate">{project.name}</span>
                      </div>

                      {/* Action Icons Revealed on Hover: ⋮ and + */}
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        {/* More Options Menu Button (Image 2: ⋮) */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setContextMenuTop(rect.top);
                              setActiveContextMenuProjectId(
                                activeContextMenuProjectId === project.id ? null : project.id
                              );
                            }}
                            className="p-1 text-[#656372] hover:text-[#ededef] rounded hover:bg-[#292736] transition-colors"
                            title="Project options"
                          >
                            <IconDotsVertical size={13} />
                          </button>

                          {/* Context Menu Popover (Anchored Right) */}
                          {activeContextMenuProjectId === project.id && (
                            <ProjectContextMenu
                              project={project}
                              top={contextMenuTop}
                              onClose={() => setActiveContextMenuProjectId(null)}
                            />
                          )}
                        </div>

                        {/* New Chat in this Workspace Button (+) */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            createNewSessionInWorkspace(project.id, project.name);
                          }}
                          className="p-1 text-[#656372] hover:text-[#ededef] rounded hover:bg-[#292736] transition-colors"
                          title="New chat in this workspace"
                        >
                          <IconPlus size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Sessions inside this Project */}
                    {isGroupOpen && (
                      <div className="flex flex-col gap-0.5 ml-2.5 pl-2 border-l border-[#23222a]">
                        {projectSessions.length === 0 ? (
                          <div className="px-2 py-1 text-[11px] text-[#555260] italic">
                            No chats yet
                          </div>
                        ) : (
                          projectSessions.map((session) => {
                            const isActive = session.id === activeSessionId;
                            return (
                              <div
                                key={session.id}
                                onClick={(e) => {
                                  if (e.altKey) {
                                    setSplitSession(session.id);
                                  } else {
                                    setActiveSession(session.id);
                                    void updateActiveWorkspace(project);
                                  }
                                }}
                                className={`h-6.5 px-2 rounded-md flex items-center justify-between transition-colors text-[12px] cursor-pointer group ${
                                  isActive
                                    ? 'bg-[#2a2835] text-[#ededef] font-medium'
                                    : 'text-[#8c8998] hover:bg-[#201f26] hover:text-[#ededef]'
                                }`}
                              >
                                <span className="truncate pr-1">{session.title}</span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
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
                          })
                        )}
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
            type="button"
            onClick={() => setIsDirectOpen(!isDirectOpen)}
            className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[#6e6b78] hover:text-[#a09da8] transition-colors tracking-wide cursor-pointer"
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
                    onClick={(e) => {
                      if (e.altKey) {
                        setSplitSession(session.id);
                      } else {
                        setActiveSession(session.id);
                      }
                    }}
                    className={`h-7 px-2 rounded-md flex items-center justify-between text-left transition-colors cursor-pointer group ${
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
                      type="button"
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

      {/* Bottom Profile Row */}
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
          type="button"
          className="p-1.5 text-[#787584] hover:text-[#f0edf5] hover:bg-[#201f26] rounded-md transition-colors"
          title="Settings"
        >
          <IconSettings size={15} />
        </button>
      </div>
    </aside>
  );
};
