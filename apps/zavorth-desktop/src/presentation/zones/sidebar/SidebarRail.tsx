import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconPlus,
  IconSearch,
  IconPuzzle,
  IconPlug,
  IconClock,
  IconFolder,
  IconSettings,
  IconLayoutSidebar,
  IconAdjustmentsHorizontal,
  IconFolderPlus,
  IconCompass,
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

  const filteredSessions = sessions.filter((s) =>
    s.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <aside className="w-[240px] h-full bg-[#131416] border-r border-[#22242a] flex flex-col justify-between select-none text-[13px] shrink-0">
      {/* Top Header & Search */}
      <div className="p-3 pb-2 flex flex-col gap-3">
        {/* Branding & Window/Sidebar Collapse */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded-md bg-[#22242c] border border-[#2d303a] flex items-center justify-center text-[#ededef] shadow-sm">
              <IconCompass size={13} className="stroke-[2.2]" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-[#ededef] text-[13px] tracking-tight">
                Zavorth
              </span>
              <span className="text-[9.5px] font-mono text-[#8c8e98] px-1 py-0.2 rounded bg-[#1e2026] border border-[#272930]">
                2.0-preview
              </span>
            </div>
          </div>

          <button
            onClick={onToggleCollapse}
            className="p-1 text-[#676974] hover:text-[#ededef] hover:bg-[#1a1b20] rounded transition-colors"
            title="Toggle Sidebar (⌘B)"
          >
            <IconLayoutSidebar size={16} />
          </button>
        </div>

        {/* Search Pill (⌘K) */}
        <div className="h-7 bg-[#1a1b20] border border-[#262830] hover:border-[#353742] rounded-md px-2 flex items-center justify-between text-[#80828e] cursor-pointer transition-colors mt-0.5">
          <div className="flex items-center gap-1.5 w-full">
            <IconSearch size={13} className="shrink-0 text-[#676974]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              className="bg-transparent border-0 outline-none text-[12px] text-[#ededef] placeholder-[#676974] w-full"
            />
          </div>
          <span className="text-[10px] font-mono text-[#575963] px-1 py-0.5 rounded bg-[#22242c] shrink-0">
            ⌘K
          </span>
        </div>

        {/* Global Navigation Rows */}
        <div className="flex flex-col gap-0.5 pt-0.5">
          <button
            onClick={() => createNewSession()}
            className="h-7 px-2 rounded-md flex items-center gap-2 text-[#c4c6d0] hover:bg-[#1a1b20] hover:text-[#ededef] transition-colors font-medium text-[12.5px]"
          >
            <IconPlus size={14} className="text-[#80828e]" />
            <span>New Session</span>
          </button>

          <button className="h-7 px-2 rounded-md flex items-center gap-2 text-[#8c8e98] hover:bg-[#1a1b20] hover:text-[#ededef] transition-colors text-[12.5px]">
            <IconPuzzle size={14} className="text-[#676974]" />
            <span>Plugins</span>
          </button>

          <button className="h-7 px-2 rounded-md flex items-center gap-2 text-[#8c8e98] hover:bg-[#1a1b20] hover:text-[#ededef] transition-colors text-[12.5px]">
            <IconPlug size={14} className="text-[#676974]" />
            <span>Connectors</span>
          </button>

          <button className="h-7 px-2 rounded-md flex items-center gap-2 text-[#8c8e98] hover:bg-[#1a1b20] hover:text-[#ededef] transition-colors text-[12.5px]">
            <IconClock size={14} className="text-[#676974]" />
            <span>Automation tasks</span>
          </button>
        </div>
      </div>

      {/* Center: Workspaces & Session List */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-2">
        <div className="flex items-center justify-between px-2 pt-2 text-[11px] font-medium text-[#676974]">
          <span>Workspaces</span>
          <div className="flex items-center gap-1 opacity-70 hover:opacity-100">
            <button className="p-0.5 hover:text-[#ededef] rounded" title="Workspace options">
              <IconAdjustmentsHorizontal size={13} />
            </button>
            <button className="p-0.5 hover:text-[#ededef] rounded" title="Add workspace">
              <IconFolderPlus size={13} />
            </button>
          </div>
        </div>

        {/* Workspace Root Folder */}
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2 px-2 py-1 text-[#a0a2af] text-[12px] font-medium">
            <IconFolder size={14} className="text-[#80828e]" />
            <span className="truncate">zavorth-workspace</span>
          </div>

          {/* Session Items */}
          <div className="flex flex-col gap-0.5 ml-2 pl-2 border-l border-[#22242a]">
            {filteredSessions.map((session, index) => {
              const isActive = session.id === activeSessionId;
              const timeLabel = index === 0 ? 'now' : index === 1 ? '23h' : '2d';

              return (
                <button
                  key={session.id}
                  onClick={() => setActiveSession(session.id)}
                  className={`h-7 px-2 rounded-md flex items-center justify-between text-left transition-colors group ${
                    isActive
                      ? 'bg-[#252730] text-[#ededef] font-medium'
                      : 'text-[#888b97] hover:bg-[#1a1b20] hover:text-[#c4c6d0]'
                  }`}
                >
                  <span className="truncate text-[12.5px] pr-2">{session.title}</span>
                  <span
                    className={`text-[10.5px] shrink-0 font-mono ${
                      isActive ? 'text-[#80828f]' : 'text-[#555761] group-hover:text-[#70727d]'
                    }`}
                  >
                    {timeLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Secondary Default Workspace */}
        <div className="flex items-center gap-2 px-2 py-1 text-[#676974] hover:text-[#a0a2af] text-[12px] cursor-pointer mt-1">
          <IconFolder size={14} className="text-[#555761]" />
          <span className="truncate">Default workspace</span>
        </div>
      </div>

      {/* Bottom Footer: Settings */}
      <div className="p-3 border-t border-[#22242a] flex items-center justify-between">
        <button className="flex items-center gap-2 text-[#8c8e98] hover:text-[#ededef] transition-colors text-[12.5px]">
          <IconSettings size={15} className="text-[#676974]" />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );
};
