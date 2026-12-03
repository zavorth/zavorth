'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Lock, Shield, ShieldLock } from '@/shared/lib/icons';
import {
  getLocalizedSecurityCopy,
  type ResolvedOnboardingCopy,
} from '../onboardingI18n';
import type {
  OnboardingJourneySnapshot,
  OnboardingOperationalStep,
  SecurityOperationalPresetId,
  UnifiedOnboardingSecurityPresetItem,
} from '../onboardingTypes';

type OnboardingJourneyStep = OnboardingJourneySnapshot['steps'][number];

export interface SecurityStepProps {
  presets: UnifiedOnboardingSecurityPresetItem[];
  snapshot: OnboardingJourneySnapshot | null;
  step: OnboardingJourneyStep | undefined;
  copy: ResolvedOnboardingCopy;
  mutating: boolean;
  onSaveSecurityDraft: (preset: SecurityOperationalPresetId) => Promise<unknown>;
  onApplyStep?: (operation: OnboardingOperationalStep) => Promise<unknown>;
  onContinue: () => void;
}

export function SecurityStep({
  presets,
  snapshot,
  step,
  copy,
  mutating,
  onSaveSecurityDraft,
  onApplyStep,
  onContinue,
}: SecurityStepProps) {
  const stepCopy = copy.steps.security;
  const savedPreset = snapshot?.drafts.security?.preset ?? null;

  const [selectedPreset, setSelectedPreset] = useState<SecurityOperationalPresetId | null>(
    () => savedPreset,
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
    if (!hasUserEditedRef.current) {
      setSelectedPreset(savedPreset);
    }
  }, [snapshot?.revision, savedPreset, presets, selectedPreset]);

  const handleSelectPreset = (preset: SecurityOperationalPresetId) => {
    editVersionRef.current += 1;
    hasUserEditedRef.current = true;
    setSelectedPreset(preset);
  };

  const handlePrimaryAction = async () => {
    if (!selectedPreset || !onApplyStep) {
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
    <section
      aria-labelledby="onboarding-step-security-heading"
      data-step-status={step?.status ?? 'pending'}
      className="space-y-5"
    >
      <div className="space-y-1 text-start">
        <h2
          id="onboarding-step-security-heading"
          className="text-[18px] font-medium tracking-tight text-[var(--zv-alias-text-primary)]"
        >
          {stepCopy.title}
        </h2>
        <p className="text-[13px] text-[var(--zv-alias-text-muted)]">{stepCopy.description}</p>
      </div>

      <div className="space-y-2">
        {presets.map((preset) => {
          const isSelected = selectedPreset === preset.id;
          const isSaved = savedPreset === preset.id;
          const presetCopy = getLocalizedSecurityCopy(copy, preset);
          const PresetIcon =
            preset.id === 'enterprise'
              ? Lock
              : preset.id === 'professional'
                ? ShieldLock
                : Shield;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.id)}
              aria-pressed={isSelected}
              className="w-full flex items-center justify-between gap-4 rounded-2xl zv-onboarding-card-option px-4 py-3.5 text-start zv-onboarding-transition cursor-pointer"
            >
              <div className="min-w-0 flex items-center gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-secondary)]">
                  <PresetIcon size={17} aria-hidden={true} />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-medium text-[var(--zv-alias-text-primary)]">
                      {presetCopy.label}
                    </span>
                    <span className="sr-only">{preset.id}</span>
                    {isSaved && (
                      <span className="rounded-full zv-onboarding-surface-subtle px-2 py-0.5 text-[10.5px] text-[var(--zv-alias-text-secondary)]">
                        {copy.shell.currentDraftLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[12.5px] leading-snug text-[var(--zv-alias-text-secondary)]">
                    {presetCopy.summary}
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

      <p className="text-[12px] text-[var(--zv-alias-text-muted)]">{stepCopy.draftIntentNotice}</p>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={() => {
            void handlePrimaryAction();
          }}
          disabled={mutating || !selectedPreset}
          className="inline-flex items-center gap-1.5 rounded-full zv-onboarding-primary-btn px-6 py-2.5 text-[13px] font-medium disabled:opacity-50 zv-onboarding-transition cursor-pointer"
        >
          <span>
            {selectedPreset !== savedPreset
              ? copy.shell.saveAndContinueButton
              : copy.shell.continueButton}
          </span>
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
