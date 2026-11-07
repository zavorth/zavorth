import React from 'react';
import { SessionDirectory } from '../../domain/conversation/SessionDirectory';
import { IconChevronDown, IconChevronRight, IconSparkles } from '@tabler/icons-react';
import { IconSlidersFilter, IconSidebarToggle } from '../components/CockpitIcons';

export interface SessionSidebarProps {
  readonly directory: SessionDirectory;
  readonly activeSessionId: string;
  readonly onSelectSession: (sessionId: string, title?: string) => void;
  readonly onToggleGroup: (groupKey: string) => void;
  readonly isCollapsed?: boolean;
  readonly onToggleCollapse?: () => void;
}

export const SessionSidebar: React.FC<SessionSidebarProps> = ({
  directory,
  activeSessionId,
  onSelectSession,
  onToggleGroup,
  isCollapsed = false,
  onToggleCollapse,
}) => {
  if (isCollapsed) {
    return null;
  }

  return (
    <aside className="w-[230px] h-full bg-[#0d1017] border-r border-white/[0.06] flex flex-col select-none shrink-0 z-20">
      {/* Sidebar Header */}
      <div className="h-12 px-3 border-b border-white/[0.04] flex items-center justify-between">
        <span className="text-[13px] font-semibold text-slate-200 tracking-tight">
          Sessões
        </span>

        <div className="flex items-center gap-1 text-slate-400">
          <button
            type="button"
            className="p-1 rounded hover:bg-white/[0.06] hover:text-slate-200 transition-colors cursor-pointer"
            title="Filtros de sessão"
          >
            <IconSlidersFilter size={15} stroke={1.7} />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1 rounded hover:bg-white/[0.06] hover:text-slate-200 transition-colors cursor-pointer"
            title="Recolher barra lateral"
          >
            <IconSidebarToggle size={15} stroke={1.7} />
          </button>
        </div>
      </div>

      {/* Session Groups Scrollable Area */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-2 space-y-3 custom-scrollbar">
        {directory.groups.map((group) => {
          const isClaudeCode = group.groupKey === 'CLAUDE_CODE';

          return (
            <div key={group.groupKey} className="space-y-1">
              {/* Group Header */}
              <button
                type="button"
                onClick={() => onToggleGroup(group.groupKey)}
                className="w-full flex items-center gap-1.5 px-1 py-1 text-left text-slate-400 hover:text-slate-200 text-[11px] font-bold tracking-wider uppercase transition-colors cursor-pointer"
              >
                {group.isCollapsed ? (
                  <IconChevronRight size={13} stroke={2} />
                ) : (
                  <IconChevronDown size={13} stroke={2} />
                )}
                {isClaudeCode && (
                  <IconSparkles size={12} className="text-amber-400 shrink-0" />
                )}
                <span className="truncate">{group.label}</span>
              </button>

              {/* Group Items */}
              {!group.isCollapsed && (
                <div className="space-y-0.5 pl-1">
                  {group.items.length === 0 ? (
                    <div className="px-2 py-1 text-[11px] text-slate-600 italic">
                      Nenhuma sessão ativa
                    </div>
                  ) : (
                    group.items.map((item) => {
                      const isActive = item.id === activeSessionId;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSelectSession(item.id, item.title)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-all cursor-pointer flex flex-col ${
                            isActive
                              ? 'bg-white/[0.08] text-white shadow-sm ring-1 ring-white/[0.06]'
                              : 'text-slate-300 hover:bg-white/[0.04] hover:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-[12.5px] font-medium truncate leading-tight">
                              {item.title}
                            </span>
                            {item.badge && (
                              <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono">
                                {item.badge}
                              </span>
                            )}
                          </div>
                          {item.subtitle && (
                            <span className="text-[10.5px] text-slate-500 truncate mt-0.5 leading-tight">
                              {item.subtitle}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
