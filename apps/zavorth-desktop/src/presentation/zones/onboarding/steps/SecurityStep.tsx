import React, { useEffect, useRef, useState } from 'react';
import {
  IconArrowRight,
  IconCheck,
  IconLock,
  IconShield,
  IconShieldCheck,
} from '@tabler/icons-react';
import {
  getLocalizedSecurityCopy,
  type OnboardingCopy,
} from '@/core/onboarding/onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  OnboardingOperationalStep,
  SecurityOperationalPresetId,
  UnifiedOnboardingSecurityPresetItem,
} from '@/core/onboarding/onboardingTypes';

export interface SecurityStepProps {
  readonly presets: readonly UnifiedOnboardingSecurityPresetItem[];
  readonly snapshot: OnboardingJourneySnapshot | null;
  readonly copy: OnboardingCopy;
  readonly mutating: boolean;
  readonly onSaveSecurityDraft: (preset: SecurityOperationalPresetId) => Promise<unknown>;
  readonly onApplyStep?: (operation: OnboardingOperationalStep) => Promise<unknown>;
  readonly onContinue: () => void;
}

export const SecurityStep: React.FC<SecurityStepProps> = ({
  presets,
  snapshot,
  copy,
  mutating,
  onSaveSecurityDraft,
  onApplyStep,
  onContinue,
}) => {
  const stepCopy = copy.steps.security;
  const savedPreset = snapshot?.drafts.security?.preset ?? null;

  const [selectedPreset, setSelectedPreset] = useState<SecurityOperationalPresetId>(
    () => savedPreset ?? presets[0]?.id ?? 'personal',
  );
  const hasUserEditedRef = useRef<boolean>(false);
  const editVersionRef = useRef<number>(0);

  useEffect(() => {
    if (snapshot?.revision === 0 && !savedPreset) {
      hasUserEditedRef.current = false;
    }
    if (hasUserEditedRef.current && savedPreset === selectedPreset) {
      hasUserEditedRef.current = false;
    }
    if (!hasUserEditedRef.current && savedPreset) {
      setSelectedPreset(savedPreset);
    }
  }, [snapshot?.revision, savedPreset, selectedPreset]);

  const handleSelectPreset = (preset: SecurityOperationalPresetId) => {
    editVersionRef.current += 1;
    hasUserEditedRef.current = true;
    setSelectedPreset(preset);
  };

  const handlePrimaryAction = async () => {
    if (!onApplyStep) {
      return;
    }
    const submittedPreset = selectedPreset;
    const submittedVersion = editVersionRef.current;
    if (submittedPreset !== savedPreset) {
      const saved = await onSaveSecurityDraft(submittedPreset);
      if (!saved || editVersionRef.current !== submittedVersion) {
        return;
      }
      hasUserEditedRef.current = false;
    }
    const result = await onApplyStep({ step: 'security', preset: submittedPreset });
    if (!result || editVersionRef.current !== submittedVersion) {
      return;
    }
    onContinue();
  };

  return (
    <section aria-labelledby="desktop-onboarding-security-heading" className="space-y-5">
      <div className="space-y-1 text-start">
        <h2
          id="desktop-onboarding-security-heading"
          className="text-[18px] font-medium tracking-tight text-zv-primary"
        >
          {stepCopy.title}
        </h2>
        <p className="text-[13px] text-zv-muted">{stepCopy.description}</p>
      </div>

      <div className="space-y-2">
        {presets.map((preset) => {
          const isSelected = selectedPreset === preset.id;
          const isSaved = savedPreset === preset.id;
          const presetCopy = getLocalizedSecurityCopy(copy, preset);
          const PresetIcon =
            preset.id === 'enterprise'
              ? IconLock
              : preset.id === 'professional'
                ? IconShieldCheck
                : IconShield;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.id)}
              aria-pressed={isSelected}
              className="w-full flex items-center justify-between gap-4 rounded-2xl zv-onboarding-card-option px-4 py-3.5 text-start zv-onboarding-transition cursor-pointer"
            >
              <div className="min-w-0 flex items-center gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zv-sunken text-zv-secondary">
                  <PresetIcon size={17} aria-hidden={true} />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-medium text-zv-primary">
                      {presetCopy.label}
                    </span>
                    <span className="sr-only">{preset.id}</span>
                    {isSaved && (
                      <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] text-zv-secondary">
                        {copy.shell.currentDraftLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[12.5px] leading-snug text-zv-secondary">{presetCopy.summary}</p>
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

      <p className="text-[12px] text-zv-muted">{stepCopy.draftIntentNotice}</p>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={() => {
            void handlePrimaryAction();
          }}
          disabled={mutating}
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
        >
          <span>
            {selectedPreset !== savedPreset
              ? copy.shell.saveAndContinueButton
              : copy.shell.continueButton}
          </span>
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
