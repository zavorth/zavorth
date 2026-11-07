import React from 'react';
import {
  IconActivity,
  IconShieldCheck,
  IconTerminal2,
  IconClock,
  IconArrowUpRight,
} from '@tabler/icons-react';

export interface SessionTelemetryHovercardData {
  readonly id: string;
  readonly name: string;
  readonly status: 'live' | 'governed' | 'idle' | 'completed';
  readonly latencyMs: number;
  readonly tokensPrompt: number;
  readonly tokensCompletion: number;
  readonly heapMb: number;
  readonly securityScore: number;
  readonly lastThought: string;
  readonly activeTool?: string;
}

export interface SessionTelemetryHovercardProps {
  readonly data: SessionTelemetryHovercardData;
  readonly position: { readonly x: number; readonly y: number };
  readonly isOpen: boolean;
  readonly onOpenConsole?: (sessionId: string) => void;
}

export const SessionTelemetryHovercard: React.FC<SessionTelemetryHovercardProps> = ({
  data,
  position,
  isOpen,
  onOpenConsole,
}) => {
  if (!isOpen) return null;

  const totalTokens = data.tokensPrompt + data.tokensCompletion;

  return (
    <div
      className="session-progress-hovercard p-3.5 space-y-3 z-50 pointer-events-auto border border-white/10 rounded-2xl shadow-2xl bg-[#090c13]/95 backdrop-blur-xl text-xs"
      data-side="right"
      data-open={isOpen ? 'true' : 'false'}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
    >
      {/* Header with ID and Status */}
      <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              data.status === 'live'
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse'
                : data.status === 'governed'
                ? 'bg-blue-400'
                : 'bg-slate-500'
            }`}
          />
          <span className="font-mono text-[11px] font-bold text-white truncate max-w-[180px]">
            {data.id}
          </span>
        </div>
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-mono capitalize ${
            data.status === 'live'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
              : data.status === 'governed'
              ? 'bg-blue-500/15 text-blue-300 border border-blue-500/25'
              : 'bg-white/[0.05] text-slate-400'
          }`}
        >
          {data.status}
        </span>
      </div>

      {/* Title */}
      <div className="text-[11px] font-semibold text-slate-200 line-clamp-1">
        {data.name}
      </div>

      {/* Sparkline & Token Flow */}
      <div className="space-y-1.5 p-2 rounded-xl bg-white/[0.02] border border-white/[0.05]">
        <div className="flex items-center justify-between text-[10px] text-slate-400">
          <span>Token Accounting</span>
          <span className="font-mono text-emerald-400 font-bold">{totalTokens.toLocaleString()} tok</span>
        </div>
        <div className="flex items-center gap-1 h-3">
          <div
            className="h-full bg-emerald-400 rounded-sm"
            style={{ width: `${(data.tokensPrompt / Math.max(totalTokens, 1)) * 100}%` }}
            title={`Prompt: ${data.tokensPrompt}`}
          />
          <div
            className="h-full bg-cyan-400 rounded-sm"
            style={{ width: `${(data.tokensCompletion / Math.max(totalTokens, 1)) * 100}%` }}
            title={`Completion: ${data.tokensCompletion}`}
          />
        </div>
        <div className="flex justify-between text-[9px] font-mono text-slate-400">
          <span>In: {data.tokensPrompt}</span>
          <span>Out: {data.tokensCompletion}</span>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="p-1.5 rounded-lg bg-white/[0.02] border border-white/[0.04]">
          <div className="text-[9px] uppercase tracking-wider text-slate-400 font-mono">Latency</div>
          <div className="font-mono font-bold text-white text-[11px] mt-0.5">{data.latencyMs}ms</div>
        </div>
        <div className="p-1.5 rounded-lg bg-white/[0.02] border border-white/[0.04]">
          <div className="text-[9px] uppercase tracking-wider text-slate-400 font-mono">Heap</div>
          <div className="font-mono font-bold text-white text-[11px] mt-0.5">{data.heapMb}MB</div>
        </div>
        <div className="p-1.5 rounded-lg bg-white/[0.02] border border-white/[0.04]">
          <div className="text-[9px] uppercase tracking-wider text-slate-400 font-mono">Trust</div>
          <div className="font-mono font-bold text-emerald-400 text-[11px] mt-0.5">{data.securityScore}%</div>
        </div>
      </div>

      {/* Latest Thought */}
      <div className="text-[10px] text-slate-400 leading-relaxed pl-2 border-l-2 border-emerald-500/40 italic truncate">
        "{data.lastThought}"
      </div>

      {/* Action CTA */}
      <button
        type="button"
        onClick={() => onOpenConsole?.(data.id)}
        className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-[11px] transition-all cursor-pointer shadow-xs active:scale-98"
      >
        <IconTerminal2 size={13} />
        <span>Open in Live Console</span>
        <IconArrowUpRight size={12} />
      </button>
    </div>
  );
};
