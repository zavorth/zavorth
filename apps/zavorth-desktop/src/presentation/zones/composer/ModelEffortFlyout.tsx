import React from 'react';
import { IconStar } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { ModelOption } from '../../../core/providers/ProvidersBus';
import type { ModelModality } from '../../../core/providers/ProviderContracts';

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

type CanonicalSegment = 'default' | 'low' | 'medium' | 'high' | 'max';

const SEGMENT_TIERS: readonly {
  readonly id: CanonicalSegment;
  readonly labelKey:
    | 'dialog.effort.auto'
    | 'effort.low'
    | 'effort.medium'
    | 'effort.high'
    | 'effort.max';
  readonly descKey:
    | 'dialog.effort.desc.default'
    | 'dialog.effort.desc.low'
    | 'dialog.effort.desc.medium'
    | 'dialog.effort.desc.high'
    | 'dialog.effort.desc.max';
}[] = [
  { id: 'default', labelKey: 'dialog.effort.auto', descKey: 'dialog.effort.desc.default' },
  { id: 'low', labelKey: 'effort.low', descKey: 'dialog.effort.desc.low' },
  { id: 'medium', labelKey: 'effort.medium', descKey: 'dialog.effort.desc.medium' },
  { id: 'high', labelKey: 'effort.high', descKey: 'dialog.effort.desc.high' },
  { id: 'max', labelKey: 'effort.max', descKey: 'dialog.effort.desc.max' },
];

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

function normalizeSegment(effort: string): CanonicalSegment {
  const norm = effort.trim().toLowerCase();
  if (norm === 'low' || norm === 'minimal' || norm === 'none') return 'low';
  if (norm === 'medium' || norm === 'standard') return 'medium';
  if (norm === 'high') return 'high';
  if (norm === 'max' || norm === 'xhigh' || norm === 'ultra-code') return 'max';
  return 'default';
}

function formatContextLength(length?: number): string {
  if (!length) return '128k tokens';
  if (length >= 1_000_000) {
    const millions = Number((length / 1_000_000).toFixed(1));
    return `${millions}M tokens`;
  }
  const k = Math.round(length / 1_000);
  return `${k}k tokens`;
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
  const activeSegment = normalizeSegment(currentEffort);
  const activeTier = SEGMENT_TIERS.find((s) => s.id === activeSegment) ?? SEGMENT_TIERS[3];
  const modalities: readonly ModelModality[] =
    model.modalities && model.modalities.length > 0 ? model.modalities : ['text', 'tools'];

  const capabilitiesText = modalities
    .map((mod) => t(MODALITY_KEYS[mod] ?? 'modality.text'))
    .join(', ');

  return (
    <div
      role="dialog"
      aria-label={model.name}
      tabIndex={-1}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        position: 'fixed',
        top: `${Math.max(16, top)}px`,
        left: `${typeof window !== 'undefined' ? Math.max(16, Math.min(left, window.innerWidth - 276)) : left}px`,
      }}
      className="zv-popover-enter w-[260px] modal-surface border modal-border-subtle rounded-xl shadow-xl p-3 z-[70] flex flex-col gap-2.5 text-[12px] select-none"
    >
      {/* Segmented Effort Control (shown for reasoning-capable models) */}
      {model.reasoning && (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium modal-text-muted">
                {t('dialog.effort.title')}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium modal-text-primary">
                <span>{t(activeTier.labelKey)}</span>
                {activeSegment === 'max' && (
                  <span
                    data-testid="effort-max-usage-hint"
                    className="text-[10px] font-mono text-zv-warning"
                  >
                    {t('dialog.effort.maxUsageHint')}
                  </span>
                )}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label={t('dialog.effort.title')}
              className="grid grid-cols-5 gap-0.5 p-0.5 rounded-lg modal-segmented-track"
            >
              {SEGMENT_TIERS.map((tier) => {
                const isSelected = activeSegment === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onSelectEffort(tier.id)}
                    className={`py-1 px-1 rounded-md text-[10.5px] transition-all cursor-pointer truncate text-center ${
                      isSelected
                        ? 'modal-segmented-thumb font-medium'
                        : 'modal-text-muted hover:modal-text-secondary font-normal'
                    }`}
                  >
                    {t(tier.labelKey)}
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] modal-text-muted leading-snug">
              {t(activeTier.descKey)}
            </p>
          </div>

          <div className="h-px modal-border-subtle border-t" />
        </>
      )}

      {/* Real Model Specifications (Context Window + Modalities from ProvidersBus) */}
      <div className="flex flex-col gap-1.5 text-[11.5px]">
        <div className="flex items-center justify-between gap-2">
          <span className="modal-text-muted">{t('dialog.model.context')}</span>
          <span className="modal-text-primary font-normal">
            {formatContextLength(model.contextLength)}
          </span>
        </div>
        <div className="flex items-start justify-between gap-3">
          <span className="modal-text-muted shrink-0">{t('dialog.model.supports')}</span>
          <span className="modal-text-primary font-normal text-right leading-snug">
            {capabilitiesText}
          </span>
        </div>
      </div>

      <div className="h-px modal-border-subtle border-t" />

      {/* Minimal Favorite Action */}
      <button
        type="button"
        onClick={onToggleFavorite}
        className="flex items-center justify-between w-full px-2 py-1.5 -mx-0.5 rounded-lg text-left modal-text-secondary modal-row hover:modal-text-primary transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 text-[11.5px]">
          <IconStar
            size={13}
            className={isFavorite ? 'fill-current modal-text-primary' : 'opacity-70'}
          />
          <span>{isFavorite ? t('dialog.model.unfavorite') : t('dialog.model.favorite')}</span>
        </span>
        <span className="text-[10px] font-mono modal-text-muted">
          Ctrl F
        </span>
      </button>
    </div>
  );
};
