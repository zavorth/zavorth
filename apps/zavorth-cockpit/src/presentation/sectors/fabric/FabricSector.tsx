import React, { useState } from 'react';
import { ProviderAggregate } from '@domain/provider/ProviderAggregate';
import { StatusPill } from '../../atoms/StatusPill';
import {
  IconCpu,
  IconCheck,
  IconEye,
  IconBrain,
  IconServer,
  IconActivity,
  IconBolt,
  IconShield,
  IconSparkles,
} from '@tabler/icons-react';

export const FabricSector: React.FC = () => {
  const [providerState, setProviderState] = useState(() => ProviderAggregate.initialize());
  const [routingPolicy, setRoutingPolicy] = useState<'latency' | 'reasoning' | 'local'>('reasoning');

  const activeModelId = providerState.activeModelId;

  const latencyBenchmarks: Record<string, { latencyMs: number; throughputTps: number }> = {
    'claude-3-7-sonnet': { latencyMs: 240, throughputTps: 85 },
    'gemini-2-5-pro': { latencyMs: 190, throughputTps: 110 },
    'gpt-4o': { latencyMs: 280, throughputTps: 78 },
    'deepseek-r1-local': { latencyMs: 65, throughputTps: 45 },
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto p-6 space-y-6 bg-[#07090e]">
      {/* Top Header & Routing Policy Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight">
            AI Model Fabric & Provider Mesh
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Decoupled multi-provider execution matrix with local-first inference failovers.
          </p>
        </div>

        {/* Dynamic Failover Routing Selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400 font-mono">Routing Policy:</span>
          <div className="flex items-center p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs">
            {[
              { id: 'latency' as const, label: 'Fastest Latency', icon: <IconBolt size={12} /> },
              { id: 'reasoning' as const, label: 'Max Reasoning', icon: <IconBrain size={12} /> },
              { id: 'local' as const, label: 'Local Offline', icon: <IconShield size={12} /> },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setRoutingPolicy(p.id)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                  routingPolicy === p.id
                    ? 'bg-emerald-500/20 text-emerald-300 font-bold shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.icon}
                <span>{p.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Model Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {providerState.models.map((model) => {
          const isActive = model.modelId === activeModelId;
          const benchmark = latencyBenchmarks[model.modelId] || { latencyMs: 220, throughputTps: 70 };

          return (
            <div
              key={model.modelId}
              className={`rounded-2xl p-5 border transition-all flex flex-col justify-between shadow-lg ${
                isActive
                  ? 'bg-emerald-500/[0.07] border-emerald-500/40 shadow-[0_0_25px_rgba(52,211,153,0.08)]'
                  : 'glass-panel hover:bg-white/[0.03] border-white/[0.08]'
              }`}
            >
              <div>
                {/* Header Tag */}
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-slate-400">
                    {model.family}
                  </span>
                  {isActive ? (
                    <StatusPill label="Active Primary" tone="emerald" />
                  ) : model.isLocal ? (
                    <StatusPill label="Local Offline" tone="cyan" />
                  ) : (
                    <StatusPill label="Standby" tone="slate" dot={false} />
                  )}
                </div>

                <h3 className="text-sm font-bold text-white tracking-tight">{model.name}</h3>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">{model.modelId}</div>

                {/* Capabilities Pills */}
                <div className="flex items-center gap-2 mt-3 text-[10px] text-slate-300 font-mono flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.06]">
                    {(model.contextWindowTokens / 1000).toFixed(0)}k ctx
                  </span>
                  {model.supportsVision && (
                    <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20 flex items-center gap-1">
                      <IconEye size={11} /> Vision
                    </span>
                  )}
                  {model.supportsReasoningEffort && (
                    <span className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20 flex items-center gap-1">
                      <IconBrain size={11} /> Reasoning
                    </span>
                  )}
                </div>

                {/* Benchmark Gauge */}
                <div className="mt-4 p-3 rounded-xl bg-black/30 border border-white/[0.04] space-y-1.5 font-mono text-[11px]">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Roundtrip TTFT</span>
                    <span className="text-emerald-400 font-bold">{benchmark.latencyMs}ms</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Throughput</span>
                    <span className="text-white">{benchmark.throughputTps} tokens/s</span>
                  </div>
                  <div className="w-full h-1 bg-white/[0.06] rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full bg-emerald-400 rounded-full"
                      style={{ width: `${Math.min((benchmark.throughputTps / 120) * 100, 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Footer Selection Button */}
              <div className="mt-5 pt-3 border-t border-white/[0.06] flex items-center justify-between">
                <span className="text-[10px] text-slate-500 font-mono">
                  {model.isLocal ? 'Zero egress cost' : 'API token governed'}
                </span>

                {isActive ? (
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                    <IconCheck size={14} /> Selected Primary
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setProviderState((prev) => prev.selectModel(model.modelId))}
                    className="px-3 py-1 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-white transition-all cursor-pointer"
                  >
                    Set as Primary
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
