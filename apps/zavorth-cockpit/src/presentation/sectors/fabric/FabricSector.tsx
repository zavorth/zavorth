import React, { useState } from 'react';
import { ProviderAggregate } from '@domain/provider/ProviderAggregate';
import { StatusPill } from '../../atoms/StatusPill';
import { TactileButton } from '../../atoms/TactileButton';
import {
  IconCpu,
  IconCheck,
  IconEye,
  IconBrain,
  IconServer,
} from '@tabler/icons-react';

export const FabricSector: React.FC = () => {
  const [providerState, setProviderState] = useState(() => ProviderAggregate.initialize());

  const activeModelId = providerState.activeModelId;

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto p-6 space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
        <div>
          <h2 className="text-base font-semibold text-white tracking-tight">AI Fabric & Multi-Provider Gateway</h2>
          <p className="text-xs text-slate-400 mt-0.5">Pluggable LLM runtime adapters, local offline inference, and dynamic failovers.</p>
        </div>
      </div>

      {/* Model Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {providerState.models.map((model) => {
          const isActive = model.modelId === activeModelId;
          return (
            <div
              key={model.modelId}
              className={`rounded-xl p-4 border transition-all flex flex-col justify-between ${
                isActive
                  ? 'bg-emerald-500/[0.06] border-emerald-500/40 shadow-xs'
                  : 'glass-panel hover:bg-white/[0.04]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-slate-500">
                    {model.family}
                  </span>
                  {isActive ? (
                    <StatusPill label="Active Primary" tone="emerald" />
                  ) : model.isLocal ? (
                    <StatusPill label="Local Offline" tone="cyan" />
                  ) : (
                    <StatusPill label="Ready" tone="slate" dot={false} />
                  )}
                </div>

                <h3 className="text-sm font-semibold text-white tracking-tight">{model.name}</h3>

                <div className="flex items-center gap-3 mt-3 text-[11px] text-slate-400 font-mono">
                  <span>{(model.contextWindowTokens / 1000).toFixed(0)}k ctx</span>
                  {model.supportsVision && (
                    <span className="flex items-center gap-1 text-slate-300">
                      <IconEye size={12} /> Vision
                    </span>
                  )}
                  {model.supportsReasoningEffort && (
                    <span className="flex items-center gap-1 text-slate-300">
                      <IconBrain size={12} /> Reason
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-white/[0.04] flex items-center justify-between">
                <span className="text-[10px] text-slate-500 font-mono">
                  {model.isLocal ? 'Zero egress cost' : 'Cloud hosted'}
                </span>

                {isActive ? (
                  <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                    <IconCheck size={14} /> Selected
                  </span>
                ) : (
                  <TactileButton
                    variant="secondary"
                    size="sm"
                    onClick={() => setProviderState((prev) => prev.selectModel(model.modelId))}
                  >
                    Select Model
                  </TactileButton>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
