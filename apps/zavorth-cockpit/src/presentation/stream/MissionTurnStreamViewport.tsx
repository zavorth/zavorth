import React, { useRef, useEffect } from 'react';
import {
  IconCpu,
  IconLayoutSidebarLeftExpand,
  IconCoins,
  IconActivity,
} from '@tabler/icons-react';
import { MissionTurnMessageCard } from './MissionTurnMessageCard';
import { ZavorthMascot } from '../mascot/ZavorthMascot';
import type { MissionLedgerStore } from '../../application/state/useMissionLedgerStore';
import type { CockpitTelemetryStore } from '../../application/state/useCockpitTelemetryStore';

interface MissionTurnStreamViewportProps {
  readonly missionStore: MissionLedgerStore;
  readonly telemetryStore: CockpitTelemetryStore;
  readonly isSidebarCollapsed: boolean;
  readonly onToggleSidebar: () => void;
  readonly onApproveAction?: (actionId: string) => void;
  readonly onRejectAction?: (actionId: string) => void;
}

export const MissionTurnStreamViewport: React.FC<MissionTurnStreamViewportProps> = ({
  missionStore,
  telemetryStore,
  isSidebarCollapsed,
  onToggleSidebar,
  onApproveAction,
  onRejectAction,
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom as turns or content stream in
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [missionStore.turns, missionStore.revision]);

  const { title, turns, isStreaming, activeModelId } = missionStore;
  const { tokenAccounting, nodeHealth } = telemetryStore;

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#0a0d14] relative">
      {/* Viewport Header Bar */}
      <header className="h-12 border-b border-white/6 px-4 flex items-center justify-between shrink-0 bg-[#07090e]/60 backdrop-blur z-10">
        <div className="flex items-center gap-3 min-w-0">
          {isSidebarCollapsed && (
            <button
              type="button"
              onClick={onToggleSidebar}
              title="Expand Sessions Sidebar"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-colors"
            >
              <IconLayoutSidebarLeftExpand size={17} />
            </button>
          )}
          <h1 className="text-sm font-semibold text-slate-100 truncate">{title}</h1>
        </div>

        {/* Live Telemetry Badges */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono bg-white/4 px-2 py-1 rounded-lg border border-white/6">
            <IconCpu size={14} className="text-emerald-400" />
            <span className="text-slate-200">{activeModelId}</span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400 font-mono bg-white/4 px-2 py-1 rounded-lg border border-white/6">
            <IconCoins size={14} className="text-amber-400" />
            <span>{tokenAccounting.totalTokens.toLocaleString()} tok</span>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono bg-white/4 px-2 py-1 rounded-lg border border-white/6">
            <IconActivity
              size={14}
              className={nodeHealth.state === 'connected' ? 'text-emerald-400 animate-pulse' : 'text-slate-500'}
            />
            <span className="capitalize">{nodeHealth.state}</span>
          </div>
        </div>
      </header>

      {/* Main Turn Feed */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4 custom-scrollbar">
        {turns.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 select-none">
            <div className="mb-4 p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 shadow-[0_0_30px_rgba(16,185,129,0.1)]">
              <ZavorthMascot mood="idle" size={64} />
            </div>
            <h2 className="text-lg font-bold text-slate-100 mb-1.5">Zavorth Sovereign Flight Deck</h2>
            <p className="text-sm text-slate-400 max-w-md leading-relaxed mb-6">
              Autonomous agent orchestration with Hexagonal DDD layers, real token telemetry, and zero mocks. Dispatch a prompt below to launch.
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Gateway Ready at 127.0.0.1:3000</span>
            </div>
          </div>
        ) : (
          <>
            {turns.map((turn) => (
              <MissionTurnMessageCard
                key={turn.turnId}
                turn={turn}
                onApproveAction={onApproveAction}
                onRejectAction={onRejectAction}
              />
            ))}
            <div ref={bottomRef} className="h-4" />
          </>
        )}
      </div>
    </div>
  );
};
