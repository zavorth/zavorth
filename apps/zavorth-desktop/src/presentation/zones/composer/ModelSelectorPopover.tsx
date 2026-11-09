import React from 'react';
import { IconCheck } from '@tabler/icons-react';

export interface ModelOption {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
}

export interface ModelSelectorPopoverProps {
  readonly currentModelId: string;
  readonly currentEffort?: string;
  readonly onSelectModel: (model: ModelOption) => void;
  readonly onSelectEffort?: (effort: string) => void;
  readonly onClose: () => void;
}

export const AVAILABLE_MODELS: readonly ModelOption[] = [
  { id: 'claude-37-sonnet', name: 'Claude 3.7 Sonnet', provider: 'Anthropic' },
  { id: 'claude-opus-35', name: 'Opus 3.5', provider: 'Anthropic' },
  { id: 'claude-35-haiku', name: 'Claude 3.5 Haiku', provider: 'Anthropic' },
  { id: 'deepseek-v4', name: 'DeepSeek-V4.1-Flash', provider: 'DeepSeek' },
  { id: 'ollama-local', name: 'Ollama Qwen-32B', provider: 'Local' },
];

export const EFFORT_LEVELS = ['Low', 'Medium', 'High', 'Max'] as const;

export const ModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = ({
  currentModelId,
  currentEffort = 'High',
  onSelectModel,
  onSelectEffort,
  onClose,
}) => {
  return (
    <div className="absolute bottom-full right-0 mb-2 w-[240px] bg-[#1a1921] border border-[#2c2a38] rounded-xl shadow-2xl p-1 z-50 flex flex-col gap-1 text-[12.5px] select-none animate-in fade-in zoom-in-95 duration-100">
      {/* Model Section */}
      <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold text-[#656372] uppercase tracking-wider">
        Model
      </div>

      <div className="flex flex-col gap-0.5">
        {AVAILABLE_MODELS.map((m) => {
          const isSelected = currentModelId === m.id;
          return (
            <button
              key={m.id}
              onClick={() => {
                onSelectModel(m);
              }}
              className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#272534] text-[#ededef] font-medium'
                  : 'text-[#8c8998] hover:bg-[#201f29] hover:text-[#ededef]'
              }`}
            >
              <span>{m.name}</span>
              {isSelected && <IconCheck size={13} className="text-[#388bfd]" />}
            </button>
          );
        })}
      </div>

      {/* Thinking Effort Customizer Section */}
      <div className="border-t border-[#262432] pt-1.5 px-2.5 pb-1 flex flex-col gap-1.5 mt-0.5">
        <div className="flex items-center justify-between text-[10px] font-semibold text-[#656372] uppercase tracking-wider">
          <span>Effort</span>
          <span className="text-[#a09da8] font-mono lowercase">{currentEffort}</span>
        </div>

        <div className="grid grid-cols-4 gap-1 p-0.5 bg-[#141318] rounded-lg border border-[#23222a]">
          {EFFORT_LEVELS.map((eff) => {
            const isEffortActive = currentEffort.toLowerCase() === eff.toLowerCase();
            return (
              <button
                key={eff}
                onClick={() => {
                  onSelectEffort?.(eff);
                }}
                className={`py-1 text-center rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  isEffortActive
                    ? 'bg-[#2a2838] text-white shadow-sm'
                    : 'text-[#6c6978] hover:text-[#ededef]'
                }`}
              >
                {eff}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
