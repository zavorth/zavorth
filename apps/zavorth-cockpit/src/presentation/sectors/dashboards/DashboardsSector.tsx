import React from 'react';
import {
  IconActivity,
  IconCoins,
  IconCpu,
  IconFolder,
  IconBolt,
  IconChecklist,
  IconArrowUpRight,
} from '@tabler/icons-react';
import type { MissionLedgerStore } from '@application/state/useMissionLedgerStore';
import type { CockpitTelemetryStore } from '@application/state/useCockpitTelemetryStore';
import type { TaskOrchestrationStore } from '@application/state/useTaskOrchestrationStore';

interface DashboardsSectorProps {
  readonly missionStore: MissionLedgerStore;
  readonly telemetryStore: CockpitTelemetryStore;
  readonly taskStore: TaskOrchestrationStore;
  readonly onOpenSession: (id: string) => void;
  readonly onNewSession: () => void;
}

export const DashboardsSector: React.FC<DashboardsSectorProps> = ({
  missionStore,
  telemetryStore,
  taskStore,
  onOpenSession,
  onNewSession,
}) => {
  const { tokenAccounting, nodeHealth } = telemetryStore;
  const sessions = missionStore.directory.sessions;
  const completedTasks = taskStore.items.filter((t) => t.stage === 'completed').length;
  const inProgressTasks = taskStore.items.filter((t) => t.stage === 'in_progress').length;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Top Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-emerald-950/30 via-[#0c1017] to-cyan-950/20 border border-emerald-500/20 relative overflow-hidden">
        <div className="relative z-10">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-2">
            <IconBolt size={14} />
            <span>Sovereign Operations Flight Deck</span>
          </div>
          <h1 className="text-xl font-bold text-slate-100">Zavorth Autonomous Runtime Dashboard</h1>
          <p className="text-sm text-slate-400 max-w-2xl mt-1 leading-relaxed">
            Live telemetry stream connected directly to the Zavorth agent harness. Monitoring token spend, mission turns, human-in-the-loop governance gates, and task orchestration pipelines.
          </p>
        </div>
      </div>

      {/* KPI Stat Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Stat 1: Total Tokens */}
        <div className="p-4 rounded-2xl bg-[#0c1017] border border-white/6 hover:border-emerald-500/30 transition-all">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Cumulative Tokens</span>
            <IconCoins size={18} className="text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-slate-100 font-mono">
            {tokenAccounting.totalTokens.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
            <span className="text-emerald-400 font-semibold font-mono">
              ${tokenAccounting.estimatedSpendUsd.toFixed(4)}
            </span>
            <span>estimated compute spend</span>
          </div>
        </div>

        {/* Stat 2: Throughput Speed */}
        <div className="p-4 rounded-2xl bg-[#0c1017] border border-white/6 hover:border-emerald-500/30 transition-all">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Streaming Rate</span>
            <IconActivity size={18} className="text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-slate-100 font-mono">
            {tokenAccounting.tokensPerSecond} <span className="text-sm font-normal text-slate-400">tok/s</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
            <span className="text-emerald-400 font-mono">{nodeHealth.latencyMs}ms</span>
            <span>harness ping latency</span>
          </div>
        </div>

        {/* Stat 3: Active Missions */}
        <div className="p-4 rounded-2xl bg-[#0c1017] border border-white/6 hover:border-emerald-500/30 transition-all">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Recorded Missions</span>
            <IconFolder size={18} className="text-blue-400" />
          </div>
          <div className="text-2xl font-bold text-slate-100 font-mono">{sessions.length}</div>
          <div className="text-[11px] text-slate-400 mt-1">
            {missionStore.turns.length} turns in active session
          </div>
        </div>

        {/* Stat 4: Task Orchestration */}
        <div className="p-4 rounded-2xl bg-[#0c1017] border border-white/6 hover:border-emerald-500/30 transition-all">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Workboard Progress</span>
            <IconChecklist size={18} className="text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-slate-100 font-mono">
            {completedTasks} / {taskStore.items.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {inProgressTasks} task(s) currently in progress
          </div>
        </div>
      </div>

      {/* Recent Missions Table */}
      <div className="p-5 rounded-2xl bg-[#0c1017] border border-white/6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-slate-100">Active Sovereign Missions</h2>
          <button
            type="button"
            onClick={onNewSession}
            className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
          >
            Launch New Mission
            <IconArrowUpRight size={14} />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/6 text-slate-400">
                <th className="pb-2 font-medium">Mission Title</th>
                <th className="pb-2 font-medium">Model</th>
                <th className="pb-2 font-medium">Turns</th>
                <th className="pb-2 font-medium">Last Active</th>
                <th className="pb-2 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/4 text-slate-300">
              {sessions.slice(0, 5).map((s) => (
                <tr key={s.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-2.5 font-semibold text-slate-200">{s.title}</td>
                  <td className="py-2.5 font-mono text-[11px] text-slate-400">{s.modelId ?? 'gemini-2.5-pro'}</td>
                  <td className="py-2.5 font-mono">{s.turnCount}</td>
                  <td className="py-2.5 text-slate-500 font-mono text-[11px]">
                    {new Date(s.lastActiveAt).toLocaleDateString()} {new Date(s.lastActiveAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenSession(s.id)}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30 transition-colors"
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
