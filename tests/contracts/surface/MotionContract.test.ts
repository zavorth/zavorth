import {
  MOTION_TOKEN_NAMES,
  MOTION_TOKEN_POLICY,
  describeMotionVocabulary,
  resolveMotionIntent,
} from '../../../src/contracts/surface/MotionContract.js';

const CAPABLE = { animatedEntrance: true };
const INCAPABLE = { animatedEntrance: false };

describe('Motion contract', () => {
  it('publishes a small, explainable vocabulary', () => {
    expect(MOTION_TOKEN_NAMES.length).toBeLessThanOrEqual(8);
    for (const token of MOTION_TOKEN_NAMES) {
      expect(MOTION_TOKEN_POLICY[token].description.length).toBeGreaterThan(10);
    }
    expect(describeMotionVocabulary()).toContain('reveal-stagger');
  });

  it('resolves a token into concrete animation policy when the surface declares the capability', () => {
    const decision = resolveMotionIntent({ token: 'reveal-stagger', capability: CAPABLE });

    expect(decision.animate).toBe(true);
    expect(decision.token).toBe('reveal-stagger');
    expect(decision.durationMs).toBeGreaterThan(0);
    expect(decision.staggerMs).toBeGreaterThan(0);
  });

  it('never animates surfaces that do not declare the capability', () => {
    const decision = resolveMotionIntent({ token: 'grow', capability: INCAPABLE, channel: 'telegram' });

    expect(decision.animate).toBe(false);
    expect(decision.reason).toContain('animated entrance affordance');
  });

  it('fails closed when the capability is unknown', () => {
    const decision = resolveMotionIntent({ token: 'slide-in' });

    expect(decision.animate).toBe(false);
    expect(decision.reason).toContain('capability is unknown');
  });

  it('never animates for users who prefer reduced motion', () => {
    const decision = resolveMotionIntent({ token: 'slide-in', capability: CAPABLE, reducedMotion: true });

    expect(decision.animate).toBe(false);
    expect(decision.reason).toContain('reduced motion');
  });

  it('degrades unknown tokens to no motion with a reason instead of throwing', () => {
    const decision = resolveMotionIntent({ token: 'spin-cycle', capability: CAPABLE });

    expect(decision.animate).toBe(false);
    expect(decision.token).toBe('none');
    expect(decision.reason).toContain('Unknown motion token');
  });

  it('treats an absent token as no motion', () => {
    expect(resolveMotionIntent({ capability: CAPABLE }).animate).toBe(false);
    expect(resolveMotionIntent({ token: 'none', capability: CAPABLE }).animate).toBe(false);
  });
});
