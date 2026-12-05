import React, { useEffect, useMemo } from 'react';
import { IconCheck } from '@tabler/icons-react';
import { useTranslator, type MessageKey } from '@zavorth/ui';

export interface EffortOption {
  readonly id: string;
  readonly labelKey?: MessageKey;
  readonly fallbackLabel: string;
  readonly isHighUsage?: boolean;
}

export interface EffortPopoverProps {
  readonly currentEffort: string;
  readonly supportedEfforts?: readonly string[];
  readonly onSelectEffort: (effort: string) => void;
  readonly onClose: () => void;
}

const DEFAULT_EFFORT_VALUES: readonly string[] = ['low', 'medium', 'high', 'max'];

const CANONICAL_LABEL_KEYS: Readonly<Record<string, MessageKey>> = {
  auto: 'dialog.effort.auto',
  adaptive: 'dialog.effort.auto',
  default: 'dialog.effort.auto',
  none: 'effort.option.off.label',
  off: 'effort.option.off.label',
  low: 'effort.low',
  medium: 'effort.medium',
  standard: 'effort.medium',
  high: 'effort.high',
  max: 'effort.max',
  'ultra-code': 'effort.max',
};

const HIGH_USAGE_VALUES = new Set(['xhigh', 'max', 'ultra', 'ultra-code']);

const ACTIVE_PILL_OFFSETS: readonly string[] = [
  'translate-y-0',
  'translate-y-[36px]',
  'translate-y-[72px]',
  'translate-y-[108px]',
  'translate-y-[144px]',
  'translate-y-[180px]',
  'translate-y-[216px]',
  'translate-y-[252px]',
];

function toDisplayFallback(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  const lower = trimmed.toLowerCase();
  if (lower === 'xhigh') return 'XHigh';
  return trimmed
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function normalizeEffortMatchKey(value: string): string {
  const lower = value.trim().toLowerCase();
  if (lower === 'standard') return 'medium';
  if (lower === 'ultra-code') return 'max';
  if (lower === 'adaptive' || lower === 'auto') return 'default';
  if (lower === 'off') return 'none';
  return lower;
}

export function resolveEffortOptionsForModel(
  supportedEfforts?: readonly string[],
): readonly EffortOption[] {
  const source =
    supportedEfforts && supportedEfforts.length > 0 ? supportedEfforts : DEFAULT_EFFORT_VALUES;
  const seen = new Set<string>();
  const resolved: EffortOption[] = [];

  for (const raw of source) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    resolved.push({
      id: trimmed,
      labelKey: CANONICAL_LABEL_KEYS[key],
      fallbackLabel: toDisplayFallback(trimmed),
      isHighUsage: HIGH_USAGE_VALUES.has(key),
    });
  }

  return resolved.length > 0 ? resolved : resolveEffortOptionsForModel(DEFAULT_EFFORT_VALUES);
}

export function formatEffortLabel(
  effort: string,
  t: (key: MessageKey) => string,
): string {
  const key = CANONICAL_LABEL_KEYS[effort.trim().toLowerCase()];
  return key ? t(key) : toDisplayFallback(effort);
}

export const EFFORT_OPTIONS: readonly EffortOption[] = resolveEffortOptionsForModel();

export const EffortPopover: React.FC<EffortPopoverProps> = ({
  currentEffort,
  supportedEfforts,
  onSelectEffort,
  onClose,
}) => {
  const t = useTranslator();
  const options = useMemo(
    () => resolveEffortOptionsForModel(supportedEfforts),
    [supportedEfforts],
  );
  const currentNorm = normalizeEffortMatchKey(currentEffort);
  const activeIndex = options.findIndex(
    (opt) => normalizeEffortMatchKey(opt.id) === currentNorm,
  );
  const pillOffsetClass =
    activeIndex >= 0 && activeIndex < ACTIVE_PILL_OFFSETS.length
      ? ACTIVE_PILL_OFFSETS[activeIndex]
      : null;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label={t('dialog.effort.title')}
      data-testid="composer-effort-popover"
      className="zv-popover-enter zv-popover-surface w-[224px] bg-zv-raised/95 backdrop-blur-2xl border border-zv-line-subtle rounded-2xl p-1.5 flex flex-col gap-1 select-none"
    >
      <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium tracking-[-0.01em] text-zv-muted">
        {t('dialog.effort.title')}
      </div>

      <div
        role="menu"
        aria-label={t('dialog.effort.title')}
        className="relative flex flex-col gap-0.5 max-h-[280px] overflow-y-auto custom-scrollbar"
      >
        {pillOffsetClass && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 top-0 h-[34px] rounded-xl bg-zv-overlay/90 border border-zv-line/65 shadow-xs transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${pillOffsetClass}`}
          />
        )}

        {options.map((opt, idx) => {
          const isSelected = idx === activeIndex;
          const label = opt.labelKey ? t(opt.labelKey) : opt.fallbackLabel;

          return (
            <button
              key={opt.id}
              type="button"
              role="menuitemradio"
              aria-checked={isSelected}
              onClick={() => {
                onSelectEffort(opt.id);
                onClose();
              }}
              className={`group relative z-10 flex items-center justify-between gap-3 h-[34px] px-2.5 rounded-xl text-[13px] text-left transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.985] cursor-pointer shrink-0 ${
                isSelected
                  ? 'text-zv-primary font-medium'
                  : 'text-zv-secondary hover:bg-zv-hover/45 hover:text-zv-primary font-normal'
              }`}
            >
              <span className="truncate transition-transform duration-150 ease-out group-hover:translate-x-[1px]">
                {label}
              </span>

              <span className="flex items-center gap-2 shrink-0">
                {opt.isHighUsage && (
                  <span
                    data-testid="effort-max-usage-hint"
                    className="text-[11px] font-normal text-zv-muted"
                  >
                    {t('dialog.effort.maxUsageHint')}
                  </span>
                )}
                {isSelected && (
                  <IconCheck
                    size={14}
                    stroke={2.2}
                    className="zv-check-pop text-zv-accent-solid"
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
