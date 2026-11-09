import React, { useState, useMemo } from 'react';
import { IconCheck, IconSearch, IconChevronRight, IconChevronDown } from '@tabler/icons-react';
import { EffortSlider } from './EffortSlider';

export interface ModelOption {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
}

export interface ModelSelectorPopoverProps {
  readonly currentModelId: string;
  readonly currentEffort: string;
  readonly onSelectModel: (model: ModelOption) => void;
  readonly onSelectEffort: (effort: string) => void;
  readonly onClose: () => void;
}

export const CATALOG_MODELS: readonly ModelOption[] = [
  // Anthropic
  { id: 'claude-37-sonnet', name: 'Claude 3.7 Sonnet', provider: 'Anthropic' },
  { id: 'claude-opus-35', name: 'Opus 3.5', provider: 'Anthropic' },
  { id: 'claude-35-haiku', name: 'Claude 3.5 Haiku', provider: 'Anthropic' },
  // DeepSeek
  { id: 'deepseek-v4', name: 'DeepSeek-V4.1-Flash', provider: 'DeepSeek' },
  { id: 'deepseek-r1', name: 'DeepSeek-R1', provider: 'DeepSeek' },
  // OpenAI
  { id: 'openai-gpt4o', name: 'GPT-4o', provider: 'OpenAI' },
  { id: 'openai-o3-mini', name: 'o3-mini', provider: 'OpenAI' },
  // Local / Ollama
  { id: 'ollama-qwen32b', name: 'Qwen 2.5 Coder 32B', provider: 'Local (Ollama)' },
  { id: 'ollama-llama33', name: 'Llama 3.3 70B', provider: 'Local (Ollama)' },
];

export const AVAILABLE_MODELS = CATALOG_MODELS;

export const ModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = ({
  currentModelId,
  currentEffort,
  onSelectModel,
  onSelectEffort,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isEffortExpanded, setIsEffortExpanded] = useState(false);

  // Intelligent filter matching model names and provider names
  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return CATALOG_MODELS;
    return CATALOG_MODELS.filter(
      (m) => m.name.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  // Group by provider
  const groupedByProvider = useMemo(() => {
    const map = new Map<string, ModelOption[]>();
    for (const model of filteredModels) {
      const list = map.get(model.provider) ?? [];
      list.push(model);
      map.set(model.provider, list);
    }
    return Array.from(map.entries());
  }, [filteredModels]);

  return (
    <div
      role="dialog"
      aria-label="Model and effort selector"
      className="absolute bottom-full right-0 mb-2 w-[260px] bg-[#17161f] border border-[#272635] rounded-xl shadow-2xl p-1 z-50 flex flex-col gap-0.5 text-[11.5px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Compact Search Input with Magnifying Glass */}
      <div className="relative px-1 pt-0.5 pb-1">
        <IconSearch size={12} className="absolute left-3 top-2.5 text-[#716e7e]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search models or providers..."
          className="w-full bg-[#1b1a23] border border-[#252431] focus:border-[#388bfd] rounded-lg pl-7 pr-2 py-1 text-[11px] text-[#ededef] placeholder-[#646272] outline-none transition-colors"
          autoFocus
        />
      </div>

      {/* Compact Model List Grouped by Provider (Clean Names, Zero Subtitles) */}
      <div className="flex flex-col gap-1.5 max-h-[190px] overflow-y-auto custom-scrollbar px-1 py-0.5">
        {groupedByProvider.length === 0 ? (
          <div className="text-center py-4 text-[11px] text-[#716e7e]">
            No matching models
          </div>
        ) : (
          groupedByProvider.map(([providerName, models]) => (
            <div key={providerName} className="flex flex-col gap-0.5">
              {/* Provider Category Header */}
              <div className="px-2 pt-0.5 pb-0.5 text-[9px] font-semibold text-[#656372] uppercase tracking-wider">
                {providerName}
              </div>

              {/* Models in Provider */}
              {models.map((m) => {
                const isSelected = currentModelId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onSelectModel(m);
                      onClose();
                    }}
                    className={`flex items-center justify-between px-2 py-1 rounded-md text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#22212e] text-[#f4f4f5] font-medium'
                        : 'text-[#9e9aa8] hover:bg-[#1c1b24] hover:text-[#f4f4f5]'
                    }`}
                  >
                    <span className="text-[11.5px] tracking-tight">{m.name}</span>
                    {isSelected && <IconCheck size={12} className="text-[#388bfd] shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Thinking Effort Section (Compact Codex Standard) */}
      <div className="border-t border-[#23222e] pt-1 mt-0.5 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => setIsEffortExpanded(!isEffortExpanded)}
          className="flex items-center justify-between px-2 py-1 rounded-md text-left text-[#8c8998] hover:text-[#f4f4f5] hover:bg-[#1c1b24] transition-colors cursor-pointer"
        >
          <span className="font-medium text-[11.5px] text-[#ededef]">Effort</span>
          <div className="flex items-center gap-1 text-[11px] text-[#71717a]">
            <span>{currentEffort}</span>
            {isEffortExpanded ? (
              <IconChevronDown size={11} className="text-[#555260]" />
            ) : (
              <IconChevronRight size={11} className="text-[#555260]" />
            )}
          </div>
        </button>

        {/* Compact Codex Gradient Slider */}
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
