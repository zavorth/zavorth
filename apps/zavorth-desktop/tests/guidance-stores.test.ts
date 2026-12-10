// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  $activeTip,
  $lastTipId,
  $nextTipAt,
  $retiredTips,
  $spentTipCount,
  $tipShownAt,
  $tipsEnabled,
  checkTutorialLifetime,
  dismissTip,
  resetTips,
  retireActiveTip,
  setTipsEnabled,
  showTip,
} from '@/core/shell/tipsStore';
import {
  $guidedTourActive,
  $guidedTourStepIndex,
  $toursEnabled,
  finishGuidedTour,
  nextGuidedTourStep,
  restartGuidedTour,
  setToursEnabled,
  startGuidedTour,
  startGuidedTourIfEligible,
} from '@/core/shell/guidedTourStore';
import { resolveTipAnchor } from '@/lib/tips/anchor';

const TOUR_KEY = 'zavorth.guided_tour.completed';

function showCatalogTip(tipId: 'new-session' | 'kanban'): void {
  showTip({
    tipId,
    side: 'right',
    targets: ['[data-testid="sessions-sidebar"]'],
    text: 'text',
    title: 'title',
  });
}

function rect(top: number, left: number, width: number, height: number): DOMRect {
  return {
    top,
    left,
    width,
    height,
    bottom: top + height,
    right: left + width,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

beforeEach(() => {
  window.localStorage.clear();
  resetTips();
  $activeTip.set(null);
  setTipsEnabled(true);
  finishGuidedTour();
  window.localStorage.removeItem(TOUR_KEY);
  setToursEnabled(true);
});

describe('tipsStore ledger', () => {
  it('is on by default and turning it off clears the bubble', () => {
    expect($tipsEnabled.get()).toBe(true);
    showCatalogTip('new-session');
    expect($activeTip.get()?.tipId).toBe('new-session');

    setTipsEnabled(false);
    expect($tipsEnabled.get()).toBe(false);
    expect($activeTip.get()).toBeNull();
  });

  it('records a sighting and starts the cooldown when a tip is shown', () => {
    showCatalogTip('new-session');

    expect($lastTipId.get()).toBe('new-session');
    expect(Object.keys($tipShownAt.get())).toEqual(['new-session']);
    expect($nextTipAt.get()).toBeGreaterThan(Date.now());
    expect($spentTipCount.get()).toBe(1);
  });

  it('retires a tip for good on the hard close', () => {
    showCatalogTip('kanban');
    retireActiveTip();

    expect($activeTip.get()).toBeNull();
    expect($retiredTips.get()).toEqual(['kanban']);
    expect($spentTipCount.get()).toBe(1);
  });

  it('distinguishes a soft close from a retirement', () => {
    showCatalogTip('new-session');
    dismissTip();

    expect($activeTip.get()).toBeNull();
    expect($retiredTips.get()).toEqual([]);
    expect(Object.keys($tipShownAt.get())).toEqual(['new-session']);
  });

  it('counts a tip once even when it was both shown and retired', () => {
    showCatalogTip('new-session');
    retireActiveTip();

    expect($spentTipCount.get()).toBe(1);
  });

  it('resets the whole lap', () => {
    showCatalogTip('new-session');
    showCatalogTip('kanban');
    retireActiveTip();

    resetTips();

    expect($retiredTips.get()).toEqual([]);
    expect($tipShownAt.get()).toEqual({});
    expect($lastTipId.get()).toBeNull();
    expect($nextTipAt.get()).toBeNull();
    expect($spentTipCount.get()).toBe(0);
  });

  it('retires tutorials on both switches after the first month', () => {
    window.localStorage.setItem(
      'zavorth.guidance.tutorials_lifetime.v1',
      JSON.stringify({ autoDisabled: false, startedAt: Date.now() - 31 * 24 * 60 * 60_000 }),
    );

    checkTutorialLifetime();

    expect($tipsEnabled.get()).toBe(false);
    expect($toursEnabled.get()).toBe(false);
  });

  it('leaves guidance alone inside the first month', () => {
    window.localStorage.setItem(
      'zavorth.guidance.tutorials_lifetime.v1',
      JSON.stringify({ autoDisabled: false, startedAt: Date.now() - 24 * 60 * 60_000 }),
    );

    checkTutorialLifetime();

    expect($tipsEnabled.get()).toBe(true);
    expect($toursEnabled.get()).toBe(true);
  });
});

describe('guidedTourStore', () => {
  it('refuses to start while tours are switched off', () => {
    setToursEnabled(false);

    expect(startGuidedTour()).toBe(false);
    expect($guidedTourActive.get()).toBe(false);
  });

  it('offers the tour exactly once to a fresh install', () => {
    expect(startGuidedTourIfEligible()).toBe(true);
    expect($guidedTourActive.get()).toBe(true);

    finishGuidedTour();

    expect($guidedTourActive.get()).toBe(false);
    expect(startGuidedTourIfEligible()).toBe(false);
  });

  it('replays from settings past the eligibility mark', () => {
    finishGuidedTour();

    expect(restartGuidedTour()).toBe(true);
    expect($guidedTourActive.get()).toBe(true);
    expect($guidedTourStepIndex.get()).toBe(0);
  });

  it('finishes when stepping past the last card', () => {
    startGuidedTour();
    for (let step = 0; step < 10; step += 1) {
      nextGuidedTourStep();
    }

    expect($guidedTourActive.get()).toBe(false);
    expect($guidedTourStepIndex.get()).toBe(0);
  });

  it('closes an open tour when the switch turns off', () => {
    startGuidedTour();
    setToursEnabled(false);

    expect($guidedTourActive.get()).toBe(false);
  });
});

describe('resolveTipAnchor', () => {
  it('returns the first visible anchor in preference order', () => {
    const first = document.createElement('button');
    const second = document.createElement('button');
    first.getBoundingClientRect = () => rect(10, 10, 40, 20);
    second.getBoundingClientRect = () => rect(10, 10, 40, 20);
    document.body.append(first, second);

    try {
      expect(resolveTipAnchor(document, ['[data-testid="missing"]', '#second'])).toBe(null);
      second.id = 'second';
      expect(resolveTipAnchor(document, ['[data-testid="missing"]', '#second'])).toBe(second);
    } finally {
      first.remove();
      second.remove();
    }
  });

  it('ignores an anchor inside a hidden pane', () => {
    const pane = document.createElement('div');
    pane.setAttribute('data-pane-hidden', '');
    const button = document.createElement('button');
    button.getBoundingClientRect = () => rect(10, 10, 40, 20);
    pane.append(button);
    document.body.append(pane);

    try {
      expect(resolveTipAnchor(document, ['#hidden-button'])).toBe(null);
      button.id = 'hidden-button';
      expect(resolveTipAnchor(document, ['#hidden-button'])).toBe(null);
    } finally {
      pane.remove();
    }
  });

  it('ignores an anchor collapsed to nothing', () => {
    const button = document.createElement('button');
    button.id = 'collapsed';
    button.getBoundingClientRect = () => rect(10, 10, 0, 0);
    document.body.append(button);

    try {
      expect(resolveTipAnchor(document, ['#collapsed'])).toBe(null);
    } finally {
      button.remove();
    }
  });
});
