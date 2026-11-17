import React, { useState, useMemo } from 'react';
import { IconCheck, IconSearch, IconPlus, IconChevronRight, IconChevronDown } from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import { EFFORT_STEPS, EffortSlider } from './EffortSlider';
import { $allAvailableModels, type ModelOption } from '../../../core/providers/ProvidersBus';
import { openSettings } from '@/core/settings/SettingsBus';

export type { ModelOption };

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
  const t = useTranslator();
  const dynamicModels = useStore($allAvailableModels);
  const activeModelPool = dynamicModels.length > 0 ? dynamicModels : CATALOG_MODELS;

  const [searchQuery, setSearchQuery] = useState('');
  const [isEffortExpanded, setIsEffortExpanded] = useState(false);
  // The gateway holds the thinking level; the desktop shows its own wording.
  const effortLabel =
    EFFORT_STEPS.find((step) => step.value === currentEffort)?.label ?? currentEffort;

  // Intelligent filter matching model names and provider names
  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeModelPool;
    return activeModelPool.filter(
      (m) => m.name.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q)
    );
  }, [searchQuery, activeModelPool]);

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
      aria-label={t('composer.model.title')}
      className="absolute bottom-full right-0 mb-2 w-[260px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[11.5px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Compact Search & Add Provider Row */}
      <div className="flex items-center gap-1 px-1 pt-0.5 pb-1">
        <div className="relative flex-1">
          <IconSearch size={12} className="absolute left-2 top-2 text-zv-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('composer.model.search')}
            className="w-full bg-zv-canvas border border-zv-line focus:border-zv-line-accent rounded-lg pl-6 pr-2 py-1 text-[11px] text-zv-primary placeholder-zv-muted outline-none transition-colors"
            autoFocus
          />
        </div>
        <button
          type="button"
          onClick={() => {
            onClose();
            openSettings('providers');
          }}
          className="flex items-center gap-1 px-2 py-1 rounded-lg border border-zv-line hover:border-zv-line-accent text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors shrink-0 text-[10.5px] cursor-pointer"
          title={t('settings.tab.providers')}
          aria-label={t('settings.tab.providers')}
        >
          <IconPlus size={11} />
          <span>{t('action.add')}</span>
        </button>
      </div>

      {/* Compact Model List Grouped by Provider (Clean Names, Zero Subtitles) */}
      <div className="flex flex-col gap-1.5 max-h-[190px] overflow-y-auto custom-scrollbar px-1 py-0.5">
        {groupedByProvider.length === 0 ? (
          <div className="text-center py-4 text-[11px] text-zv-muted">
            {t('composer.model.empty')}</div>
        ) : (
          groupedByProvider.map(([providerName, models]) => (
            <div key={providerName} className="flex flex-col gap-0.5">
              {/* Provider Category Header */}
              <div className="px-2 pt-0.5 pb-0.5 text-[9px] font-semibold text-zv-muted uppercase tracking-wider">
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
                        ? 'bg-zv-raised text-zv-primary font-medium'
                        : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    <span className="text-[11.5px] tracking-tight">{m.name}</span>
                    {isSelected && <IconCheck size={12} className="text-zv-accent shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Thinking effort section */}
      <div className="border-t border-zv-line pt-1 mt-0.5 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => setIsEffortExpanded(!isEffortExpanded)}
          className="flex items-center justify-between px-2 py-1 rounded-md text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <span className="font-medium text-[11.5px] text-zv-primary">{t('effort.selector.label')}</span>
          <div className="flex items-center gap-1 text-[11px] text-zv-muted">
            <span>{effortLabel}</span>
            {isEffortExpanded ? (
              <IconChevronDown size={11} className="text-zv-disabled" />
            ) : (
              <IconChevronRight size={11} className="text-zv-disabled" />
            )}
          </div>
        </button>

        {/* Compact gradient slider */}
        {isEffortExpanded && (
          <div className="px-1 pb-1 pt-0.5">
            <EffortSlider
              currentEffort={currentEffort}
              onChangeEffort={(eff) => onSelectEffort(eff)}
              onReset={() => onSelectEffort('high')}
            />
          </div>
        )}
      </div>

      {/* Subtle Manage Providers Footer */}
      <div className="border-t border-zv-line pt-1 mt-0.5 px-1">
        <button
          type="button"
          onClick={() => {
            onClose();
            openSettings('providers');
          }}
          className="w-full flex items-center justify-center gap-1.5 py-1 text-[10.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded-md transition-colors cursor-pointer"
        >
          <IconPlus size={11} />
          <span>{t('settings.tab.providers')}</span>
        </button>
      </div>
    </div>
  );
};
