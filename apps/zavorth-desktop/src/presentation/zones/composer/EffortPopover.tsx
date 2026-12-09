import React, { useEffect } from 'react';
import {
  IconAdjustmentsHorizontal,
  IconBrain,
  IconCheck,
  IconCircleOff,
  IconFeather,
  IconFlame,
  IconSparkles,
} from '@tabler/icons-react';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import {
  resolveModelEffortProfile,
  type EffortLevelId,
  type EffortModelHint,
} from '@/core/composer/modelEffortCapabilities';

export interface EffortOption {
  readonly id: EffortLevelId;
  readonly labelKey: MessageKey;
  readonly descriptionKey: MessageKey;
  readonly isDefault?: boolean;
}

export interface EffortPopoverProps {
  readonly currentEffort: string;
  readonly selectedModel?: EffortModelHint | null;
  readonly onSelectEffort: (effort: string) => void;
  readonly onClose: () => void;
}

export const EFFORT_OPTIONS: readonly EffortOption[] = [
  {
    id: 'Adaptive',
    labelKey: 'effort.option.adaptive.label',
    descriptionKey: 'effort.option.adaptive.description',
    isDefault: true,
  },
  {
    id: 'Low',
    labelKey: 'effort.option.low.label',
    descriptionKey: 'effort.option.low.description',
  },
  {
    id: 'Medium',
    labelKey: 'effort.option.medium.label',
    descriptionKey: 'effort.option.medium.description',
  },
  {
    id: 'High',
    labelKey: 'effort.option.high.label',
    descriptionKey: 'effort.option.high.description',
  },
  {
    id: 'Max',
    labelKey: 'effort.option.max.label',
    descriptionKey: 'effort.option.max.description',
  },
  {
    id: 'Off',
    labelKey: 'effort.option.off.label',
    descriptionKey: 'effort.option.off.description',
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
      (normalized === 'auto' && opt.id === 'Adaptive') ||
      (normalized === 'standard' && opt.id === 'Medium') ||
      (normalized === 'ultra-code' && opt.id === 'Max'),
  );
  return matched ? t(matched.labelKey) : effort;
}

function renderEffortIcon(id: EffortLevelId, active: boolean): React.ReactNode {
  const cls = active ? 'text-zv-accent shrink-0' : 'text-zv-muted shrink-0';
  switch (id) {
    case 'Adaptive':
      return <IconSparkles size={13.5} stroke={1.8} className={cls} aria-hidden="true" />;
    case 'Low':
      return <IconFeather size={13.5} stroke={1.8} className={cls} aria-hidden="true" />;
    case 'Medium':
      return <IconAdjustmentsHorizontal size={13.5} stroke={1.8} className={cls} aria-hidden="true" />;
    case 'High':
      return <IconBrain size={13.5} stroke={1.8} className={cls} aria-hidden="true" />;
    case 'Max':
      return <IconFlame size={13.5} stroke={1.8} className={cls} aria-hidden="true" />;
    case 'Off':
      return <IconCircleOff size={13.5} stroke={1.8} className={cls} aria-hidden="true" />;
  }
}

export const EffortPopover: React.FC<EffortPopoverProps> = ({
  currentEffort,
  selectedModel,
  onSelectEffort,
  onClose,
}) => {
  const t = useTranslator();
  const profile = resolveModelEffortProfile(selectedModel);
  const visibleOptions = EFFORT_OPTIONS.filter((opt) => profile.levels.includes(opt.id));

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label={t('effort.popover.dialogLabel')}
      data-testid="effort-popover"
      className="absolute bottom-full right-0 mb-2 w-[212px] bg-zv-overlay/95 backdrop-blur-md border border-zv-line rounded-xl shadow-zv-lg p-1 z-50 flex flex-col gap-0.5 text-[12px] select-none motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-100"
    >
      {visibleOptions.map((opt) => {
        const norm = currentEffort.trim().toLowerCase();
        const isSelected =
          norm === opt.id.toLowerCase() ||
          (norm === 'auto' && opt.id === 'Adaptive') ||
          (norm === 'standard' && opt.id === 'Medium') ||
          (norm === 'ultra-code' && opt.id === 'Max');

        return (
          <button
            key={opt.id}
            type="button"
            title={t(opt.descriptionKey)}
            onClick={() => {
              onSelectEffort(opt.id);
              onClose();
            }}
            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
              isSelected
                ? 'bg-zv-raised text-zv-primary'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {renderEffortIcon(opt.id, isSelected)}
              <span className="font-medium text-[12px] text-zv-primary truncate">
                {t(opt.labelKey)}
              </span>
            </div>
            {isSelected && <IconCheck size={13} stroke={2.2} className="text-zv-accent shrink-0" />}
          </button>
        );
      })}
    </div>
  );
};
