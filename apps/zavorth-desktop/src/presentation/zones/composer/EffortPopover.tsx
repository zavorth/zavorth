import React from 'react';
import { IconCheck, IconBrain } from '@tabler/icons-react';

export interface EffortOption {
  readonly id: string;
  readonly label: string;
  readonly description: string;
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
    label: 'Adaptive (Auto)',
    description: 'Dynamic reasoning depth adjusted automatically by model confidence.',
    budgetHint: 'Dynamic',
    isDefault: true,
  },
  {
    id: 'Low',
    label: 'Low',
    description: 'Quick sanity checks and minor edits. Minimal token latency.',
    budgetHint: '~1k tok',
  },
  {
    id: 'Medium',
    label: 'Medium',
    description: 'Balanced multi-step reasoning for everyday engineering tasks.',
    budgetHint: '~4k tok',
  },
  {
    id: 'High',
    label: 'High',
    description: 'Deep architectural verification, complex refactoring, and edge cases.',
    budgetHint: '~16k tok',
  },
  {
    id: 'Max',
    label: 'Max',
    description: 'Exhaustive reasoning chain for hardest bugs and full-system design.',
    budgetHint: '~64k tok',
  },
  {
    id: 'Off',
    label: 'Off',
    description: 'Disable reasoning chain. Immediate output generation.',
    budgetHint: '0 tok',
  },
];

export const EffortPopover: React.FC<EffortPopoverProps> = ({
  currentEffort,
  onSelectEffort,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-label="Reasoning effort"
      className="absolute bottom-full right-0 mb-2 w-[270px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1.5 z-50 flex flex-col gap-1 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="flex items-center justify-between px-2.5 pt-1.5 pb-1 border-b border-zv-line">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
          <IconBrain size={12} className="text-zv-secondary" />
          <span>Thinking Effort</span>
        </div>
        <span className="text-[10px] text-zv-muted font-mono">Cognitive Budget</span>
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
                  <span className="font-medium text-[12px] text-zv-primary">{opt.label}</span>
                  {opt.budgetHint && (
                    <span className="text-[9.5px] font-mono px-1 py-0.2 rounded bg-zv-canvas text-zv-muted">
                      {opt.budgetHint}
                    </span>
                  )}
                </div>
                {isSelected && <IconCheck size={13} className="text-zv-accent shrink-0" />}
              </div>
              <p className="text-[10.5px] text-zv-muted leading-tight font-normal">
                {opt.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
