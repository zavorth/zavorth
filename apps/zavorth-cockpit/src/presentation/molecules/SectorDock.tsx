import React from 'react';
import {
  IconMessage2,
  IconShieldCheck,
  IconServer2,
  IconBooks,
  IconCpu,
} from '@tabler/icons-react';

export type SectorId = 'inbox' | 'governance' | 'operations' | 'codex' | 'fabric';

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
      id: 'inbox',
      label: 'Inbox',
      icon: <IconMessage2 size={18} />,
    },
    {
      id: 'governance',
      label: 'Trust Loop',
      icon: <IconShieldCheck size={18} />,
      badge: pendingApprovalsCount,
    },
    {
      id: 'operations',
      label: 'Operations',
      icon: <IconServer2 size={18} />,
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
  ];

  return (
    <nav
      className={`glass-panel rounded-2xl p-1.5 flex items-center gap-1 select-none shadow-2xl ${className}`}
      aria-label="Sector Navigation Dock"
    >
      {sectors.map((s) => {
        const isActive = activeSector === s.id;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onSelectSector(s.id)}
            className={`relative flex items-center gap-2 h-9 px-3.5 rounded-xl text-xs font-medium transition-all duration-200 cursor-pointer ${
              isActive
                ? 'bg-white/10 text-white border border-white/10 shadow-xs'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
            }`}
          >
            <span className={isActive ? 'text-emerald-400' : 'text-slate-400'}>
              {s.icon}
            </span>
            <span>{s.label}</span>

            {s.badge !== undefined && s.badge > 0 && (
              <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                {s.badge}
              </span>
            )}

            {isActive && (
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-4 h-0.5 rounded-full bg-emerald-400" />
            )}
          </button>
        );
      })}
    </nav>
  );
};
