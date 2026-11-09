import React, { useState } from 'react';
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
  IconGitBranch,
} from '@tabler/icons-react';
import {
  sessionsStore,
  activeSessionIdStore,
  setActiveSession,
  createNewSession,
} from '@/core/session/SessionBus';

export interface SidebarRailProps {
  readonly onToggleCollapse?: () => void;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({ onToggleCollapse }) => {
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const [searchQuery, setSearchQuery] = useState('');
  const [isProjectsOpen, setIsProjectsOpen] = useState(true);
  const [isDevThreadsOpen, setIsDevThreadsOpen] = useState(true);
  const [isPinnedOpen, setIsPinnedOpen] = useState(true);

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
          {/* + New Button (Clean Action Row, Not Highlighted as an Active Tab) */}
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

      {/* Center: Pinned Workspaces & Project Tree (Claude Desktop Exact) */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-3 scrollbar-none">
        {/* Pinned Section */}
        <div className="flex flex-col gap-0.5">
          <button
            onClick={() => setIsPinnedOpen(!isPinnedOpen)}
            className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[#6e6b78] hover:text-[#a09da8] transition-colors tracking-wide"
          >
            <span>Pinned</span>
            {isPinnedOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
          </button>

          {isPinnedOpen && (
            <div className="flex flex-col gap-0.5">
              <div className="h-7 px-2.5 rounded-md flex items-center gap-2 text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px] cursor-pointer">
                <span className="text-[#787584] text-[12px] font-mono">#</span>
                <span className="truncate">Programe.ai Logo Identity</span>
              </div>

              <div className="h-7 px-2.5 rounded-md flex items-center gap-2 text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px] cursor-pointer">
                <IconCode size={13} className="text-[#787584]" />
                <span className="truncate">Brain</span>
              </div>

              <div className="h-7 px-2.5 rounded-md flex items-center gap-2 text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px] cursor-pointer">
                <IconCode size={13} className="text-[#787584]" />
                <span className="truncate">YouTube Manager</span>
              </div>

              <div className="h-7 px-2.5 rounded-md flex items-center gap-2 text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px] cursor-pointer">
                <IconCode size={13} className="text-[#787584]" />
                <span className="truncate">Workshop</span>
              </div>

              <div className="h-7 px-2.5 rounded-md flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px] cursor-pointer">
                <div className="flex items-center gap-2 truncate">
                  <IconCode size={13} className="text-[#787584]" />
                  <span className="truncate">Programe.ai Watcher</span>
                </div>
                <span className="w-1.5 h-1.5 rounded-full bg-[#388bfd] shrink-0" />
              </div>

              {/* Nested Project: QuantBrasil Redesign */}
              <div className="flex flex-col gap-0.5 pt-0.5">
                <button
                  onClick={() => setIsProjectsOpen(!isProjectsOpen)}
                  className="h-7 px-2 rounded-md flex items-center gap-1.5 text-[#a09da8] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12.5px] font-medium"
                >
                  {isProjectsOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
                  <IconCode size={13} className="text-[#787584]" />
                  <span className="truncate">QuantBrasil Redesign</span>
                </button>

                {isProjectsOpen && (
                  <div className="flex flex-col gap-0.5 ml-3 pl-2 border-l border-[#23222a]">
                    <div className="h-6 px-2 rounded flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12px] cursor-pointer">
                      <span className="truncate">ENG-387/388 Renewal pric...</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#388bfd] shrink-0" />
                    </div>

                    <div className="h-6 px-2 rounded flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12px] cursor-pointer">
                      <span className="truncate">ENG-342 Meta Pixel and priv...</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#388bfd] shrink-0" />
                    </div>

                    <div className="h-6 px-2 rounded flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12px] cursor-pointer">
                      <span className="truncate">Upgrade the backend web st...</span>
                    </div>

                    <div className="h-6 px-2 rounded flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12px] cursor-pointer">
                      <span className="truncate">ENG-399/413 Sign-up and o...</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#388bfd] shrink-0" />
                    </div>

                    <div className="h-6 px-2 rounded flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12px] cursor-pointer">
                      <span className="truncate">ENG-412 App redesign</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#388bfd] shrink-0" />
                    </div>

                    {/* Session: ENG-400 Credits */}
                    <button
                      onClick={() => setActiveSession('eng-400')}
                      className={`h-6 px-2 rounded flex items-center justify-between transition-colors text-[12px] cursor-pointer text-left w-full ${
                        activeSessionId === 'eng-400'
                          ? 'bg-[#2a2835] text-[#f0edf5] font-medium'
                          : 'text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5]'
                      }`}
                    >
                      <span className="truncate">ENG-400 Credits</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#e5a93c] shrink-0" />
                    </button>

                    <div className="h-6 px-2 rounded flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12px] cursor-pointer">
                      <span className="truncate">ENG-411/414 Public site and...</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#388bfd] shrink-0" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Dev Threads Section */}
        <div className="flex flex-col gap-0.5">
          <button
            onClick={() => setIsDevThreadsOpen(!isDevThreadsOpen)}
            className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[#6e6b78] hover:text-[#a09da8] transition-colors tracking-wide"
          >
            <span>Dev Threads</span>
            {isDevThreadsOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
          </button>

          {isDevThreadsOpen && (
            <div className="flex flex-col gap-0.5">
              <div className="h-7 px-2.5 rounded-md flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12px] cursor-pointer">
                <span className="truncate">QuantBrasil Dev Thread</span>
                <span className="text-[11px] font-mono text-[#6e6b78] flex items-center gap-1">
                  <IconGitBranch size={11} /> 9
                </span>
              </div>
              <div className="h-7 px-2.5 rounded-md flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12px] cursor-pointer">
                <span className="truncate">YT Central Dev Thread</span>
                <span className="text-[11px] font-mono text-[#6e6b78] flex items-center gap-1">
                  <IconGitBranch size={11} /> 8
                </span>
              </div>
              <div className="h-7 px-2.5 rounded-md flex items-center justify-between text-[#8c8998] hover:bg-[#201f26] hover:text-[#f0edf5] transition-colors text-[12px] cursor-pointer">
                <span className="truncate">Programe.ai Dev Thread</span>
                <span className="text-[11px] font-mono text-[#6e6b78] flex items-center gap-1">
                  <IconGitBranch size={11} /> 2
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Recents Section */}
        <div className="flex flex-col gap-0.5">
          <div className="px-2 py-1 text-[11px] font-semibold text-[#6e6b78] tracking-wide">
            Recents
          </div>
          {sessions
            .filter((session) => session.id !== 'eng-400')
            .map((session) => {
              const isActive = session.id === activeSessionId;
              return (
                <button
                  key={session.id}
                  onClick={() => setActiveSession(session.id)}
                  className={`h-7 px-2.5 rounded-md flex items-center justify-between text-left transition-colors ${
                    isActive
                      ? 'bg-[#262530] text-[#f0edf5] font-medium'
                      : 'text-[#8c8998] hover:bg-[#201f26] hover:text-[#c4c1d0]'
                  }`}
                >
                  <span className="truncate text-[12.5px]">{session.title}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Bottom Profile Row (Claude Desktop Exact) */}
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
