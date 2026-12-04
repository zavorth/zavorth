import React from 'react';
import { IconCheck, IconBrain } from '@tabler/icons-react';
import { useTranslator, type MessageKey } from '@zavorth/ui';

export interface EffortOption {
  readonly id: string;
  readonly labelKey: MessageKey;
  readonly descriptionKey: MessageKey;
  readonly budgetHint?: string;
  readonly isDefault?: boolean;
}

export interface EffortPopoverProps {
  readonly currentEffort: string;
  readonly onSelectEffort: (effort: string) => void;
  readonly onClose: () => void;
}

export const EFFORT_OPTIONS: readonly EffortOption[] = [
  {
    id: 'Adaptive',
    labelKey: 'effort.option.adaptive.label',
    descriptionKey: 'effort.option.adaptive.description',
    budgetHint: 'Dynamic',
    isDefault: true,
  },
  {
    id: 'Low',
    labelKey: 'effort.option.low.label',
    descriptionKey: 'effort.option.low.description',
    budgetHint: '~1k tok',
  },
  {
    id: 'Medium',
    labelKey: 'effort.option.medium.label',
    descriptionKey: 'effort.option.medium.description',
    budgetHint: '~4k tok',
  },
  {
    id: 'High',
    labelKey: 'effort.option.high.label',
    descriptionKey: 'effort.option.high.description',
    budgetHint: '~16k tok',
  },
  {
    id: 'Max',
    labelKey: 'effort.option.max.label',
    descriptionKey: 'effort.option.max.description',
    budgetHint: '~64k tok',
  },
  {
    id: 'Off',
    labelKey: 'effort.option.off.label',
    descriptionKey: 'effort.option.off.description',
    budgetHint: '0 tok',
  },
];

export function formatEffortLabel(
  effort: string,
  t: (key: MessageKey) => string,
): string {
  const normalized = effort.trim().toLowerCase();
  const matched = EFFORT_OPTIONS.find(
    (opt) =>
      opt.id.toLowerCase() === normalized ||
      (normalized === 'auto' && opt.id === 'Adaptive'),
  );
  return matched ? t(matched.labelKey) : effort;
}

export const EffortPopover: React.FC<EffortPopoverProps> = ({
  currentEffort,
  onSelectEffort,
  onClose,
}) => {
  const t = useTranslator();
  return (
    <div
      role="dialog"
      aria-label={t('effort.popover.dialogLabel')}
      className="absolute bottom-full right-0 mb-2 w-[270px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1.5 z-50 flex flex-col gap-1 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="flex items-center justify-between px-2.5 pt-1.5 pb-1 border-b border-zv-line">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
          <IconBrain size={12} className="text-zv-secondary" />
          <span>{t('effort.popover.thinkingEffortHeading')}</span>
        </div>
        <span className="text-[10px] text-zv-muted font-mono">
          {t('effort.popover.cognitiveBudgetHeading')}
        </span>
      </div>

      <div className="flex flex-col gap-0.5 pt-1">
        {EFFORT_OPTIONS.map((opt) => {
          const isSelected =
            currentEffort.toLowerCase() === opt.id.toLowerCase() ||
            (currentEffort === 'Auto' && opt.id === 'Adaptive');

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                onSelectEffort(opt.id);
                onClose();
              }}
              className={`flex flex-col gap-0.5 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-zv-raised text-zv-primary'
                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-[12px] text-zv-primary">
                    {t(opt.labelKey)}
                  </span>
                  {opt.budgetHint && (
                    <span className="text-[9.5px] font-mono px-1 py-0.2 rounded bg-zv-canvas text-zv-muted">
                      {opt.budgetHint}
                    </span>
                  )}
                </div>
                {isSelected && <IconCheck size={13} className="text-zv-accent shrink-0" />}
              </div>
              <p className="text-[10.5px] text-zv-muted leading-tight font-normal">
                {t(opt.descriptionKey)}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
