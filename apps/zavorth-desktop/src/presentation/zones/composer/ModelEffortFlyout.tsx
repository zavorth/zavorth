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

function formatContextLength(length?: number): string {
  if (!length) return '128k context';
  if (length >= 1_000_000) {
    const mi = (length / 1_000_000).toFixed(0);
    return `${mi} mi context`;
  }
  const k = Math.round(length / 1_000);
  return `${k}k context`;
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
      className="w-[190px] modal-surface border modal-border-subtle rounded-xl shadow-xl p-1 z-[70] flex flex-col text-[11.5px] select-none animate-in fade-in zoom-in-95 duration-100"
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
              className={`flex items-center justify-between px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'modal-row-active font-medium'
                  : 'modal-text-secondary modal-row'
              }`}
            >
              <span>{t(item.labelKey)}</span>
              {isSelected && <IconCheck size={12} className="shrink-0" />}
            </button>
          );
        })}
      </div>

      <div className="h-px modal-border-subtle border-t my-1" />

      {/* Favorite Action */}
      <button
        type="button"
        role="menuitem"
        onClick={onToggleFavorite}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-md text-left modal-text-secondary modal-row transition-colors cursor-pointer"
      >
        <span>{isFavorite ? t('dialog.model.unfavorite') : t('dialog.model.favorite')}</span>
        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono modal-toggle-off modal-text-muted border modal-border-subtle">
          CTRL F
        </span>
      </button>

      <div className="h-px modal-border-subtle border-t my-1" />

      {/* Model Spec & Modalities Footer */}
      <div className="px-2.5 py-1.5 text-[11px] modal-text-muted leading-tight flex flex-col gap-0.5">
        <div className="font-normal modal-text-secondary truncate">
          {model.provider} · {formatContextLength(model.contextLength)}
        </div>
        <div className="truncate text-[10.5px] opacity-80">
          {t('dialog.model.tools')}
        </div>
      </div>
    </div>
  );
};
