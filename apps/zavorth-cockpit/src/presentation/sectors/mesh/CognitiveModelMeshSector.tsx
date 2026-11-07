import React from 'react';
import {
  IconCpu,
  IconCheck,
  IconActivity,
  IconLock,
  IconSparkles,
} from '@tabler/icons-react';
import type { CognitiveModelMeshStore } from '@application/state/useCognitiveModelMeshStore';

interface CognitiveModelMeshSectorProps {
  readonly meshStore: CognitiveModelMeshStore;
}

export const CognitiveModelMeshSector: React.FC<CognitiveModelMeshSectorProps> = ({ meshStore }) => {
  const { models, vault, activeModel, fallbackModel, setActiveModel, setFallbackModel } = meshStore;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-xl bg-pink-500/10 text-pink-400 border border-pink-500/30">
          <IconCpu size={20} />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-100">Cognitive Model Mesh & Key Vault</h1>
          <p className="text-xs text-slate-400">Multi-provider model routing matrix, latency probes, and sovereign credentials</p>
        </div>
      </div>

      {/* Provider Connectivity Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {vault.providers.map((p) => (
          <div
            key={p.providerId}
            className="p-4 rounded-2xl bg-[#0c1017] border border-white/6 space-y-2 hover:border-pink-500/30 transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-100 truncate">{p.displayName}</span>
              <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {p.healthStatus}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-white/4">
              <span className="flex items-center gap-1 font-mono">
                <IconActivity size={13} className="text-emerald-400" />
                {p.latencyMs}ms ping
              </span>
              <span className="flex items-center gap-1 text-[11px] text-slate-500">
                <IconLock size={12} />
                Secured
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Models Matrix Table */}
      <div className="p-5 rounded-2xl bg-[#0c1017] border border-white/6 space-y-4">
        <h2 className="text-sm font-bold text-slate-100">Available Cognitive Models</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {models.map((m) => {
            const isPrimary = m.id === activeModel.id;
            const isFallback = m.id === fallbackModel.id;

            return (
              <div
                key={m.id}
                className={`p-4 rounded-xl border transition-all ${
                  isPrimary
                    ? 'bg-emerald-950/20 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.1)]'
                    : isFallback
                    ? 'bg-cyan-950/20 border-cyan-500/40'
                    : 'bg-[#07090e] border-white/6'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">{m.name}</h3>
                    <span className="text-[11px] text-slate-400 font-mono">{m.provider}</span>
                  </div>

                  <div className="flex items-center gap-1">
                    {isPrimary && (
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        Primary
                      </span>
                    )}
                    {isFallback && (
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                        Fallback
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 font-mono my-3 p-2.5 rounded-lg bg-black/40 border border-white/4">
                  <div>Context: {(m.contextWindowTokens / 1000).toLocaleString()}k tok</div>
                  <div>Max Output: {(m.maxOutputTokens / 1000).toLocaleString()}k tok</div>
                  <div>In: ${m.inputPricePerMillion}/M</div>
                  <div>Out: ${m.outputPricePerMillion}/M</div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/4">
                  <div className="flex items-center gap-1.5 text-xs">
                    {m.supportsReasoning && (
                      <span className="flex items-center gap-1 text-emerald-400 text-[10px] font-mono">
                        <IconSparkles size={12} />
                        Reasoning
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isPrimary && (
                      <button
                        type="button"
                        onClick={() => setActiveModel(m.id)}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30 transition-colors"
                      >
                        Set Primary
                      </button>
                    )}
                    {!isFallback && !isPrimary && (
                      <button
                        type="button"
                        onClick={() => setFallbackModel(m.id)}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20 border border-cyan-500/30 transition-colors"
                      >
                        Set Fallback
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
