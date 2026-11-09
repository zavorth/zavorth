import React, { useState } from 'react';
import { IconCheck, IconChevronRight, IconChevronDown } from '@tabler/icons-react';
import { EffortSlider } from './EffortSlider';

export interface ModelOption {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

export interface ModelSelectorPopoverProps {
  readonly currentModelId: string;
  readonly currentEffort: string;
  readonly onSelectModel: (model: ModelOption) => void;
  readonly onSelectEffort: (effort: string) => void;
  readonly onClose: () => void;
}

export const CATALOG_MODELS: readonly ModelOption[] = [
  {
    id: 'deepseek-v4',
    name: 'DeepSeek-V4.1-Flash',
    description: 'Ultra-fast reasoning for everyday engineering',
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek-R1',
    description: 'Full thinking chain for toughest challenges',
  },
  {
    id: 'claude-37-sonnet',
    name: 'Claude 3.7 Sonnet',
    description: 'Most capable hybrid reasoning model',
  },
  {
    id: 'claude-35-haiku',
    name: 'Claude 3.5 Haiku',
    description: 'Fastest for quick answers and edits',
  },
  {
    id: 'claude-opus-35',
    name: 'Opus 3.5',
    description: 'Deep architectural synthesis and multi-file logic',
  },
  {
    id: 'openai-gpt4o',
    name: 'GPT-4o',
    description: 'Versatile multimodal agent model',
  },
  {
    id: 'ollama-qwen32b',
    name: 'Qwen 2.5 Coder 32B',
    description: 'Local sovereign air-gapped model',
  },
];

export const AVAILABLE_MODELS = CATALOG_MODELS;

export const ModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = ({
  currentModelId,
  currentEffort,
  onSelectModel,
  onSelectEffort,
  onClose,
}) => {
  const [isEffortExpanded, setIsEffortExpanded] = useState(false);

  return (
    <div
      role="dialog"
      aria-label="Select model and effort"
      className="absolute bottom-full right-0 mb-2 w-[310px] bg-[#17161f] border border-[#272635] rounded-xl shadow-2xl p-1.5 z-50 flex flex-col gap-1 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Model List (Claude Desktop Image 2 Clean Typography) */}
      <div className="flex flex-col gap-0.5 max-h-[300px] overflow-y-auto custom-scrollbar p-0.5">
        {CATALOG_MODELS.map((m) => {
          const isSelected = currentModelId === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onSelectModel(m);
                onClose();
              }}
              className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#22212e] text-[#f4f4f5]'
                  : 'text-[#8c8998] hover:bg-[#1c1b24] hover:text-[#f4f4f5]'
              }`}
            >
              <div className="flex flex-col min-w-0 pr-2">
                <span className="font-medium text-[12.5px] text-[#f4f4f5] tracking-tight">
                  {m.name}
                </span>
                <span className="text-[11px] text-[#6e6b7d] leading-tight font-normal truncate mt-0.5">
                  {m.description}
                </span>
              </div>
              {isSelected && <IconCheck size={14} className="text-[#388bfd] shrink-0" />}
            </button>
          );
        })}
      </div>

      {/* Effort Section (Claude Desktop Image 2 & Codex Images 3 & 4) */}
      <div className="border-t border-[#23222e] pt-1 mt-0.5 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => setIsEffortExpanded(!isEffortExpanded)}
          className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[#8c8998] hover:text-[#f4f4f5] hover:bg-[#1c1b24] transition-colors cursor-pointer"
        >
          <span className="font-medium text-[12px] text-[#ededef]">Effort</span>
          <div className="flex items-center gap-1 text-[11.5px] text-[#71717a]">
            <span>{currentEffort}</span>
            {isEffortExpanded ? (
              <IconChevronDown size={13} className="text-[#555260]" />
            ) : (
              <IconChevronRight size={13} className="text-[#555260]" />
            )}
          </div>
        </button>

        {/* Animated Gradient Slider (Codex Images 3 & 4) */}
        {isEffortExpanded && (
          <div className="px-1 pb-1 pt-0.5">
            <EffortSlider
              currentEffort={currentEffort}
              onChangeEffort={(eff) => onSelectEffort(eff)}
              onReset={() => onSelectEffort('High')}
            />
          </div>
        )}
      </div>
    </div>
  );
};
