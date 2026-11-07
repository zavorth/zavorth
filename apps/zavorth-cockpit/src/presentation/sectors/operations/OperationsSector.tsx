import React, { useState } from 'react';
import { useTelemetryStore } from '@application/state/useTelemetryStore';
import { StatusPill } from '../../atoms/StatusPill';
import {
  IconServer,
  IconCpu,
  IconCoins,
  IconRefresh,
  IconActivity,
  IconTerminal,
  IconSearch,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
  IconCheck,
} from '@tabler/icons-react';

export interface OperationsSectorProps {
  readonly telemetryStore: ReturnType<typeof useTelemetryStore>;
}

interface LogEntry {
  readonly id: string;
  readonly time: string;
  readonly level: 'info' | 'warn' | 'error' | 'debug';
  readonly module: string;
  readonly message: string;
}

export const OperationsSector: React.FC<OperationsSectorProps> = ({ telemetryStore }) => {
  const { localNode, tokens, refresh } = telemetryStore;
  const [filterQuery, setFilterQuery] = useState('');
  const [selectedLevel, setSelectedLevel] = useState<'all' | 'info' | 'warn' | 'error' | 'debug'>('all');
  const [isPaused, setIsPaused] = useState(false);

  const logs: LogEntry[] = [
    {
      id: 'log-1',
      time: '03:45:12.180',
      level: 'info',
      module: 'ZavorthGatewayHttpAdapter',
      message: 'HTTP & WebSocket channels synchronized with local Node runtime on loopback.',
    },
    {
      id: 'log-2',
      time: '03:45:14.240',
      level: 'debug',
      module: 'ASTSecuritySentinel',
      message: 'Scanned 431 files. Zero DNA leakage detected. Clean architecture contracts validated.',
    },
    {
      id: 'log-3',
      time: '03:45:18.910',
      level: 'info',
      module: 'PrismMorphicBridge',
      message: 'Bi-directional window postMessage bus initialized for zavorth:prism:intent channel.',
    },
    {
      id: 'log-4',
      time: '03:46:02.040',
      level: 'warn',
      module: 'TokenAccountingEngine',
      message: 'Prompt throughput approaching high density burst: 19.4k tokens cached (72% hit ratio).',
    },
    {
      id: 'log-5',
      time: '03:46:25.550',
      level: 'info',
      module: 'TrustLoopKernel',
      message: 'Cryptographic receipt signature minted for authorization lease #zavorth-auth-req-gov-001.',
    },
  ];

  const filteredLogs = logs.filter((log) => {
    const matchesLevel = selectedLevel === 'all' || log.level === selectedLevel;
    const matchesQuery =
      !filterQuery ||
      log.message.toLowerCase().includes(filterQuery.toLowerCase()) ||
      log.module.toLowerCase().includes(filterQuery.toLowerCase());
    return matchesLevel && matchesQuery;
  });

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#07090e]">
      {/* Top Header & Metrics Row */}
      <div className="p-6 border-b border-white/[0.08] bg-[#090b10] shrink-0 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Node Telemetry & Fleet Operations
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Live telemetry, heap allocation, and kernel event streams from the Zavorth runtime.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] text-xs font-semibold text-slate-200 transition-all cursor-pointer"
          >
            <IconRefresh size={14} className="text-emerald-400" />
            Refresh Telemetry
          </button>
        </div>

        {/* 4 Telemetric Gauges */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Node Health */}
          <div className="glass-panel rounded-xl p-4 flex flex-col justify-between border border-white/[0.07]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold text-white">Runtime Node</span>
              <IconServer size={16} className="text-emerald-400" />
            </div>
            <div className="mt-2">
              <div className="text-lg font-bold font-mono text-white tracking-tight">
                {localNode.label}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <StatusPill label={localNode.status} tone="emerald" />
                <span className="text-xs font-mono text-emerald-400 font-bold">
                  {localNode.latencyMs}ms latency
                </span>
              </div>
            </div>
          </div>

          {/* V8 Memory Heap */}
          <div className="glass-panel rounded-xl p-4 flex flex-col justify-between border border-white/[0.07]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold text-white">V8 Heap Allocation</span>
              <IconCpu size={16} className="text-cyan-400" />
            </div>
            <div className="mt-2">
              <div className="text-lg font-bold font-mono text-cyan-300 tracking-tight">
                {localNode.memoryUsageMb} MB / 82 MB
              </div>
              <div className="w-full h-1.5 bg-white/[0.05] rounded-full mt-2 overflow-hidden">
                <div className="h-full bg-cyan-400 rounded-full" style={{ width: '58%' }} />
              </div>
            </div>
          </div>

          {/* Token Accounting & Cache */}
          <div className="glass-panel rounded-xl p-4 flex flex-col justify-between border border-white/[0.07]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold text-white">Token Accounting</span>
              <IconCoins size={16} className="text-amber-400" />
            </div>
            <div className="mt-2">
              <div className="text-lg font-bold font-mono text-amber-300 tracking-tight">
                {(tokens.totalTokens / 1000).toFixed(1)}k
              </div>
              <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between font-mono">
                <span>{tokens.cachedTokens > 0 ? `${tokens.costSavingsPercent}% cached` : '0% cache'}</span>
                <span className="text-emerald-400">${tokens.estimatedCostUsd.toFixed(3)}</span>
              </div>
            </div>
          </div>

          {/* Active Egress Channels */}
          <div className="glass-panel rounded-xl p-4 flex flex-col justify-between border border-white/[0.07]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold text-white">Active Channels</span>
              <IconActivity size={16} className="text-purple-400" />
            </div>
            <div className="mt-2">
              <div className="text-lg font-bold font-mono text-white tracking-tight">
                {localNode.activeChannels.length} Linked
              </div>
              <div className="flex items-center gap-1.5 mt-1">
                {localNode.activeChannels.map((ch) => (
                  <span
                    key={ch}
                    className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20 uppercase"
                  >
                    {ch}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Real-time Logs Console Viewport */}
      <div className="flex-1 flex flex-col min-h-0 p-6 space-y-3">
        {/* Logs Filter Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-white font-mono uppercase tracking-wider">
              Kernel Log Stream
            </span>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          </div>

          <div className="flex items-center gap-2">
            {/* Level Selector Pills */}
            <div className="flex items-center p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs">
              {(['all', 'info', 'warn', 'error', 'debug'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSelectedLevel(lvl)}
                  className={`px-2.5 py-0.5 rounded text-[10px] font-mono uppercase transition-all cursor-pointer ${
                    selectedLevel === lvl
                      ? 'bg-white/10 text-white font-bold shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative">
              <IconSearch size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter logs..."
                className="pl-7 pr-2.5 py-1 text-xs rounded-lg bg-white/[0.03] border border-white/[0.06] text-white placeholder-slate-500 outline-none w-44 focus:border-emerald-500/40"
              />
            </div>

            {/* Pause / Resume Stream */}
            <button
              type="button"
              onClick={() => setIsPaused(!isPaused)}
              className="p-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-slate-400 hover:text-white transition-colors cursor-pointer"
              title={isPaused ? 'Resume stream' : 'Pause stream'}
            >
              {isPaused ? <IconPlayerPlay size={13} className="text-emerald-400" /> : <IconPlayerPause size={13} />}
            </button>
          </div>
        </div>

        {/* Logs Terminal Viewport */}
        <div className="flex-1 rounded-2xl border border-white/[0.08] bg-[#05070a] p-3 font-mono text-xs overflow-y-auto space-y-1 select-text shadow-inner">
          {filteredLogs.map((log) => {
            const isError = log.level === 'error';
            const isWarn = log.level === 'warn';
            const isDebug = log.level === 'debug';

            return (
              <div
                key={log.id}
                className="flex items-start gap-2.5 py-1 px-2 rounded hover:bg-white/[0.02] text-[11px] leading-relaxed"
              >
                <span className="text-slate-500 shrink-0 select-none text-[10px]">{log.time}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[9px] uppercase font-bold shrink-0 ${
                    isError
                      ? 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
                      : isWarn
                      ? 'bg-amber-500/15 text-amber-400 border border-amber-500/25'
                      : isDebug
                      ? 'bg-purple-500/15 text-purple-300 border border-purple-500/25'
                      : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                  }`}
                >
                  {log.level}
                </span>
                <span className="text-slate-400 font-semibold shrink-0">[{log.module}]</span>
                <span className={isError ? 'text-rose-300' : isWarn ? 'text-amber-200' : 'text-slate-200'}>
                  {log.message}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
