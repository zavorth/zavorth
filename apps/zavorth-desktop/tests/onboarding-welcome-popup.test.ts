import { beforeEach, describe, expect, it } from 'vitest';
import {
  $onboardingWelcomeVisible,
  dismissOnboardingWelcomePopup,
  triggerOnboardingWelcomePopupOnce,
} from '@/core/shell/guidedTourStore';

describe('Onboarding welcome pop-up one-time gate', () => {
  beforeEach(() => {
    window.localStorage.clear();
    dismissOnboardingWelcomePopup();
  });

  it('shows the welcome pop-up once on initial completion and never again on repeat runs', () => {
    expect($onboardingWelcomeVisible.get()).toBe(false);

    triggerOnboardingWelcomePopupOnce();
    expect($onboardingWelcomeVisible.get()).toBe(true);

    dismissOnboardingWelcomePopup();
    expect($onboardingWelcomeVisible.get()).toBe(false);

    // Repeating onboarding later must not trigger the pop-up again
    triggerOnboardingWelcomePopupOnce();
    expect($onboardingWelcomeVisible.get()).toBe(false);
  });
});
