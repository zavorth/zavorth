import React from 'react';
import {
  IconPlus,
  IconMessageDots,
  IconLayoutGrid,
  IconUsersGroup,
  IconSearch,
  IconShieldCheck,
  IconSettings,
} from '@tabler/icons-react';
import { ZavorthMascot, type MascotMood } from '../mascot/ZavorthMascot';
import type { NavigationRailView } from '../../application/state/useCockpitNavigationStore';

interface SovereignControlRailProps {
  readonly activeView: NavigationRailView;
  readonly onSelectView: (view: NavigationRailView) => void;
  readonly onNewSession: () => void;
  readonly onOpenPalette: () => void;
  readonly pendingApprovalsCount: number;
  readonly isStreaming: boolean;
}

export const SovereignControlRail: React.FC<SovereignControlRailProps> = ({
  activeView,
  onSelectView,
  onNewSession,
  onOpenPalette,
  pendingApprovalsCount,
  isStreaming,
}) => {
  const mascotMood: MascotMood = isStreaming
    ? 'streaming'
    : pendingApprovalsCount > 0
    ? 'approval_needed'
    : 'idle';

  return (
    <aside
      aria-label="Sovereign Control Rail"
      className="w-[52px] min-w-[52px] h-full bg-[#07090e] border-r border-white/6 flex flex-col items-center py-3 select-none z-30 transition-colors"
    >
      {/* 1. Mascot Brand Header */}
      <div className="mb-4">
        <ZavorthMascot mood={mascotMood} size={34} onClick={() => onSelectView('chat')} />
      </div>

      {/* 2. New Session Action Button */}
      <button
        type="button"
        onClick={onNewSession}
        title="Start New Sovereign Mission"
        className="w-9 h-9 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 shadow-[0_0_12px_rgba(16,185,129,0.15)] mb-4"
      >
        <IconPlus size={20} stroke={2.2} />
      </button>

      {/* 3. Primary Navigation Group */}
      <nav className="flex-1 flex flex-col items-center gap-2 w-full">
        {/* Chat Stream Viewport */}
        <button
          type="button"
          onClick={() => onSelectView('chat')}
          title="Mission Turn Stream"
          className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-150 ${
            activeView === 'chat'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.25)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
          }`}
        >
          {activeView === 'chat' && (
            <span className="absolute -left-[6px] top-2 bottom-2 w-1 bg-emerald-400 rounded-r shadow-[0_0_8px_#10b981]" />
          )}
          <IconMessageDots size={21} stroke={1.8} />
        </button>

        {/* Hubs Grid */}
        <button
          type="button"
          onClick={() => onSelectView('hubs')}
          title="Operations Hubs Catalog"
          className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-150 ${
            activeView === 'hubs'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.25)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
          }`}
        >
          {activeView === 'hubs' && (
            <span className="absolute -left-[6px] top-2 bottom-2 w-1 bg-emerald-400 rounded-r shadow-[0_0_8px_#10b981]" />
          )}
          <IconLayoutGrid size={21} stroke={1.8} />
        </button>

        {/* Fleet / Swarm */}
        <button
          type="button"
          onClick={() => onSelectView('fleet')}
          title="Autonomous Agent Fleet"
          className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-150 ${
            activeView === 'fleet'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.25)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
          }`}
        >
          {activeView === 'fleet' && (
            <span className="absolute -left-[6px] top-2 bottom-2 w-1 bg-emerald-400 rounded-r shadow-[0_0_8px_#10b981]" />
          )}
          <IconUsersGroup size={21} stroke={1.8} />
        </button>

        {/* Global Search (Ctrl+K) */}
        <button
          type="button"
          onClick={onOpenPalette}
          title="Search Missions, Hubs & Commands (Ctrl+K)"
          className="relative w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-all duration-150"
        >
          <IconSearch size={20} stroke={1.8} />
        </button>

        {/* Governance / Trust Loop Approvals */}
        <button
          type="button"
          onClick={() => onSelectView('governance')}
          title="Trust Loop Security Approvals"
          className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-150 ${
            activeView === 'governance'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.25)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
          }`}
        >
          {activeView === 'governance' && (
            <span className="absolute -left-[6px] top-2 bottom-2 w-1 bg-emerald-400 rounded-r shadow-[0_0_8px_#10b981]" />
          )}
          <IconShieldCheck size={21} stroke={1.8} />
          {pendingApprovalsCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 bg-amber-500 text-slate-950 text-[10px] font-bold rounded-full flex items-center justify-center shadow-[0_0_8px_rgba(245,158,11,0.8)] animate-pulse">
              {pendingApprovalsCount}
            </span>
          )}
        </button>
      </nav>

      {/* 4. Bottom Utilities Group */}
      <div className="flex flex-col items-center gap-2 pt-2 border-t border-white/6 w-full">
        <button
          type="button"
          onClick={() => onSelectView('settings')}
          title="Cockpit Configuration"
          className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-150 ${
            activeView === 'settings'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
          }`}
        >
          <IconSettings size={20} stroke={1.8} />
        </button>
      </div>
    </aside>
  );
};
