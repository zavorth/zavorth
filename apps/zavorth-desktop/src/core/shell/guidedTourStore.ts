import { atom } from 'nanostores';
import { persistBoolean, readKey, storedBoolean, writeKey } from '@/lib/storage';

const TOUR_STORAGE_KEY = 'zavorth.guided_tour.completed';
const TOURS_ENABLED_KEY = 'zavorth.guidance.tours.v1';
const WELCOME_POPUP_SHOWN_KEY = 'zavorth.onboarding.welcome_popup_shown.v1';

export const $onboardingWelcomeVisible = atom<boolean>(false);

/**
 * Triggers the top-center welcome pop-up strictly once after the user
 * completes (or skips through) the initial onboarding flow.
 */
export function triggerOnboardingWelcomePopupOnce(): void {
  if (storedBoolean(WELCOME_POPUP_SHOWN_KEY, false)) {
    return;
  }
  persistBoolean(WELCOME_POPUP_SHOWN_KEY, true);
  $onboardingWelcomeVisible.set(true);
}

export function dismissOnboardingWelcomePopup(): void {
  $onboardingWelcomeVisible.set(false);
}

export interface GuidedTourStep {
  readonly id: string;
  readonly targetSelector: string;
  readonly titleKey: 'tour.step1.title' | 'tour.step2.title' | 'tour.step3.title' | 'tour.step4.title';
  readonly bodyKey: 'tour.step1.body' | 'tour.step2.body' | 'tour.step3.body' | 'tour.step4.body';
}

export const GUIDED_TOUR_STEPS: readonly GuidedTourStep[] = [
  {
    id: 'composer',
    targetSelector: '[data-testid="composer-card"], [data-testid="composer-input"]',
    titleKey: 'tour.step1.title',
    bodyKey: 'tour.step1.body',
  },
  {
    id: 'operator-hub',
    targetSelector: '[data-testid="sidebar-profile-trigger"]',
    titleKey: 'tour.step2.title',
    bodyKey: 'tour.step2.body',
  },
  {
    id: 'kanban',
    targetSelector: '[data-testid="titlebar-kanban-trigger"]',
    titleKey: 'tour.step3.title',
    bodyKey: 'tour.step3.body',
  },
  {
    id: 'workspace-pane',
    targetSelector:
      '[data-testid="titlebar-toggle-right-rail"], [data-testid="bot-header-screen"], [data-testid="composer-card"]',
    titleKey: 'tour.step4.title',
    bodyKey: 'tour.step4.body',
  },
];

export const $guidedTourActive = atom<boolean>(false);
export const $guidedTourStepIndex = atom<number>(0);

/**
 * Guided tours are on by default and can be refused.
 *
 * A tour takes the screen; that is worth having and worth being able to turn
 * off. Renderer-owned because the renderer is what a tour happens to.
 */
export const $toursEnabled = atom<boolean>(storedBoolean(TOURS_ENABLED_KEY, true));

export function setToursEnabled(enabled: boolean): void {
  if (!enabled && $guidedTourActive.get()) {
    finishGuidedTour();
  }

  $toursEnabled.set(enabled);
  persistBoolean(TOURS_ENABLED_KEY, enabled);
}

export function hasCompletedGuidedTour(): boolean {
  return readKey(TOUR_STORAGE_KEY) === 'true';
}

/** Explicit start: the settings switch and the replay button both use it. */
export function startGuidedTour(): boolean {
  if (!$toursEnabled.get()) {
    return false;
  }

  $guidedTourStepIndex.set(0);
  $guidedTourActive.set(true);
  return true;
}

/**
 * The first-run hand-off: onboarding finished and the workspace is about to
 * mount. Shows the tour once, and only while tours are enabled.
 */
export function startGuidedTourIfEligible(): boolean {
  if (!$toursEnabled.get() || hasCompletedGuidedTour()) {
    return false;
  }

  return startGuidedTour();
}

/** Forget the "already seen" mark and play again, from the settings panel. */
export function restartGuidedTour(): boolean {
  writeKey(TOUR_STORAGE_KEY, null);
  return startGuidedTour();
}

export function nextGuidedTourStep(): void {
  if (!$guidedTourActive.get()) {
    return;
  }

  const next = $guidedTourStepIndex.get() + 1;
  if (next >= GUIDED_TOUR_STEPS.length) {
    finishGuidedTour();
    return;
  }
  $guidedTourStepIndex.set(next);
}

export function prevGuidedTourStep(): void {
  if (!$guidedTourActive.get()) {
    return;
  }

  const prev = Math.max(0, $guidedTourStepIndex.get() - 1);
  $guidedTourStepIndex.set(prev);
}

export function finishGuidedTour(): void {
  $guidedTourActive.set(false);
  $guidedTourStepIndex.set(0);
  writeKey(TOUR_STORAGE_KEY, 'true');
}
