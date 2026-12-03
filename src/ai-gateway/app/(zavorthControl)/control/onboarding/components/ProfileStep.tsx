'use client';

import {
  ArrowRight,
  Check,
  Code2,
  Palette,
  Users,
  Zap,
} from '@/shared/lib/icons';
import {
  getLocalizedProfileCopy,
  type ResolvedOnboardingCopy,
} from '../onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  OnboardingProfileId,
  UnifiedOnboardingProfileCatalogItem,
} from '../onboardingTypes';

type OnboardingJourneyStep = OnboardingJourneySnapshot['steps'][number];

export interface ProfileStepProps {
  profiles: UnifiedOnboardingProfileCatalogItem[];
  selectedProfileId: OnboardingProfileId | null;
  step: OnboardingJourneyStep | undefined;
  copy: ResolvedOnboardingCopy;
  mutating: boolean;
  onSelectProfile: (profileId: OnboardingProfileId) => Promise<unknown>;
  onContinue: () => void;
}

export function ProfileStep({
  profiles,
  selectedProfileId,
  step,
  copy,
  mutating,
  onSelectProfile,
  onContinue,
}: ProfileStepProps) {
  const stepCopy = copy.steps.profile;

  return (
    <section
      aria-labelledby="onboarding-step-profile-heading"
      data-step-status={step?.status ?? 'pending'}
      className="space-y-5"
    >
      <div className="space-y-1 text-start">
        <h2
          id="onboarding-step-profile-heading"
          className="text-[18px] font-medium tracking-tight text-[var(--zv-alias-text-primary)]"
        >
          {stepCopy.title}
        </h2>
        <p className="text-[13px] text-[var(--zv-alias-text-muted)]">{stepCopy.description}</p>
      </div>

      <div className="space-y-2">
        {profiles.map((profile) => {
          const isSelected = selectedProfileId === profile.id;
          const profileCopy = getLocalizedProfileCopy(copy, profile);
          const ProfileIcon =
            profile.id === 'creator'
              ? Palette
              : profile.id === 'developer'
                ? Code2
                : profile.id === 'power'
                  ? Zap
                  : Users;
          return (
            <button
              key={profile.id}
              type="button"
              onClick={() => {
                void onSelectProfile(profile.id);
              }}
              disabled={mutating}
              aria-pressed={isSelected}
              className="w-full flex items-center justify-between gap-4 rounded-2xl zv-onboarding-card-option px-4 py-3.5 text-start zv-onboarding-transition cursor-pointer disabled:opacity-60"
            >
              <div className="min-w-0 flex items-center gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-secondary)]">
                  <ProfileIcon size={17} aria-hidden={true} />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-medium text-[var(--zv-alias-text-primary)]">
                      {profileCopy.label}
                    </span>
                    <span className="sr-only">{profile.id}</span>
                  </div>
                  <p className="text-[12.5px] leading-snug text-[var(--zv-alias-text-secondary)]">
                    {profileCopy.summary}
                  </p>
                </div>
              </div>

              <span
                aria-hidden={true}
                className={`flex size-5 shrink-0 items-center justify-center rounded-full border zv-onboarding-transition ${
                  isSelected
                    ? 'zv-onboarding-primary-btn border-transparent'
                    : 'border-[var(--zv-alias-border-subtle)] bg-transparent text-transparent'
                }`}
              >
                <Check size={12} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={onContinue}
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium zv-onboarding-transition cursor-pointer"
        >
          <span>{copy.shell.continueButton}</span>
          <ArrowRight
            size={14}
            className={copy.isRtl ? 'rotate-180' : ''}
            aria-hidden={true}
          />
        </button>
      </div>
    </section>
  );
}
