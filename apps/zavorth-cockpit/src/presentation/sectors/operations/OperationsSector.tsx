import React, { useState } from 'react';
import { useTelemetryStore } from '@application/state/useTelemetryStore';
import { StatusPill } from '../../atoms/StatusPill';
import { TactileButton } from '../../atoms/TactileButton';
import {
  IconServer,
  IconCpu,
  IconCoins,
  IconRefresh,
  IconActivity,
  IconTerminal,
  IconCheck,
} from '@tabler/icons-react';

export interface OperationsSectorProps {
  readonly telemetryStore: ReturnType<typeof useTelemetryStore>;
}

export const OperationsSector: React.FC<OperationsSectorProps> = ({ telemetryStore }) => {
  const { localNode, remoteNodes, tokens, refresh } = telemetryStore;
  const [filterQuery, setFilterQuery] = useState('');

  const mockLogs = [
    { id: '1', time: '14:02:11', level: 'info', module: 'GatewayEngine', text: 'HTTP & WebSocket channels listening on loopback' },
    { id: '2', time: '14:04:30', level: 'info', module: 'TrustLoop', text: 'Governance policy loaded: strict boundary active' },
    { id: '3', time: '14:05:12', level: 'debug', module: 'CodexIndex', text: 'Scanned 142 workspace source files for epistemic anchors' },
    { id: '4', time: '14:08:44', level: 'info', module: 'Telemetry', text: 'Node heartbeat received (18ms latency)' },
  ];

  const filteredLogs = mockLogs.filter((l) =>
    l.text.toLowerCase().includes(filterQuery.toLowerCase()) ||
    l.module.toLowerCase().includes(filterQuery.toLowerCase()),
  );

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto p-6 space-y-6">
      {/* Top Bar: Refresh + Actions */}
      <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
        <div>
          <h2 className="text-base font-semibold text-white tracking-tight">System Operations & Node Fleet</h2>
          <p className="text-xs text-slate-400 mt-0.5">Real-time telemetric observation of the active Zavorth harness.</p>
        </div>
        <TactileButton variant="secondary" size="sm" onClick={() => void refresh()} icon={<IconRefresh size={14} />}>
          Refresh Telemetry
        </TactileButton>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Node Status */}
        <div className="glass-panel rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Runtime Node</span>
            <IconServer size={16} className="text-emerald-400" />
          </div>
          <div className="mt-2">
            <div className="text-lg font-bold font-mono text-white tracking-tight">{localNode.label}</div>
            <div className="flex items-center gap-2 mt-1">
              <StatusPill label={localNode.status} tone="emerald" />
              <span className="text-xs font-mono text-slate-400">{localNode.latencyMs}ms</span>
            </div>
          </div>
        </div>

        {/* Memory Footprint */}
        <div className="glass-panel rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">RAM Utilization</span>
            <IconCpu size={16} className="text-cyan-400" />
          </div>
          <div className="mt-2">
            <div className="text-lg font-bold font-mono text-white tracking-tight">{localNode.memoryUsageMb} MB</div>
            <div className="text-[11px] text-slate-400 mt-1">Lightweight process isolation</div>
          </div>
        </div>

        {/* Token Accounting */}
        <div className="glass-panel rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Token Volume</span>
            <IconCoins size={16} className="text-amber-400" />
          </div>
          <div className="mt-2">
            <div className="text-lg font-bold font-mono text-white tracking-tight">
              {(tokens.totalTokens / 1000).toFixed(1)}k
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              {tokens.cachedTokens > 0 ? `${tokens.costSavingsPercent}% cached cache hit` : 'Direct turn pass'}
            </div>
          </div>
        </div>

        {/* Cost Efficiency */}
        <div className="glass-panel rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Estimated Cost</span>
            <IconActivity size={16} className="text-emerald-400" />
          </div>
          <div className="mt-2">
            <div className="text-lg font-bold font-mono text-emerald-400 tracking-tight">
              ${tokens.estimatedCostUsd.toFixed(3)}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Aggregated session expense</div>
          </div>
        </div>
      </div>

      {/* Connected Channels & Execution Nodes */}
      <div className="glass-panel rounded-xl p-4">
        <div className="text-xs font-semibold text-slate-200 mb-3 flex items-center justify-between">
          <span>Active Interface Surfaces</span>
          <span className="text-[10px] font-mono text-slate-500">Connected: {localNode.activeChannels.length}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {localNode.activeChannels.map((channel) => (
            <div
              key={channel}
              className="p-3 rounded-lg border border-white/[0.06] bg-white/[0.02] flex items-center justify-between text-xs"
            >
              <span className="font-medium capitalize text-slate-300">{channel} Surface</span>
              <IconCheck size={14} className="text-emerald-400" />
            </div>
          ))}
        </div>
      </div>

      {/* Live Runtime Logs */}
      <div className="glass-panel rounded-xl p-4 flex-1 flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.06] text-xs">
          <div className="flex items-center gap-2">
            <IconTerminal size={16} className="text-slate-400" />
            <span className="font-semibold text-slate-200">Execution Stream Logs</span>
          </div>
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Filter module or log text..."
            className="h-7 px-2.5 rounded-lg border border-white/[0.08] bg-black/40 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none w-48 font-mono"
          />
        </div>

        <div className="mt-3 space-y-1 font-mono text-[11px] overflow-y-auto max-h-64">
          {filteredLogs.map((log) => (
            <div key={log.id} className="p-1.5 rounded hover:bg-white/[0.02] flex items-baseline gap-3 text-slate-400">
              <span className="text-slate-600 select-none">{log.time}</span>
              <span className="text-emerald-400 font-semibold select-none">[{log.module}]</span>
              <span className="text-slate-300">{log.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
