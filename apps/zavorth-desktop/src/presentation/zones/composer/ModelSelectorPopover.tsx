import React, { useState } from 'react';
import { IconCheck, IconSearch, IconSparkles, IconServer, IconCpu } from '@tabler/icons-react';

export interface ModelOption {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly contextWindow?: string;
  readonly isReasoning?: boolean;
}

export interface ModelSelectorPopoverProps {
  readonly currentModelId: string;
  readonly onSelectModel: (model: ModelOption) => void;
  readonly onClose: () => void;
}

export const CATALOG_MODELS: readonly ModelOption[] = [
  // Anthropic
  {
    id: 'claude-37-sonnet',
    name: 'Claude 3.7 Sonnet',
    provider: 'Anthropic',
    contextWindow: '200k',
    isReasoning: true,
  },
  {
    id: 'claude-opus-35',
    name: 'Opus 3.5',
    provider: 'Anthropic',
    contextWindow: '200k',
    isReasoning: true,
  },
  {
    id: 'claude-35-haiku',
    name: 'Claude 3.5 Haiku',
    provider: 'Anthropic',
    contextWindow: '200k',
    isReasoning: false,
  },
  // DeepSeek
  {
    id: 'deepseek-v4',
    name: 'DeepSeek-V4.1-Flash',
    provider: 'DeepSeek',
    contextWindow: '128k',
    isReasoning: true,
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek-R1',
    provider: 'DeepSeek',
    contextWindow: '128k',
    isReasoning: true,
  },
  // OpenAI
  {
    id: 'openai-gpt4o',
    name: 'GPT-4o',
    provider: 'OpenAI',
    contextWindow: '128k',
    isReasoning: false,
  },
  {
    id: 'openai-o3-mini',
    name: 'o3-mini',
    provider: 'OpenAI',
    contextWindow: '200k',
    isReasoning: true,
  },
  // Local / Ollama
  {
    id: 'ollama-qwen32b',
    name: 'Qwen 2.5 Coder 32B',
    provider: 'Local / Ollama',
    contextWindow: '32k',
    isReasoning: true,
  },
  {
    id: 'ollama-llama33',
    name: 'Llama 3.3 70B',
    provider: 'Local / Ollama',
    contextWindow: '128k',
    isReasoning: false,
  },
];

export const AVAILABLE_MODELS = CATALOG_MODELS;

export const ModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = ({
  currentModelId,
  onSelectModel,
  onClose,
}) => {
  const [search, setSearch] = useState('');

  const filtered = CATALOG_MODELS.filter((m) => {
    const q = search.toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      m.provider.toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q)
    );
  });

  const providers = Array.from(new Set(filtered.map((m) => m.provider)));

  const getProviderIcon = (provider: string) => {
    if (provider === 'Anthropic' || provider === 'DeepSeek') {
      return <IconSparkles size={11} className="text-[#a1a1aa]" />;
    }
    if (provider === 'Local / Ollama') {
      return <IconCpu size={11} className="text-[#a1a1aa]" />;
    }
    return <IconServer size={11} className="text-[#a1a1aa]" />;
  };

  return (
    <div
      role="dialog"
      aria-label="Model selector"
      className="absolute bottom-full right-0 mb-2 w-[310px] bg-[#16151c] border border-[#272635] rounded-xl shadow-2xl p-1.5 z-50 flex flex-col gap-1 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Search Input */}
      <div className="relative px-2 pt-1 pb-1">
        <IconSearch size={12} className="absolute left-4.5 top-3 text-[#71717a]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search models..."
          className="w-full bg-[#1b1a23] border border-[#262534] rounded-lg pl-7 pr-2.5 py-1 text-[12px] text-[#ededef] placeholder-[#646272] outline-none focus:border-[#388bfd] transition-colors"
          autoFocus
        />
      </div>

      {/* Model List Grouped by Provider */}
      <div className="max-h-[290px] overflow-y-auto flex flex-col gap-2 px-1 py-0.5 custom-scrollbar">
        {providers.length === 0 ? (
          <div className="text-center py-6 text-[11.5px] text-[#71717a]">
            No matching models found
          </div>
        ) : (
          providers.map((prov) => {
            const modelsInProv = filtered.filter((m) => m.provider === prov);
            return (
              <div key={prov} className="flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-semibold text-[#71717a] uppercase tracking-wider">
                  {getProviderIcon(prov)}
                  <span>{prov}</span>
                </div>

                {modelsInProv.map((m) => {
                  const isSelected = currentModelId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectModel(m);
                        onClose();
                      }}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#22212e] text-[#f4f4f5]'
                          : 'text-[#a1a1aa] hover:bg-[#1c1b24] hover:text-[#f4f4f5]'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="font-medium text-[12.5px] text-[#f4f4f5] truncate">
                          {m.name}
                        </span>
                        {m.contextWindow && (
                          <span className="text-[9.5px] font-mono px-1 py-0.2 rounded bg-[#1c1b24] text-[#71717a]">
                            {m.contextWindow}
                          </span>
                        )}
                        {m.isReasoning && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-[#1e2330] text-[#60a5fa] border border-[#25324d]">
                            Thinking
                          </span>
                        )}
                      </div>
                      {isSelected && <IconCheck size={13} className="text-[#388bfd] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-[#22212d] pt-1.5 px-2 pb-0.5 mt-0.5 flex items-center justify-between text-[11px] text-[#71717a]">
        <span>Zavorth AI Gateway</span>
        <button
          onClick={onClose}
          className="text-[#a1a1aa] hover:text-[#f4f4f5] transition-colors cursor-pointer text-[11px]"
        >
          Manage providers…
        </button>
      </div>
    </div>
  );
};
