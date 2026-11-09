import React from 'react';
import { IconCheck, IconCpu, IconSparkles } from '@tabler/icons-react';

export interface ModelOption {
  readonly id: string;
  readonly name: string;
  readonly variant: string;
  readonly description: string;
  readonly provider: string;
}

export interface ModelSelectorPopoverProps {
  readonly currentModelId: string;
  readonly onSelectModel: (model: ModelOption) => void;
  readonly onClose: () => void;
}

export const AVAILABLE_MODELS: readonly ModelOption[] = [
  {
    id: 'deepseek-v4',
    name: 'DeepSeek-V4.1-Flash',
    variant: 'High',
    description: 'Ultra-fast sovereign local/cloud reasoning',
    provider: 'DeepSeek',
  },
  {
    id: 'claude-37-sonnet',
    name: 'Claude 3.7 Sonnet',
    variant: 'High',
    description: 'Hybrid analytical & coding agent engine',
    provider: 'Anthropic',
  },
  {
    id: 'claude-opus-35',
    name: 'Opus 3.5',
    variant: 'Medium Auto',
    description: 'Deep architectural synthesis & multi-file refactoring',
    provider: 'Anthropic',
  },
  {
    id: 'ollama-local',
    name: 'Ollama Qwen-32B',
    variant: 'Local Offline',
    description: 'Zero external egress, air-gapped execution',
    provider: 'Local',
  },
];

export const ModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = ({
  currentModelId,
  onSelectModel,
  onClose,
}) => {
  return (
    <div className="absolute bottom-full right-0 mb-2 w-[320px] bg-[#1d1c24] border border-[#2d2c3a] rounded-2xl shadow-2xl p-2 z-50 flex flex-col gap-1 text-[12.5px] text-[#f0edf5] select-none">
      <div className="px-2.5 pt-1 pb-1 text-[10.5px] font-semibold text-[#6e6b78] uppercase tracking-wider flex items-center justify-between">
        <span>Reasoning Engine</span>
        <IconSparkles size={12} className="text-[#c084fc]" />
      </div>

      <div className="flex flex-col gap-1">
        {AVAILABLE_MODELS.map((model) => {
          const isSelected = currentModelId === model.id;
          return (
            <button
              key={model.id}
              onClick={() => {
                onSelectModel(model);
                onClose();
              }}
              className={`flex items-start justify-between px-2.5 py-2 rounded-xl transition-colors text-left group ${
                isSelected
                  ? 'bg-[#262532] text-[#f0edf5]'
                  : 'hover:bg-[#22212c] text-[#8e8b9a] hover:text-[#dedbe8]'
              }`}
            >
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5">
                  <IconCpu size={13} className={isSelected ? 'text-[#388bfd]' : 'text-[#6c6978]'} />
                  <span className="font-medium text-[#f0edf5] text-[12.5px]">{model.name}</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#201f29] border border-[#2d2c3a] font-mono text-[#a09da8]">
                    {model.variant}
                  </span>
                </div>
                <span className="text-[11px] text-[#6c6978] leading-tight pl-5">
                  {model.description}
                </span>
              </div>

              {isSelected && <IconCheck size={14} className="text-[#388bfd] shrink-0 mt-0.5" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};
