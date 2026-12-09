import React, { useState } from 'react';
import { IconCheck, IconSparkles } from '@tabler/icons-react';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';
import { AegisCanvasMascot } from './AegisCanvasMascot';
import type { OnboardingProfileId } from '@/core/onboarding/onboardingTypes';

export interface ConversationalOnboardingViewProps {
  readonly providers: readonly { readonly id: string; readonly name: string }[];
  readonly selectedProviderId?: string | null;
  readonly selectedProfileId: OnboardingProfileId;
  readonly onSelectProvider: (providerId: string) => void;
  readonly onSelectProfile: (profileId: OnboardingProfileId) => void;
  readonly onFinish: () => void;
}

export const ConversationalOnboardingView: React.FC<ConversationalOnboardingViewProps> = ({
  providers,
  selectedProviderId,
  selectedProfileId,
  onSelectProvider,
  onSelectProfile,
  onFinish,
}) => {
  const t = useLocaleTranslator();
  const [chosenProvider, setChosenProvider] = useState<string>(selectedProviderId ?? '');
  const [step, setStep] = useState<1 | 2 | 3>(selectedProviderId ? 2 : 1);

  const profileOptions: ReadonlyArray<{ readonly id: OnboardingProfileId; readonly label: string }> = [
    { id: 'developer', label: t('onboarding.chat.profileDev') },
    { id: 'assistant', label: t('onboarding.chat.profileAssistant') },
    { id: 'creator', label: t('onboarding.chat.profileCreator') },
  ];

  return (
    <div
      data-testid="onboarding-conversational-view"
      className="mx-auto w-full max-w-[640px] space-y-4 py-4"
    >
      {/* Animated 3D Aegis Mascot Greeting */}
      <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/80 backdrop-blur-md p-4 flex items-center gap-4 shadow-sm">
        <AegisCanvasMascot size={60} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zv-accent">
            <IconSparkles size={12} />
            <span>Aegis</span>
          </div>
          <p className="mt-1 text-[13.5px] font-medium text-zv-primary leading-snug">
            {t('onboarding.chat.greeting')}
          </p>
        </div>
      </div>

      {/* Step 1: Provider Pill Selection */}
      <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/65 p-4 space-y-3">
        <div className="text-[12.5px] font-medium text-zv-primary">
          {t('onboarding.chat.askProvider')}
        </div>
        <div className="flex flex-wrap gap-2">
          {providers.slice(0, 8).map((p) => {
            const active = chosenProvider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                data-testid={`onboarding-chat-provider-${p.id}`}
                onClick={() => {
                  setChosenProvider(p.id);
                  onSelectProvider(p.id);
                  setStep((prev) => (prev < 2 ? 2 : prev));
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-all cursor-pointer ${
                  active
                    ? 'border-zv-accent bg-zv-accent-soft/50 text-zv-primary'
                    : 'border-zv-line bg-zv-canvas text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                }`}
              >
                {active && <IconCheck size={12} className="text-zv-accent" />}
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Profile Pill Selection */}
      {step >= 2 && (
        <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/65 p-4 space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-200">
          <div className="text-[12.5px] font-medium text-zv-primary">
            {t('onboarding.chat.askProfile')}
          </div>
          <div className="flex flex-wrap gap-2">
            {profileOptions.map((opt) => {
              const active = selectedProfileId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`onboarding-chat-profile-${opt.id}`}
                  onClick={() => {
                    onSelectProfile(opt.id);
                    setStep(3);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition-all cursor-pointer ${
                    active
                      ? 'border-zv-accent bg-zv-accent-soft/50 text-zv-primary'
                      : 'border-zv-line bg-zv-canvas text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                  }`}
                >
                  {active && <IconCheck size={12} className="text-zv-accent" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 3: Ready to Enter */}
      {step >= 3 && (
        <div className="rounded-2xl border border-zv-accent/40 bg-zv-accent-soft/20 p-4 flex items-center justify-between gap-3 animate-in fade-in duration-200">
          <span className="text-[12.5px] font-medium text-zv-primary">
            {t('onboarding.chat.readyBanner')}
          </span>
          <button
            type="button"
            data-testid="onboarding-chat-finish-btn"
            onClick={onFinish}
            className="inline-flex items-center gap-1.5 rounded-full bg-zv-primary px-4 py-1.5 text-[12px] font-semibold text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer shrink-0"
          >
            <IconCheck size={13} />
            <span>{t('onboarding.chat.finishBtn')}</span>
          </button>
        </div>
      )}
    </div>
  );
};
