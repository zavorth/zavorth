import React, { useRef } from 'react';
import type { OnboardingCopy } from '@/core/onboarding/onboardingI18n';
import type {
  OnboardingJourneyStep,
  OnboardingJourneyStepId,
  OnboardingJourneyStepStatus,
} from '@/core/onboarding/onboardingTypes';

export const DESKTOP_STEP_ORDER: readonly OnboardingJourneyStepId[] = [
  'installation',
  'profile',
  'provider',
  'security',
  'channels',
  'personalization',
  'first-mission',
];

export interface OnboardingStepRailProps {
  readonly activeStep: OnboardingJourneyStepId;
  readonly steps: readonly OnboardingJourneyStep[];
  readonly copy: OnboardingCopy;
  readonly onSelectStep: (stepId: OnboardingJourneyStepId) => void;
}

export const OnboardingStepRail: React.FC<OnboardingStepRailProps> = ({
  activeStep,
  steps,
  copy,
  onSelectStep,
}) => {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const stepMap = new Map(steps.map((s) => [s.id, s]));
  const activeIndex = DESKTOP_STEP_ORDER.indexOf(activeStep);
  const activeStepState = stepMap.get(activeStep);
  const activeStepCopy = copy.steps[activeStep];
  const progressClass = `zv-progress-step-${Math.min(7, Math.max(1, activeIndex + 1))}`;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let targetIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      targetIndex = (index + 1) % DESKTOP_STEP_ORDER.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      targetIndex = (index - 1 + DESKTOP_STEP_ORDER.length) % DESKTOP_STEP_ORDER.length;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = DESKTOP_STEP_ORDER.length - 1;
    }
    if (targetIndex !== null) {
      event.preventDefault();
      const targetId = DESKTOP_STEP_ORDER[targetIndex];
      onSelectStep(targetId);
      buttonRefs.current[targetIndex]?.focus();
    }
  };

  return (
    <nav aria-label={copy.shell.stepRailAriaLabel} className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[12px] font-medium text-zv-muted shrink-0">
            {activeIndex + 1} / {DESKTOP_STEP_ORDER.length}
          </span>
          <span className="text-[12px] text-zv-muted" aria-hidden={true}>
            ·
          </span>
          <span className="text-[13px] font-medium text-zv-primary truncate">
            {activeStepCopy.title}
          </span>
        </div>
        <span className="sr-only">
          {copy.stepStatuses[activeStepState?.status ?? 'pending'].label}
        </span>
      </div>

      {/* Monochrome Hairline Animated Progress Bar */}
      <div
        aria-hidden={true}
        className="h-[2px] w-full overflow-hidden rounded-full zv-onboarding-progress-track"
      >
        <div className={`zv-onboarding-progress-fill ${progressClass}`} />
      </div>

      {/* Interactive Monochrome Step Segments */}
      <div className="flex items-center justify-center gap-1.5 pt-0.5">
        {DESKTOP_STEP_ORDER.map((stepId, index) => {
          const stepInfo = stepMap.get(stepId);
          const status: OnboardingJourneyStepStatus = stepInfo?.status ?? 'pending';
          const isActive = stepId === activeStep;
          const stepTitle = copy.steps[stepId].title;
          const statusLabel = copy.stepStatuses[status].label;

          const toneClass = isActive
            ? 'zv-onboarding-pill-dot-active'
            : status === 'done' || status === 'deferred' || status === 'skipped'
              ? 'zv-onboarding-pill-dot-done hover:opacity-80'
              : 'zv-onboarding-progress-track hover:opacity-80';

          return (
            <button
              key={stepId}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              type="button"
              onClick={() => onSelectStep(stepId)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              aria-current={isActive ? 'step' : undefined}
              aria-label={`${index + 1}. ${stepTitle} — ${statusLabel}`}
              title={`${index + 1}. ${stepTitle} (${statusLabel})`}
              className={`h-1.5 flex-1 max-w-[40px] rounded-full zv-onboarding-transition cursor-pointer ${toneClass}`}
            >
              <span className="sr-only">
                {index + 1}. {stepTitle} ({statusLabel})
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
