import React from 'react';
import {
  IconArrowRight,
  IconBolt,
  IconBriefcase,
  IconCheck,
  IconCode,
  IconPalette,
  IconUser,
} from '@tabler/icons-react';
import {
  getLocalizedProfileCopy,
  type OnboardingCopy,
} from '@/core/onboarding/onboardingI18n';
import type {
  OnboardingProfileId,
  UnifiedOnboardingProfileCatalogItem,
} from '@/core/onboarding/onboardingTypes';

export interface ProfileStepProps {
  readonly profiles: readonly UnifiedOnboardingProfileCatalogItem[];
  readonly selectedProfileId: OnboardingProfileId | null;
  readonly copy: OnboardingCopy;
  readonly mutating: boolean;
  readonly onSelectProfile: (profileId: OnboardingProfileId) => Promise<unknown>;
  readonly onContinue: () => void;
}

export const ProfileStep: React.FC<ProfileStepProps> = ({
  profiles,
  selectedProfileId,
  copy,
  mutating,
  onSelectProfile,
  onContinue,
}) => {
  const stepCopy = copy.steps.profile;

  return (
    <section aria-labelledby="desktop-onboarding-profile-heading" className="space-y-5">
      <div className="space-y-1 text-start">
        <h2
          id="desktop-onboarding-profile-heading"
          className="text-[18px] font-medium tracking-tight text-zv-primary"
        >
          {stepCopy.title}
        </h2>
        <p className="text-[13px] text-zv-muted">{stepCopy.description}</p>
      </div>

      <div className="space-y-2">
        {profiles.map((profile) => {
          const isSelected = selectedProfileId === profile.id;
          const profileCopy = getLocalizedProfileCopy(copy, profile);
          const ProfileIcon =
            profile.id === 'creator'
              ? IconPalette
              : profile.id === 'developer'
                ? IconCode
                : profile.id === 'business'
                  ? IconBriefcase
                  : profile.id === 'power'
                    ? IconBolt
                    : IconUser;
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
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zv-sunken text-zv-secondary">
                  <ProfileIcon size={17} aria-hidden={true} />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-medium text-zv-primary">
                      {profileCopy.label}
                    </span>
                    <span className="sr-only">{profile.id}</span>
                  </div>
                  <p className="text-[12.5px] leading-snug text-zv-secondary">{profileCopy.summary}</p>
                </div>
              </div>

              <span
                aria-hidden={true}
                className={`flex size-5 shrink-0 items-center justify-center rounded-full border zv-onboarding-transition ${
                  isSelected
                    ? 'zv-onboarding-primary-btn border-transparent'
                    : 'border-zv-line-subtle bg-transparent text-transparent'
                }`}
              >
                <IconCheck size={12} />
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
          <IconArrowRight
            size={14}
            className={copy.isRtl ? 'rotate-180' : ''}
            aria-hidden={true}
          />
        </button>
      </div>
    </section>
  );
};
