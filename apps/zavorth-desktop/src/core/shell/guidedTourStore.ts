import { atom } from 'nanostores';

const TOUR_STORAGE_KEY = 'zavorth.guided_tour.completed';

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
    targetSelector: '[data-testid="bot-header-screen"], [data-testid="right-pane-toggle"], [data-testid="composer-card"]',
    titleKey: 'tour.step4.title',
    bodyKey: 'tour.step4.body',
  },
];

export const $guidedTourActive = atom<boolean>(false);
export const $guidedTourStepIndex = atom<number>(0);

export function startGuidedTour(): void {
  $guidedTourStepIndex.set(0);
  $guidedTourActive.set(true);
}

export function nextGuidedTourStep(): void {
  const next = $guidedTourStepIndex.get() + 1;
  if (next >= GUIDED_TOUR_STEPS.length) {
    finishGuidedTour();
    return;
  }
  $guidedTourStepIndex.set(next);
}

export function prevGuidedTourStep(): void {
  const prev = Math.max(0, $guidedTourStepIndex.get() - 1);
  $guidedTourStepIndex.set(prev);
}

export function finishGuidedTour(): void {
  $guidedTourActive.set(false);
  $guidedTourStepIndex.set(0);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, 'true');
    } catch {
      // ignore storage quota errors
    }
  }
}
