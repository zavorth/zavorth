import React from 'react';
import { IconCheck, IconStar, IconBrain } from '@tabler/icons-react';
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
  { id: 'default', labelKey: 'effort.default' as const, level: 0 },
  { id: 'none', labelKey: 'effort.none' as const, level: 0 },
  { id: 'minimal', labelKey: 'effort.minimal' as const, level: 1 },
  { id: 'low', labelKey: 'effort.low' as const, level: 2 },
  { id: 'medium', labelKey: 'effort.medium' as const, level: 3 },
  { id: 'high', labelKey: 'effort.high' as const, level: 4 },
  { id: 'xhigh', labelKey: 'effort.xhigh' as const, level: 5 },
  { id: 'max', labelKey: 'effort.max' as const, level: 5 },
];

function formatContextLength(length?: number): string {
  if (!length) return '128k context';
  if (length >= 1_000_000) {
    const mi = (length / 1_000_000).toFixed(0);
    return `${mi}M context`;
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
      className="w-[210px] modal-surface border modal-border-subtle rounded-2xl shadow-2xl p-2 z-[70] flex flex-col text-[11.5px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Studio Header */}
      <div className="flex items-center gap-1.5 px-2 py-1 mb-1 text-[11px] font-medium text-zv-primary border-b modal-border-subtle pb-1.5">
        <IconBrain size={13} className="text-zv-accent-solid shrink-0" />
        <span className="truncate">{t('dialog.manage.reasoningBadge')}</span>
      </div>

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
              className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'modal-row-active font-medium text-zv-primary'
                  : 'modal-text-secondary modal-row hover:text-zv-primary'
              }`}
            >
              <span>{t(item.labelKey)}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                {item.level > 0 && (
                  <span className="flex items-center gap-0.5 opacity-40">
                    {Array.from({ length: item.level }).map((_, i) => (
                      <span key={i} className="size-1 rounded-full bg-current" />
                    ))}
                  </span>
                )}
                {isSelected && <IconCheck size={12} className="text-zv-accent-solid shrink-0" />}
              </div>
            </button>
          );
        })}
      </div>

      <div className="h-px modal-border-subtle border-t my-1.5" />

      {/* Favorite Action */}
      <button
        type="button"
        role="menuitem"
        onClick={onToggleFavorite}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left modal-text-secondary modal-row hover:text-zv-primary transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-1.5">
          <IconStar
            size={13}
            className={isFavorite ? 'text-amber-400 fill-amber-400' : 'opacity-70'}
          />
          <span>{isFavorite ? t('dialog.model.unfavorite') : t('dialog.model.favorite')}</span>
        </div>
        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono modal-toggle-off modal-text-muted border modal-border-subtle">
          CTRL F
        </span>
      </button>

      <div className="h-px modal-border-subtle border-t my-1.5" />

      {/* Model Spec & Modalities Footer */}
      <div className="px-2.5 py-1 text-[11px] modal-text-muted leading-tight flex flex-col gap-0.5">
        <div className="font-normal text-zv-primary truncate">
          {model.provider} · {formatContextLength(model.contextLength)}
        </div>
        <div className="truncate text-[10.5px] opacity-75">
          {t('dialog.model.tools')}
        </div>
      </div>
    </div>
  );
};
