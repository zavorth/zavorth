import React from 'react';
import { useStore } from '@nanostores/react';
import {
  IconPlus,
  IconPin,
  IconMessageCircle,
  IconGitBranch,
  IconFolder,
  IconPlug,
  IconSettings,
  IconSparkles,
  IconNotebook,
} from '@tabler/icons-react';
import {
  sessionsStore,
  activeSessionIdStore,
  setActiveSession,
  createNewSession,
} from '@/core/session/SessionBus';
import { Button } from '@/presentation/ui-kit/Button';

export const SidebarRail: React.FC = () => {
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);

  const pinnedSessions = sessions.filter((s) => s.isPinned);
  const recentSessions = sessions.filter((s) => !s.isPinned);

  return (
    <aside className="w-64 h-full bg-[#1c1c1f] border-r border-[#27272a] flex flex-col justify-between text-xs select-none">
      {/* Top: New Session & Quick Navigation */}
      <div className="p-3 border-b border-[#27272a] flex flex-col gap-2">
        <Button
          variant="primary"
          size="sm"
          onClick={() => createNewSession()}
          className="w-full justify-start text-xs font-semibold"
        >
          <IconPlus size={14} className="stroke-[2.5]" />
          <span>New Session</span>
        </Button>

        <div className="flex items-center gap-1 mt-1 text-[#a1a1aa]">
          <button className="flex-1 flex items-center gap-1.5 px-2 py-1.5 rounded hover:bg-[#27272a] hover:text-[#f4f4f5] transition-colors">
            <IconFolder size={14} />
            <span>Files</span>
          </button>
          <button className="flex-1 flex items-center gap-1.5 px-2 py-1.5 rounded hover:bg-[#27272a] hover:text-[#f4f4f5] transition-colors">
            <IconNotebook size={14} />
            <span>Codex</span>
          </button>
          <button className="flex-1 flex items-center gap-1.5 px-2 py-1.5 rounded hover:bg-[#27272a] hover:text-[#f4f4f5] transition-colors">
            <IconPlug size={14} />
            <span>MCPs</span>
          </button>
        </div>
      </div>

      {/* Center: Session Trees & Sub-agents */}
      <div className="flex-1 overflow-y-auto px-2 py-3 flex flex-col gap-4">
        {/* Pinned Section */}
        {pinnedSessions.length > 0 && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold text-[#71717a] uppercase tracking-wider">
              <IconPin size={11} />
              <span>Pinned</span>
            </div>
            {pinnedSessions.map((session) => (
              <div key={session.id} className="flex flex-col">
                <button
                  onClick={() => setActiveSession(session.id)}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded text-left transition-colors ${
                    session.id === activeSessionId
                      ? 'bg-[#27272a] text-[#f4f4f5] font-medium'
                      : 'text-[#a1a1aa] hover:bg-[#202023] hover:text-[#f4f4f5]'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <IconMessageCircle size={14} className="text-[#d97706] shrink-0" />
                    <span className="truncate">{session.title}</span>
                  </div>
                </button>

                {/* Subagents Nested Tree */}
                {session.subagents.map((sub) => (
                  <div
                    key={sub.id}
                    className="ml-5 pl-2.5 border-l border-[#27272a] py-1 flex items-center justify-between text-[11px] text-[#71717a]"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <IconGitBranch size={12} className="text-[#10b981]" />
                      <span className="truncate">{sub.name}</span>
                    </div>
                    <span className="px-1 rounded bg-[#27272a] text-[9px] font-mono text-[#a1a1aa]">
                      wt
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Recent Sessions */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold text-[#71717a] uppercase tracking-wider">
            <span>Sessions</span>
          </div>
          {recentSessions.map((session) => (
            <button
              key={session.id}
              onClick={() => setActiveSession(session.id)}
              className={`flex items-center justify-between px-2.5 py-1.5 rounded text-left transition-colors ${
                session.id === activeSessionId
                  ? 'bg-[#27272a] text-[#f4f4f5] font-medium'
                  : 'text-[#a1a1aa] hover:bg-[#202023] hover:text-[#f4f4f5]'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                <IconMessageCircle size={14} className="text-[#71717a] shrink-0" />
                <span className="truncate">{session.title}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Footer: Agent Engine Status */}
      <div className="p-3 border-t border-[#27272a] flex items-center justify-between text-[#71717a]">
        <div className="flex items-center gap-2 text-[11px]">
          <IconSparkles size={14} className="text-[#d97706]" />
          <span>Zavorth Engine 2.0</span>
        </div>
        <button className="p-1 hover:text-[#f4f4f5] hover:bg-[#27272a] rounded">
          <IconSettings size={14} />
        </button>
      </div>
    </aside>
  );
};
