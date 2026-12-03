import React from 'react';
import {
  IconArrowRight,
  IconMessage,
  IconPalette,
  IconSparkles,
} from '@tabler/icons-react';
import type { OnboardingCopy } from '@/core/onboarding/onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  OnboardingJourneyStep,
  OnboardingJourneySurface,
} from '@/core/onboarding/onboardingTypes';
import { ZavorthMascot } from '@/presentation/components/ZavorthMascot';

export interface InstallationStepProps {
  readonly snapshot: OnboardingJourneySnapshot | null;
  readonly step: OnboardingJourneyStep | undefined;
  readonly copy: OnboardingCopy;
  readonly mutating: boolean;
  readonly onStartJourney: (options?: {
    surface?: OnboardingJourneySurface;
    locale?: string;
  }) => Promise<unknown>;
  readonly onContinue: () => void;
}

function formatStartedTime(iso: string | null, locale: string, fallback: string): string {
  if (!iso) {
    return fallback;
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(parsed);
  } catch {
    return iso;
  }
}

export const InstallationStep: React.FC<InstallationStepProps> = ({
  snapshot,
  step,
  copy,
  mutating,
  onStartJourney,
  onContinue,
}) => {
  const stepCopy = copy.steps.installation;
  const startedAt = snapshot?.startedAt ?? null;
  const activeSurface = snapshot?.surface ?? 'desktop';

  const handlePrimaryAction = async () => {
    if (!startedAt) {
      const started = await onStartJourney({
        surface: activeSurface,
        locale: copy.locale,
      });
      if (!started) {
        return;
      }
    }
    onContinue();
  };

  return (
    <section
      aria-labelledby="desktop-onboarding-installation-heading"
      data-step-status={step?.status ?? 'pending'}
      className="flex flex-col items-center text-center py-12 space-y-6"
    >
      <div className="zv-mascot-float">
        <ZavorthMascot size={76} />
      </div>

      <div className="space-y-2 max-w-md">
        <h1
          id="desktop-onboarding-installation-heading"
          className="text-[26px] font-medium tracking-tight text-zv-primary"
        >
          {stepCopy.title}
        </h1>
        <p className="text-[13.5px] leading-relaxed text-zv-muted">{stepCopy.description}</p>
      </div>

      <div className="grid w-full max-w-md gap-2.5 pt-1 text-start">
        {stepCopy.pillarItems.map((pillar) => {
          const PillarIcon =
            pillar.id === 'style'
              ? IconPalette
              : pillar.id === 'ai'
                ? IconSparkles
                : IconMessage;
          return (
            <div
              key={pillar.id}
              className="flex w-full items-start gap-3 rounded-xl zv-onboarding-surface-subtle px-3.5 py-2.5"
            >
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-zv-sunken text-zv-secondary">
                <PillarIcon size={14} aria-hidden={true} />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="text-[12px] font-medium text-zv-primary">{pillar.label}</div>
                <div className="text-[11px] text-zv-muted">{pillar.summary}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-2 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => {
            void handlePrimaryAction();
          }}
          disabled={mutating}
          className="inline-flex items-center gap-2 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium hover:-translate-y-0.5 disabled:opacity-50 zv-onboarding-transition cursor-pointer"
        >
          <span>{startedAt ? copy.shell.continueButton : stepCopy.startActionLabel}</span>
          <IconArrowRight
            size={14}
            className={copy.isRtl ? 'rotate-180' : ''}
            aria-hidden={true}
          />
        </button>

        <p className="text-[12px] text-zv-muted">
          {startedAt
            ? formatStartedTime(startedAt, copy.locale, stepCopy.notStartedLabel)
            : `${stepCopy.notStartedLabel} · ${stepCopy.runtimeCheckDescription}`}
        </p>
      </div>
    </section>
  );
};
