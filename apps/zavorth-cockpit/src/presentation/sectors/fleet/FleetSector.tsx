import React from 'react';
import { IconUsersGroup, IconCpu, IconShield, IconTerminal, IconFolder, IconClock } from '@tabler/icons-react';
import type { AgentFleetStore } from '@application/state/useAgentFleetStore';
import { ZavorthMascot } from '@presentation/mascot/ZavorthMascot';

interface FleetSectorProps {
  readonly fleetStore: AgentFleetStore;
}

export const FleetSector: React.FC<FleetSectorProps> = ({ fleetStore }) => {
  const { agents } = fleetStore;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/30">
          <IconUsersGroup size={20} />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-100">Autonomous Agent Fleet</h1>
          <p className="text-xs text-slate-400">Active autonomous multi-agent swarm roster and capability boundaries</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {agents.map((agent) => {
          const isExecuting = agent.status === 'executing';

          return (
            <div
              key={agent.agentId}
              className="p-5 rounded-2xl bg-[#0c1017] border border-white/6 hover:border-emerald-500/30 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                      <ZavorthMascot mood={isExecuting ? 'streaming' : 'idle'} size={28} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-100">{agent.name}</h3>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-semibold">
                        {agent.role.replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                      isExecuting
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 animate-pulse'
                        : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
                    }`}
                  >
                    {agent.status}
                  </span>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                  {agent.systemPromptSummary}
                </p>

                {/* Capabilities list */}
                <div className="space-y-1.5 pt-3 border-t border-white/4 text-xs">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <IconCpu size={14} className="text-emerald-400" /> Model Assigned
                    </span>
                    <span className="font-mono text-slate-200 text-[11px]">{agent.assignedModelId}</span>
                  </div>

                  <div className="flex items-center justify-between text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <IconTerminal size={14} className="text-blue-400" /> Shell Execution
                    </span>
                    <span className={agent.capabilities.canExecuteShell ? 'text-emerald-400' : 'text-slate-500'}>
                      {agent.capabilities.canExecuteShell ? 'Permitted' : 'Blocked'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <IconFolder size={14} className="text-amber-400" /> Filesystem Mutation
                    </span>
                    <span className={agent.capabilities.canMutateFilesystem ? 'text-emerald-400' : 'text-slate-500'}>
                      {agent.capabilities.canMutateFilesystem ? 'Permitted' : 'Blocked'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <IconShield size={14} className="text-cyan-400" /> Subagent Spawning
                    </span>
                    <span className={agent.capabilities.canSpawnSubagents ? 'text-emerald-400' : 'text-slate-500'}>
                      {agent.capabilities.canSpawnSubagents ? 'Permitted' : 'Blocked'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-white/4 flex items-center justify-between text-[11px] text-slate-500 font-mono">
                <span className="flex items-center gap-1">
                  <IconClock size={13} />
                  Uptime: {Math.floor(agent.uptimeSeconds / 60)}m
                </span>
                <span>ID: {agent.agentId}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
