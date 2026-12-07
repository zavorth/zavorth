import React from 'react';
import type { ZavorthLocale } from '@zavorth/ui';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';
import { InteractiveCrewLineup } from '@/presentation/components/ZavorthLoadingScreen';

export interface OnboardingHeroProps {
  readonly locale?: ZavorthLocale;
}

/**
 * First impression of the quick onboarding path: the 3D plush crew,
 * bold editorial headline, and clean single-line promise.
 */
export const OnboardingHero: React.FC<OnboardingHeroProps> = ({ locale }) => {
  const t = useLocaleTranslator(locale);
  return (
    <div
      data-testid="onboarding-crew-hero"
      className="flex flex-col items-center gap-3 pb-3 pt-2 text-center"
    >
      <InteractiveCrewLineup compact />
      <div className="space-y-2 max-w-[460px]">
        <h1 className="zv-onboarding-hero-title m-0 text-[42px] font-bold leading-[1.02] tracking-[-0.035em] text-zv-primary sm:text-[54px]">
          {t('onboarding.hero.title')}
        </h1>
        <p className="zv-onboarding-hero-copy m-0 text-[13.5px] leading-relaxed text-zv-muted">
          {t('onboarding.hero.subtitle')}
        </p>
      </div>
    </div>
  );
};
