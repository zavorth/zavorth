'use client';

import { ArrowRight, MessageSquare, Palette, Sparkles } from '@/shared/lib/icons';
import type { ResolvedOnboardingCopy } from '../onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  OnboardingJourneySurface,
  OnboardingScope,
} from '../onboardingTypes';

type OnboardingJourneyStep = OnboardingJourneySnapshot['steps'][number];

export interface InstallationStepProps {
  snapshot: OnboardingJourneySnapshot | null;
  step: OnboardingJourneyStep | undefined;
  scope: OnboardingScope;
  copy: ResolvedOnboardingCopy;
  mutating: boolean;
  onStartJourney: (options?: {
    surface?: OnboardingJourneySurface;
    locale?: string;
  }) => Promise<unknown>;
  onContinue: () => void;
}

function formatStartedTime(iso: string | null, locale: string, fallback: string): string {
  if (!iso) {
    return fallback;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return iso;
  }
}

export function InstallationStep({
  snapshot,
  step,
  scope,
  copy,
  mutating,
  onStartJourney,
  onContinue,
}: InstallationStepProps) {
  const stepCopy = copy.steps.installation;
  const startedAt = snapshot?.startedAt ?? null;
  const stepStatus = startedAt ? step?.status ?? 'pending' : 'pending';

  const handlePrimaryAction = async () => {
    if (!startedAt) {
      const started = await onStartJourney({
        surface: 'web',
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
      aria-labelledby="onboarding-step-installation-heading"
      data-scope={`${scope.subjectId}/${scope.workspaceId}`}
      data-step-status={stepStatus}
      className="flex flex-col items-center text-center py-12 space-y-6"
    >
      <div className="zv-mascot-float flex size-16 items-center justify-center rounded-2xl zv-onboarding-surface text-[var(--zv-alias-text-primary)]">
        <Sparkles size={28} aria-hidden={true} />
      </div>

      <div className="space-y-2 max-w-md">
        <h1
          id="onboarding-step-installation-heading"
          className="text-[26px] font-medium tracking-tight text-[var(--zv-alias-text-primary)]"
        >
          {stepCopy.title}
        </h1>
        <p className="text-[13.5px] leading-relaxed text-[var(--zv-alias-text-muted)]">
          {stepCopy.description}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-5 max-w-lg pt-1">
        {stepCopy.pillarItems.map((pillar) => {
          const PillarIcon =
            pillar.id === 'style'
              ? Palette
              : pillar.id === 'ai'
                ? Sparkles
                : MessageSquare;
          return (
            <div key={pillar.id} className="flex items-center gap-2 text-start">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-secondary)]">
                <PillarIcon size={14} aria-hidden={true} />
              </span>
              <div className="leading-tight">
                <div className="text-[12px] font-medium text-[var(--zv-alias-text-primary)]">
                  {pillar.label}
                </div>
                <div className="text-[11px] text-[var(--zv-alias-text-muted)]">
                  {pillar.summary}
                </div>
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
          <ArrowRight
            size={14}
            className={copy.isRtl ? 'rotate-180' : ''}
            aria-hidden={true}
          />
        </button>

        <p className="text-[12px] text-[var(--zv-alias-text-muted)]">
          {startedAt
            ? formatStartedTime(startedAt, copy.locale, stepCopy.notStartedLabel)
            : `${stepCopy.notStartedLabel} · ${stepCopy.runtimeCheckDescription}`}
        </p>
      </div>
    </section>
  );
}
