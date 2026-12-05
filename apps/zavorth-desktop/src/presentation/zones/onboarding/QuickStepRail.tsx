/**
 * The three quick-onboarding steps.
 *
 * It is a progress rail, not a router: the surface owns which step is visible,
 * and the rail only reports and selects. Labels come from the same onboarding
 * copy the full journey uses, so a new locale never needs a second vocabulary.
 */

import React, { useRef } from 'react';

export type QuickStepId = 'connect' | 'identity' | 'mission';

export const QUICK_STEP_ORDER: readonly QuickStepId[] = ['connect', 'identity', 'mission'];

export interface QuickStepRailProps {
  readonly activeStep: QuickStepId;
  readonly labels: Readonly<Record<QuickStepId, string>>;
  readonly ariaLabel: string;
  readonly onSelectStep: (stepId: QuickStepId) => void;
}

export const QuickStepRail: React.FC<QuickStepRailProps> = ({
  activeStep,
  labels,
  ariaLabel,
  onSelectStep,
}) => {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = QUICK_STEP_ORDER.indexOf(activeStep);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number): void => {
    let targetIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      targetIndex = (index + 1) % QUICK_STEP_ORDER.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      targetIndex = (index - 1 + QUICK_STEP_ORDER.length) % QUICK_STEP_ORDER.length;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = QUICK_STEP_ORDER.length - 1;
    }
    if (targetIndex === null) return;
    event.preventDefault();
    onSelectStep(QUICK_STEP_ORDER[targetIndex]);
    buttonRefs.current[targetIndex]?.focus();
  };

  return (
    <nav aria-label={ariaLabel} className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] font-medium text-zv-muted">
          {activeIndex + 1} / {QUICK_STEP_ORDER.length}
        </span>
        <span className="truncate text-[13px] font-medium text-zv-primary">
          {labels[activeStep]}
        </span>
      </div>

      <div className="flex items-center gap-1.5" role="tablist" aria-label={ariaLabel}>
        {QUICK_STEP_ORDER.map((stepId, index) => {
          const isActive = stepId === activeStep;
          const isDone = index < activeIndex;
          return (
            <button
              key={stepId}
              ref={(element) => {
                buttonRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={`${index + 1}. ${labels[stepId]}`}
              onClick={() => onSelectStep(stepId)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={[
                'h-1.5 flex-1 rounded-full zv-onboarding-transition cursor-pointer',
                isActive
                  ? 'zv-onboarding-pill-dot-active'
                  : isDone
                    ? 'zv-onboarding-pill-dot-done hover:opacity-80'
                    : 'zv-onboarding-progress-track hover:opacity-80',
              ].join(' ')}
            >
              <span className="sr-only">{labels[stepId]}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
