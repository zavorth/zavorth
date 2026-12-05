import React, { useMemo } from 'react';
import { IconCheck, IconStar } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { ModelOption } from '../../../core/providers/ProvidersBus';
import type { ModelModality } from '../../../core/providers/ProviderContracts';
import { normalizeEffortMatchKey, resolveEffortOptionsForModel } from './EffortPopover';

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

const MODALITY_KEYS: Record<
  ModelModality,
  'modality.text' | 'modality.image' | 'modality.audio' | 'modality.video' | 'modality.tools'
> = {
  text: 'modality.text',
  image: 'modality.image',
  audio: 'modality.audio',
  video: 'modality.video',
  tools: 'modality.tools',
};

function formatContextLength(length?: number): string {
  if (!length) return '128k';
  if (length >= 1_000_000) {
    return `${Number((length / 1_000_000).toFixed(1))}M`;
  }
  return `${Math.round(length / 1_000)}k`;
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
  const effortOptions = useMemo(
    () => resolveEffortOptionsForModel(model.reasoningEfforts),
    [model.reasoningEfforts],
  );
  const currentNorm = normalizeEffortMatchKey(currentEffort);
  const modalities: readonly ModelModality[] =
    model.modalities && model.modalities.length > 0 ? model.modalities : ['text', 'tools'];

  const capabilitiesText = modalities
    .map((mod) => t(MODALITY_KEYS[mod] ?? 'modality.text'))
    .join(' · ');

  const clampedLeft =
    typeof window !== 'undefined' ? Math.max(16, Math.min(left, window.innerWidth - 248)) : left;
  const clampedTop =
    typeof window !== 'undefined' ? Math.max(16, Math.min(top, window.innerHeight - 280)) : Math.max(16, top);

  return (
    <div
      role="dialog"
      aria-label={model.name}
      tabIndex={-1}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        position: 'fixed',
        top: `${clampedTop}px`,
        left: `${clampedLeft}px`,
      }}
      className="zv-popover-enter zv-popover-surface w-[232px] bg-zv-raised/95 backdrop-blur-2xl border border-zv-line-subtle rounded-2xl p-1.5 z-[70] flex flex-col gap-1 text-[12px] select-none"
    >
      {(model.reasoning || (model.reasoningEfforts && model.reasoningEfforts.length > 0)) && (
        <>
          <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium text-zv-muted">
            {t('dialog.effort.title')}
          </div>
          <div role="radiogroup" aria-label={t('dialog.effort.title')} className="flex flex-col gap-0.5 max-h-[220px] overflow-y-auto custom-scrollbar">
            {effortOptions.map((opt) => {
              const isSelected = normalizeEffortMatchKey(opt.id) === currentNorm;
              const label = opt.labelKey ? t(opt.labelKey) : opt.fallbackLabel;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSelectEffort(opt.id)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[12.5px] transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-zv-overlay/90 text-zv-primary font-medium'
                      : 'text-zv-secondary hover:bg-zv-hover/65 hover:text-zv-primary'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {opt.isHighUsage && (
                      <span
                        data-testid="effort-max-usage-hint"
                        className="text-[10.5px] text-zv-muted"
                      >
                        {t('dialog.effort.maxUsageHint')}
                      </span>
                    )}
                    {isSelected && <IconCheck size={13} stroke={2.2} className="text-zv-accent-solid shrink-0" />}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="h-px bg-zv-line/60 my-0.5" />
        </>
      )}

      <div className="flex flex-col gap-1 px-2.5 py-1 text-[11.5px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-zv-muted">{t('dialog.model.context')}</span>
          <span className="font-mono tabular-nums text-zv-primary">
            {formatContextLength(model.contextLength)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-zv-muted shrink-0">{t('dialog.model.supports')}</span>
          <span className="text-zv-secondary truncate">{capabilitiesText}</span>
        </div>
      </div>

      <div className="h-px bg-zv-line/60 my-0.5" />

      <button
        type="button"
        onClick={onToggleFavorite}
        className="flex items-center justify-between w-full px-2.5 py-1.5 rounded-xl text-left text-zv-secondary hover:bg-zv-hover/65 hover:text-zv-primary transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 text-[12px]">
          <IconStar
            size={13}
            className={isFavorite ? 'fill-current text-zv-warning' : 'text-zv-muted'}
          />
          <span>{isFavorite ? t('dialog.model.unfavorite') : t('dialog.model.favorite')}</span>
        </span>
        <span className="text-[10px] font-mono text-zv-muted">Ctrl F</span>
      </button>
    </div>
  );
};
