import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconCheck, IconX } from '@tabler/icons-react';
import {
  $onboardingWelcomeVisible,
  dismissOnboardingWelcomePopup,
} from '@/core/shell/guidedTourStore';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';

const AUTO_DISMISS_MS = 5200;

export const OnboardingWelcomePopup: React.FC = () => {
  const visible = useStore($onboardingWelcomeVisible);
  const t = useLocaleTranslator();
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (!visible || hovered) {
      return;
    }
    const timer = window.setTimeout(() => {
      dismissOnboardingWelcomePopup();
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [visible, hovered]);

  if (!visible) {
    return null;
  }

  const title = t('onboarding.welcome.title', {
    defaultValue: 'Welcome to Zavorth',
  });
  const subtitle = t('onboarding.welcome.subtitle', {
    defaultValue: 'Your workspace is ready.',
  });

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="onboarding-welcome-popup"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="fixed top-13 left-1/2 -translate-x-1/2 z-50 pointer-events-auto"
    >
      <div className="zv-onboarding-bubble-enter group flex items-center gap-3 rounded-2xl border border-zv-line-subtle bg-zv-overlay/95 px-4 py-2.5 shadow-zv-xl backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-zv-line">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-zv-success/15 text-zv-success ring-1 ring-zv-success/25 transition-transform duration-200 group-hover:scale-105">
          <IconCheck size={14} stroke={2.4} aria-hidden={true} />
        </span>
        <div className="min-w-0 pr-1 text-left">
          <p className="text-[13px] font-medium leading-tight text-zv-primary">
            {title}
          </p>
          <p className="mt-0.5 text-[11.5px] leading-tight text-zv-secondary">
            {subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={dismissOnboardingWelcomePopup}
          aria-label={t('action.close', { defaultValue: 'Close' })}
          className="flex size-6 shrink-0 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
        >
          <IconX size={13} aria-hidden={true} />
        </button>
      </div>
    </div>
  );
};
