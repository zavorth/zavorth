import React from 'react';
import { IconCheck } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { ModelOption } from '../../../core/providers/ProvidersBus';

export interface ModelEffortFlyoutProps {
  readonly model: ModelOption;
  readonly currentEffort: string;
  readonly onSelectEffort: (effort: string) => void;
  readonly isFavorite: boolean;
  readonly onToggleFavorite: () => void;
  readonly top: number;
  readonly left: number;
  readonly onMouseEnter?: () => void;
  readonly onMouseLeave?: () => void;
}

const EFFORT_OPTIONS = [
  { id: 'default', labelKey: 'effort.default' as const },
  { id: 'none', labelKey: 'effort.none' as const },
  { id: 'minimal', labelKey: 'effort.minimal' as const },
  { id: 'low', labelKey: 'effort.low' as const },
  { id: 'medium', labelKey: 'effort.medium' as const },
  { id: 'high', labelKey: 'effort.high' as const },
  { id: 'xhigh', labelKey: 'effort.xhigh' as const },
  { id: 'max', labelKey: 'effort.max' as const },
];

function formatContextLength(tokens?: number): string {
  if (!tokens) return '128k';
  if (tokens >= 1_000_000) {
    const mi = tokens / 1_000_000;
    return `${Number.isInteger(mi) ? mi : mi.toFixed(1)} mi`;
  }
  if (tokens >= 1_000) {
    return `${Math.round(tokens / 1_000)}k`;
  }
  return `${tokens}`;
}

function formatModalities(modalities?: readonly string[]): string {
  if (!modalities || modalities.length === 0) return 'Text, Tools';
  const labels: Record<string, string> = {
    text: 'Text',
    image: 'Image',
    audio: 'Audio',
    video: 'Video',
    tools: 'Tools',
  };
  return modalities.map((m) => labels[m] || m).join(', ');
}

export const ModelEffortFlyout: React.FC<ModelEffortFlyoutProps> = ({
  model,
  currentEffort,
  onSelectEffort,
  isFavorite,
  onToggleFavorite,
  top,
  left,
  onMouseEnter,
  onMouseLeave,
}) => {
  const t = useTranslator();

  return (
    <div
      role="menu"
      tabIndex={-1}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        position: 'fixed',
        top: `${Math.max(16, top)}px`,
        left: `${left}px`,
      }}
      className="w-[190px] bg-[#18181b] border border-white/[0.08] rounded-xl shadow-2xl p-1 z-[70] flex flex-col text-[11.5px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Effort Options List */}
      <div className="flex flex-col gap-0.5">
        {EFFORT_OPTIONS.map((item) => {
          const isSelected = currentEffort.toLowerCase() === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="menuitemradio"
              aria-checked={isSelected}
              onClick={() => onSelectEffort(item.id)}
              className={`flex items-center justify-between px-2.5 py-1 rounded-md text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-white/[0.08] text-zv-primary font-medium'
                  : 'text-zv-secondary hover:bg-white/[0.05] hover:text-zv-primary'
              }`}
            >
              <span>{t(item.labelKey)}</span>
              {isSelected && <IconCheck size={12} className="text-zv-accent shrink-0" />}
            </button>
          );
        })}
      </div>

      <div className="h-px bg-white/[0.06] my-1" />

      {/* Favorite Action */}
      <button
        type="button"
        role="menuitem"
        onClick={onToggleFavorite}
        className="flex items-center justify-between px-2.5 py-1 rounded-md text-left text-zv-secondary hover:bg-white/[0.05] hover:text-zv-primary transition-colors cursor-pointer"
      >
        <span>{isFavorite ? t('dialog.model.unfavorite') : t('dialog.model.favorite')}</span>
        <span className="px-1 py-0.5 rounded text-[9px] font-mono bg-white/[0.06] text-zv-muted border border-white/[0.05]">
          CTRL F
        </span>
      </button>

      <div className="h-px bg-white/[0.06] my-1" />

      {/* Footer Info: Provider, Context, Modalities */}
      <div className="px-2.5 py-1.5 flex flex-col gap-0.5 text-[11px] leading-tight text-zv-muted">
        <span className="font-medium text-zv-secondary truncate">
          {model.provider} · {formatContextLength(model.contextLength)} context
        </span>
        <span className="text-[10px] text-zv-muted/80 truncate">
          {formatModalities(model.modalities)}
        </span>
      </div>
    </div>
  );
};
