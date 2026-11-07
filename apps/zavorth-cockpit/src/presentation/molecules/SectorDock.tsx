import React from 'react';
import {
  IconDashboard,
  IconMessage2,
  IconLayoutBoard,
  IconShieldCheck,
  IconServer2,
  IconBooks,
  IconCpu,
} from '@tabler/icons-react';

export type SectorId =
  | 'dashboards'
  | 'inbox'
  | 'workboard'
  | 'governance'
  | 'codex'
  | 'fabric'
  | 'operations';

export interface SectorDockProps {
  readonly activeSector: SectorId;
  readonly onSelectSector: (sector: SectorId) => void;
  readonly pendingApprovalsCount?: number;
  readonly className?: string;
}

export const SectorDock: React.FC<SectorDockProps> = ({
  activeSector,
  onSelectSector,
  pendingApprovalsCount = 0,
  className = '',
}) => {
  const sectors: Array<{
    id: SectorId;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'dashboards',
      label: 'Dashboards',
      icon: <IconDashboard size={18} />,
    },
    {
      id: 'inbox',
      label: 'Console',
      icon: <IconMessage2 size={18} />,
    },
    {
      id: 'workboard',
      label: 'Workboard',
      icon: <IconLayoutBoard size={18} />,
    },
    {
      id: 'governance',
      label: 'Trust Loop',
      icon: <IconShieldCheck size={18} />,
      badge: pendingApprovalsCount,
    },
    {
      id: 'codex',
      label: 'Codex',
      icon: <IconBooks size={18} />,
    },
    {
      id: 'fabric',
      label: 'Fabric',
      icon: <IconCpu size={18} />,
    },
    {
      id: 'operations',
      label: 'Operations',
      icon: <IconServer2 size={18} />,
    },
  ];

  return (
    <nav
      className={`glass-panel p-1.5 rounded-2xl flex items-center gap-1 shadow-2xl border border-white/10 ${className}`}
      aria-label="Sector Navigation Dock"
    >
      {sectors.map((s) => {
        const isActive = activeSector === s.id;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelectSector(s.id)}
            className={`relative flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer ${
              isActive
                ? 'bg-emerald-500/15 text-emerald-300 font-semibold border border-emerald-500/30 shadow-xs'
                : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
            }`}
          >
            {s.icon}
            <span>{s.label}</span>

            {typeof s.badge === 'number' && s.badge > 0 && (
              <span className="flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-amber-500 text-black shadow-xs">
                {s.badge}
              </span>
            )}

            {isActive && (
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-4 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
            )}
          </button>
        );
      })}
    </nav>
  );
};
