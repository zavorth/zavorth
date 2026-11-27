import React from 'react';
import {
  IconActivity,
  IconAlertCircle,
  IconAlertTriangle,
  IconCircleCheck,
  IconClock,
  IconEyeOff,
  IconLock,
  IconRefresh,
  IconStopwatch,
} from '@tabler/icons-react';
import type {
  OnboardingCopy,
  OnboardingJourneyStatus,
  OnboardingProviderReadinessStatus,
  OnboardingStepStatus,
} from '@/core/onboarding/onboardingI18n';

type IconComponent = React.ComponentType<{
  size?: number;
  className?: string;
  'aria-hidden'?: boolean;
}>;

interface PillVisualStyle {
  readonly className: string;
  readonly Icon: IconComponent;
}

const STEP_STYLES: Record<OnboardingStepStatus, PillVisualStyle> = {
  pending: {
    className: 'bg-zv-sunken text-zv-muted border-zv-line-subtle',
    Icon: IconClock,
  },
  in_progress: {
    className: 'bg-zv-info-soft text-zv-info border-zv-line-info',
    Icon: IconActivity,
  },
  deferred: {
    className: 'bg-zv-warning-soft text-zv-warning border-zv-line-warning',
    Icon: IconStopwatch,
  },
  skipped: {
    className: 'bg-zv-sunken text-zv-muted border-zv-line-subtle',
    Icon: IconEyeOff,
  },
  done: {
    className: 'bg-zv-success-soft text-zv-success border-zv-line-success',
    Icon: IconCircleCheck,
  },
  blocked: {
    className: 'bg-zv-danger-soft text-zv-danger border-zv-line-danger',
    Icon: IconAlertCircle,
  },
};

const JOURNEY_STYLES: Record<OnboardingJourneyStatus, PillVisualStyle> = {
  in_progress: {
    className: 'bg-zv-info-soft text-zv-info border-zv-line-info',
    Icon: IconActivity,
  },
  ready: {
    className: 'bg-zv-success-soft text-zv-success border-zv-line-success',
    Icon: IconCircleCheck,
  },
  attention: {
    className: 'bg-zv-warning-soft text-zv-warning border-zv-line-warning',
    Icon: IconAlertTriangle,
  },
};

const PROVIDER_STYLES: Record<OnboardingProviderReadinessStatus, PillVisualStyle> = {
  ready: {
    className: 'bg-zv-success-soft text-zv-success border-zv-line-success',
    Icon: IconCircleCheck,
  },
  missing_auth: {
    className: 'bg-zv-warning-soft text-zv-warning border-zv-line-warning',
    Icon: IconLock,
  },
  needs_probe: {
    className: 'bg-zv-info-soft text-zv-info border-zv-line-info',
    Icon: IconRefresh,
  },
  attention: {
    className: 'bg-zv-warning-soft text-zv-warning border-zv-line-warning',
    Icon: IconAlertTriangle,
  },
  blocked: {
    className: 'bg-zv-danger-soft text-zv-danger border-zv-line-danger',
    Icon: IconAlertCircle,
  },
};

export type StatusPillProps =
  | {
      readonly variant: 'step';
      readonly status: OnboardingStepStatus;
      readonly copy: OnboardingCopy;
    }
  | {
      readonly variant: 'journey';
      readonly status: OnboardingJourneyStatus;
      readonly copy: OnboardingCopy;
    }
  | {
      readonly variant: 'provider';
      readonly status: OnboardingProviderReadinessStatus;
      readonly copy: OnboardingCopy;
    };

/**
 * Quiet semantic status pill pairing a crisp icon and localized text label.
 */
export const StatusPill: React.FC<StatusPillProps> = (props) => {
  const { variant, status, copy } = props;

  let label: string;
  let description: string;
  let style: PillVisualStyle;

  if (variant === 'step') {
    const entry = copy.stepStatuses[status];
    label = entry.label;
    description = entry.description;
    style = STEP_STYLES[status];
  } else if (variant === 'journey') {
    const entry = copy.journeyStatuses[status];
    label = entry.label;
    description = entry.summary;
    style = JOURNEY_STYLES[status];
  } else {
    const entry = copy.providerReadiness[status];
    label = entry.label;
    description = entry.description;
    style = PROVIDER_STYLES[status];
  }

  const Icon = style.Icon;

  return (
    <span
      title={description}
      aria-label={`${label}: ${description}`}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight ${style.className}`}
    >
      <Icon size={12} className="shrink-0" aria-hidden={true} />
      <span>{label}</span>
    </span>
  );
};
