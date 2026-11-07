import React from 'react';
import {
  IconDashboard,
  IconColumns,
  IconUsersGroup,
  IconSparkles,
  IconTerminal2,
  IconBrain,
  IconCpu,
  IconShieldCheck,
  IconSettings,
  IconLayoutSidebarLeftCollapse,
} from '@tabler/icons-react';
import type { CockpitHubId } from '../../application/state/useCockpitNavigationStore';

interface SovereignHubsSidebarProps {
  readonly activeHubId: CockpitHubId;
  readonly isCollapsed: boolean;
  readonly onSelectHub: (hubId: CockpitHubId) => void;
  readonly onToggleCollapse: () => void;
}

interface HubItem {
  readonly id: CockpitHubId;
  readonly label: string;
  readonly icon: React.ReactNode;
  readonly badge?: string;
}

export const SovereignHubsSidebar: React.FC<SovereignHubsSidebarProps> = ({
  activeHubId,
  isCollapsed,
  onSelectHub,
  onToggleCollapse,
}) => {
  if (isCollapsed) return null;

  const hubs: readonly HubItem[] = [
    { id: 'dashboards', label: 'Dashboards', icon: <IconDashboard size={18} /> },
    { id: 'workboard', label: 'Workboard', icon: <IconColumns size={18} />, badge: 'Prism' },
    { id: 'fleet', label: 'Agent Fleet', icon: <IconUsersGroup size={18} /> },
    { id: 'skills', label: 'Skills Workshop', icon: <IconSparkles size={18} /> },
    { id: 'terminal', label: 'Kernel Terminal', icon: <IconTerminal2 size={18} />, badge: 'Live' },
    { id: 'codex', label: 'Epistemic Codex', icon: <IconBrain size={18} /> },
    { id: 'mesh', label: 'Model Mesh', icon: <IconCpu size={18} /> },
    { id: 'governance', label: 'Trust Loop', icon: <IconShieldCheck size={18} /> },
    { id: 'settings', label: 'Settings', icon: <IconSettings size={18} /> },
  ];

  return (
    <aside
      aria-label="Operations Hubs Sidebar"
      className="w-[230px] min-w-[230px] h-full bg-[#0a0d14] border-r border-white/6 flex flex-col z-20 select-none animate-in fade-in duration-150"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-3 border-b border-white/6">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Operations Hubs</span>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse Sidebar"
          className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors"
        >
          <IconLayoutSidebarLeftCollapse size={16} />
        </button>
      </div>

      {/* Hub List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
        {hubs.map((hub) => {
          const isActive = hub.id === activeHubId;
          return (
            <button
              key={hub.id}
              type="button"
              onClick={() => onSelectHub(hub.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all duration-100 ${
                isActive
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                  : 'text-slate-300 hover:bg-white/4 hover:text-slate-100'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className={isActive ? 'text-emerald-400' : 'text-slate-400'}>{hub.icon}</span>
                <span>{hub.label}</span>
              </div>
              {hub.badge && (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-md">
                  {hub.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
};
