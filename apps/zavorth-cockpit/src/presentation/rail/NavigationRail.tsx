import React from 'react';
import { ZavorthMascot } from '../mascot/ZavorthMascot';
import {
  IconGrid4,
  IconChatBubble,
  IconTeam,
  IconSearchLens,
  IconNotificationBell,
} from '../components/CockpitIcons';

export type NavigationRailView = 'chat' | 'pages' | 'fleet' | 'search';

export interface NavigationRailProps {
  readonly activeView: NavigationRailView;
  readonly onSelectView: (view: NavigationRailView) => void;
  readonly onNewSession: () => void;
  readonly isStreaming?: boolean;
}

export const NavigationRail: React.FC<NavigationRailProps> = ({
  activeView,
  onSelectView,
  onNewSession,
  isStreaming = false,
}) => {
  return (
    <aside className="w-[52px] h-full bg-[#0a0d14] border-r border-white/[0.06] flex flex-col items-center py-3 select-none shrink-0 z-30">
      {/* Top: Zavorth Native Green Mascot */}
      <div
        className="w-8 h-8 flex items-center justify-center mb-3 cursor-pointer transition-transform hover:scale-105"
        title="Zavorth Cockpit"
        onClick={() => onSelectView('chat')}
      >
        <ZavorthMascot size={30} mood={isStreaming ? 'thinking' : 'idle'} />
      </div>

      {/* Red Circular New Session Button (Matches Image 1) */}
      <button
        type="button"
        onClick={onNewSession}
        className="w-7 h-7 rounded-full bg-[#d94a4a] hover:bg-[#ff5252] text-white flex items-center justify-center text-base font-bold shadow-sm transition-all duration-150 mb-4 cursor-pointer active:scale-95"
        title="Nova Sessão (+)"
      >
        <span className="leading-none mb-0.5">+</span>
      </button>

      {/* Main Navigation Stack */}
      <div className="flex-1 flex flex-col items-center gap-4 w-full">
        {/* Pages Catalog (4-squares) */}
        <button
          type="button"
          onClick={() => onSelectView('pages')}
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
            activeView === 'pages'
              ? 'text-white bg-white/[0.12] shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
          }`}
          title="Páginas & Hubs"
        >
          <IconGrid4 size={18} stroke={1.7} />
          {activeView === 'pages' && (
            <span className="absolute -left-1 top-2 bottom-2 w-1 bg-emerald-400 rounded-r-full" />
          )}
        </button>

        {/* Chat / Sessions (Active highlighted) */}
        <button
          type="button"
          onClick={() => onSelectView('chat')}
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
            activeView === 'chat'
              ? 'text-white bg-white/[0.12] shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
          }`}
          title="Chat & Sessões"
        >
          <IconChatBubble size={18} stroke={1.8} />
          {activeView === 'chat' && (
            <span className="absolute -left-1 top-2 bottom-2 w-1 bg-emerald-400 rounded-r-full" />
          )}
        </button>

        {/* Agents & Team */}
        <button
          type="button"
          onClick={() => onSelectView('fleet')}
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
            activeView === 'fleet'
              ? 'text-white bg-white/[0.12] shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
          }`}
          title="Frota de Agentes"
        >
          <IconTeam size={18} stroke={1.7} />
          {activeView === 'fleet' && (
            <span className="absolute -left-1 top-2 bottom-2 w-1 bg-emerald-400 rounded-r-full" />
          )}
        </button>

        {/* Global Search / Intent */}
        <button
          type="button"
          onClick={() => onSelectView('search')}
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
            activeView === 'search'
              ? 'text-white bg-white/[0.1] shadow-inner'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
          }`}
          title="Buscar no Workspace (Ctrl+K)"
        >
          <IconSearchLens size={18} stroke={1.7} />
        </button>
      </div>

      {/* Bottom Stack: Notifications & User Avatar */}
      <div className="flex flex-col items-center gap-3 w-full">
        {/* Notification Bell with red badge */}
        <div className="relative cursor-pointer p-1.5 text-slate-400 hover:text-white transition-colors">
          <IconNotificationBell size={17} stroke={1.7} />
          <span className="absolute top-1 right-1 w-3.5 h-3.5 bg-red-500 text-white rounded-full text-[9px] font-bold flex items-center justify-center leading-none">
            1
          </span>
        </div>

        {/* User Profile Pill */}
        <div
          className="w-7 h-7 rounded-full bg-emerald-600/30 text-emerald-400 border border-emerald-500/40 flex items-center justify-center text-xs font-bold cursor-pointer hover:bg-emerald-500/30 transition-all"
          title="Operador / Zavorth Sovereign"
        >
          P
        </div>
      </div>
    </aside>
  );
};
