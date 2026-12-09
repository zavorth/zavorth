/**
 * Quick onboarding, step two: how the assistant should address the operator.
 *
 * The three answers are existing personalization keys, so the quick path and
 * the full path write the same backend facts. Tone suggestions come from the
 * localized onboarding copy, not from a second vocabulary.
 */

import React, { useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconArrowRight, IconUserCircle } from '@tabler/icons-react';
import { AssistantAvatar } from '@zavorth/ui';
import {
  applyAudienceProfile,
  desktopPreferencesStore,
  WORKSPACE_AUDIENCE_PROFILES,
} from '@/core/settings/DesktopPreferencesBus';

import { findOnboardingCredentialField } from '@/core/onboarding/onboardingClient';
import type { OnboardingCopy } from '@/core/onboarding/onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  OnboardingPersonalizationAnswers,
  OnboardingProfileId,
} from '@/core/onboarding/onboardingTypes';

export interface IdentityStepProps {
  readonly snapshot: OnboardingJourneySnapshot | null;
  readonly selectedProfileId?: OnboardingProfileId | null;
  readonly onSelectProfile?: (profileId: OnboardingProfileId) => Promise<unknown>;
  readonly copy: OnboardingCopy;
  readonly mutating: boolean;
  readonly onSaveAndContinue: (answers: OnboardingPersonalizationAnswers) => Promise<unknown>;
}

export const IdentityStep: React.FC<IdentityStepProps> = ({
  snapshot,
  selectedProfileId = null,
  onSelectProfile,
  copy,
  mutating,
  onSaveAndContinue,
}) => {
  const stepCopy = copy.steps.personalization;
  const savedAnswers = snapshot?.drafts.personalization?.answers ?? {};
  const desktopPrefs = useStore(desktopPreferencesStore);

  const [agentName, setAgentName] = useState<string>(savedAnswers.agentName ?? 'Zavorth');
  const [preferredAddress, setPreferredAddress] = useState<string>(
    savedAnswers.preferredAddress ?? savedAnswers.userName ?? '',
  );
  const [preferredTone, setPreferredTone] = useState<string>(
    savedAnswers.preferredTone ?? '',
  );
  const [credentialError, setCredentialError] = useState<string | null>(null);

  /** The face the assistant already carries, if one was ever chosen. */
  const avatar = savedAnswers.avatar ?? null;
  /** The name the assistant answers to, and the initials of its fallback face. */
  const assistantName = agentName.trim() || 'Zavorth';

  const toneSuggestions = useMemo(
    () => stepCopy.fields.preferredTone.suggestions ?? [],
    [stepCopy.fields.preferredTone.suggestions],
  );

  const answers: OnboardingPersonalizationAnswers = useMemo(() => {
    const trimmedAddress = preferredAddress.trim();
    return {
      agentName: agentName.trim() || null,
      preferredAddress: trimmedAddress || null,
      ...(trimmedAddress ? { userName: trimmedAddress } : {}),
      preferredTone: preferredTone.trim() || null,
    };
  }, [agentName, preferredAddress, preferredTone]);

  const handleContinue = async (): Promise<void> => {
    if (mutating) return;
    const offendingPath = findOnboardingCredentialField(answers);
    if (offendingPath) {
      setCredentialError(copy.errors.validation.credentialRejectedMessage);
      return;
    }
    setCredentialError(null);
    await onSaveAndContinue(answers);
  };

  return (
    <section aria-labelledby="desktop-onboarding-quick-identity-heading" className="space-y-5">
      <div className="flex items-start gap-3">
        <AssistantAvatar value={avatar} name={assistantName} size={40} className="mt-0.5 shrink-0" />
        <div className="space-y-1 text-start">
          <h2
            id="desktop-onboarding-quick-identity-heading"
            className="text-[18px] font-medium tracking-tight text-zv-primary"
          >
            {stepCopy.title}
          </h2>
          <p className="text-[13px] text-zv-muted">{stepCopy.description}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block space-y-1.5">
          <span className="block text-[12px] font-medium text-zv-primary">
            {stepCopy.fields.agentName.label}
          </span>
          <span className="block text-[11.5px] text-zv-muted">
            {stepCopy.fields.agentName.help}
          </span>
          <div className="relative">
            <IconUserCircle
              size={15}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zv-muted"
              aria-hidden={true}
            />
            <input
              type="text"
              value={agentName}
              disabled={mutating}
              onChange={(event) => setAgentName(event.target.value)}
              placeholder={stepCopy.fields.agentName.placeholder}
              className="w-full rounded-xl zv-onboarding-surface-subtle py-2 ps-9 pe-3 text-[13px] text-zv-primary placeholder:text-zv-muted focus:outline-none"
            />
          </div>
        </label>

        <label className="block space-y-1.5">
          <span className="block text-[12px] font-medium text-zv-primary">
            {stepCopy.fields.preferredAddress.label}
          </span>
          <span className="block text-[11.5px] text-zv-muted">
            {stepCopy.fields.preferredAddress.help}
          </span>
          <input
            type="text"
            value={preferredAddress}
            disabled={mutating}
            onChange={(event) => setPreferredAddress(event.target.value)}
            placeholder={stepCopy.fields.preferredAddress.placeholder}
            className="w-full rounded-xl zv-onboarding-surface-subtle px-3 py-2 text-[13px] text-zv-primary placeholder:text-zv-muted focus:outline-none"
          />
        </label>
      </div>

      <div className="space-y-2">
        <div className="space-y-0.5">
          <span className="block text-[12px] font-medium text-zv-primary">
            {stepCopy.fields.preferredTone.label}
          </span>
          <span className="block text-[11.5px] text-zv-muted">
            {stepCopy.fields.preferredTone.help}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {toneSuggestions.map((suggestion) => {
            const selected = preferredTone === suggestion;
            return (
              <button
                key={suggestion}
                type="button"
                aria-pressed={selected}
                disabled={mutating}
                onClick={() => setPreferredTone(suggestion)}
                className={[
                  'rounded-full px-3 py-1.5 text-[12px] zv-onboarding-transition cursor-pointer',
                  selected
                    ? 'zv-onboarding-card-option text-zv-primary font-medium'
                    : 'zv-onboarding-surface-subtle text-zv-secondary hover:text-zv-primary',
                ].join(' ')}
              >
                {suggestion}
              </button>
            );
          })}
        </div>
        <input
          type="text"
          value={preferredTone}
          disabled={mutating}
          onChange={(event) => setPreferredTone(event.target.value)}
          placeholder={stepCopy.fields.preferredTone.placeholder}
          className="w-full rounded-xl zv-onboarding-surface-subtle px-3 py-2 text-[13px] text-zv-primary placeholder:text-zv-muted focus:outline-none"
        />
      </div>

      <div className="space-y-2" data-testid="onboarding-audience-selector">
        <span className="block text-[12px] font-medium text-zv-primary">
          Primary focus
        </span>
        <div className="flex flex-wrap gap-1.5">
          {WORKSPACE_AUDIENCE_PROFILES.map((profile) => {
            const selected = (selectedProfileId ?? desktopPrefs.audienceProfile) === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                aria-pressed={selected}
                disabled={mutating}
                data-testid={`onboarding-audience-${profile.id}`}
                onClick={() => {
                  void applyAudienceProfile(profile.id, true);
                  if (onSelectProfile) {
                    void onSelectProfile(profile.id);
                  }
                }}
                title={profile.summary}
                className={[
                  'rounded-full px-3 py-1.5 text-[12px] zv-onboarding-transition cursor-pointer',
                  selected
                    ? 'zv-onboarding-card-option text-zv-primary font-medium'
                    : 'zv-onboarding-surface-subtle text-zv-secondary hover:text-zv-primary',
                ].join(' ')}
              >
                {profile.label}
              </button>
            );
          })}
        </div>
      </div>

      {credentialError && (
        <p role="alert" className="rounded-lg border border-zv-line-danger bg-zv-danger-soft px-3 py-2 text-[12px] text-zv-danger">
          {credentialError}
        </p>
      )}

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={() => void handleContinue()}
          disabled={mutating || !preferredAddress.trim()}
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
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
