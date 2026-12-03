'use client';

import type { ComponentType } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  EyeOff,
  Lock,
  RefreshCw,
  Timer,
} from '@/shared/lib/icons';
import type {
  OnboardingJourneyStatus,
  OnboardingProviderReadinessStatus,
  ResolvedOnboardingCopy,
} from '../onboardingI18n';
import type { OnboardingJourneyStepStatus } from '../onboardingTypes';

type IconComponent = ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>;

type BadgeToneStyle = {
  className: string;
  Icon: IconComponent;
};

const STEP_STATUS_STYLES: Record<OnboardingJourneyStepStatus, BadgeToneStyle> = {
  pending: {
    className:
      'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-subtle)]',
    Icon: Clock,
  },
  in_progress: {
    className:
      'bg-[var(--zv-alias-info-soft)] text-[var(--zv-alias-text-info)] border-[var(--zv-alias-border-info)]',
    Icon: Activity,
  },
  deferred: {
    className:
      'bg-[var(--zv-alias-warning-soft)] text-[var(--zv-alias-text-warning)] border-[var(--zv-alias-border-warning)]',
    Icon: Timer,
  },
  skipped: {
    className:
      'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-subtle)]',
    Icon: EyeOff,
  },
  done: {
    className:
      'bg-[var(--zv-alias-success-soft)] text-[var(--zv-alias-text-success)] border-[var(--zv-alias-border-success)]',
    Icon: CheckCircle2,
  },
  blocked: {
    className:
      'bg-[var(--zv-alias-danger-soft)] text-[var(--zv-alias-text-danger)] border-[var(--zv-alias-border-danger)]',
    Icon: AlertCircle,
  },
};

const JOURNEY_STATUS_STYLES: Record<OnboardingJourneyStatus, BadgeToneStyle> = {
  in_progress: {
    className:
      'bg-[var(--zv-alias-info-soft)] text-[var(--zv-alias-text-info)] border-[var(--zv-alias-border-info)]',
    Icon: Activity,
  },
  ready: {
    className:
      'bg-[var(--zv-alias-success-soft)] text-[var(--zv-alias-text-success)] border-[var(--zv-alias-border-success)]',
    Icon: CheckCircle2,
  },
  attention: {
    className:
      'bg-[var(--zv-alias-warning-soft)] text-[var(--zv-alias-text-warning)] border-[var(--zv-alias-border-warning)]',
    Icon: AlertTriangle,
  },
};

const PROVIDER_READINESS_STYLES: Record<OnboardingProviderReadinessStatus, BadgeToneStyle> = {
  ready: {
    className:
      'bg-[var(--zv-alias-success-soft)] text-[var(--zv-alias-text-success)] border-[var(--zv-alias-border-success)]',
    Icon: CheckCircle2,
  },
  missing_auth: {
    className:
      'bg-[var(--zv-alias-warning-soft)] text-[var(--zv-alias-text-warning)] border-[var(--zv-alias-border-warning)]',
    Icon: Lock,
  },
  needs_probe: {
    className:
      'bg-[var(--zv-alias-info-soft)] text-[var(--zv-alias-text-info)] border-[var(--zv-alias-border-info)]',
    Icon: RefreshCw,
  },
  attention: {
    className:
      'bg-[var(--zv-alias-warning-soft)] text-[var(--zv-alias-text-warning)] border-[var(--zv-alias-border-warning)]',
    Icon: AlertTriangle,
  },
  blocked: {
    className:
      'bg-[var(--zv-alias-danger-soft)] text-[var(--zv-alias-text-danger)] border-[var(--zv-alias-border-danger)]',
    Icon: AlertCircle,
  },
};

export type StatusBadgeProps =
  | {
      variant: 'step';
      status: OnboardingJourneyStepStatus;
      copy: ResolvedOnboardingCopy;
      size?: 'sm' | 'md';
    }
  | {
      variant: 'journey';
      status: OnboardingJourneyStatus;
      copy: ResolvedOnboardingCopy;
      size?: 'sm' | 'md';
    }
  | {
      variant: 'provider';
      status: OnboardingProviderReadinessStatus;
      copy: ResolvedOnboardingCopy;
      size?: 'sm' | 'md';
    };

/**
 * Quiet semantic status pill pairing a crisp icon and localized text label.
 */
export function StatusBadge(props: StatusBadgeProps) {
  const { variant, status, copy, size = 'sm' } = props;

  let label: string;
  let description: string;
  let style: BadgeToneStyle;

  if (variant === 'step') {
    const entry = copy.stepStatuses[status];
    label = entry.label;
    description = entry.description;
    style = STEP_STATUS_STYLES[status];
  } else if (variant === 'journey') {
    const entry = copy.journeyStatuses[status];
    label = entry.label;
    description = entry.summary;
    style = JOURNEY_STATUS_STYLES[status];
  } else {
    const entry = copy.providerReadiness[status];
    label = entry.label;
    description = entry.description;
    style = PROVIDER_READINESS_STYLES[status];
  }

  const Icon = style.Icon;
  const sizeClass = size === 'md' ? 'px-2.5 py-1 text-xs gap-1.5' : 'px-2 py-0.5 text-[11px] gap-1';

  return (
    <span
      title={description}
      aria-label={`${label}: ${description}`}
      className={`inline-flex items-center rounded-full border font-medium leading-tight ${sizeClass} ${style.className}`}
    >
      <Icon size={size === 'md' ? 13 : 12} className="shrink-0" aria-hidden={true} />
      <span>{label}</span>
    </span>
  );
}
