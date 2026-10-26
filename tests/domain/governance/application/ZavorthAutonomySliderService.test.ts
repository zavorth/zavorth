import { describe, expect, it } from '@jest/globals';
import { ZavorthAutonomySliderService } from '../../../../src/domain/governance/application/ZavorthAutonomySliderService.js';

describe('ZavorthAutonomySliderService', () => {
  it('builds a safe slider projection without applying runtime authority', () => {
    const snapshot = new ZavorthAutonomySliderService().buildContract({
      profile: 'personal',
      level: 'advanced',
    });

    expect(snapshot.surface).toBe('autonomy-slider');
    expect(snapshot.currentLevel).toBe('balanced');
    expect(snapshot.requestedLevel).toBe('advanced');
    expect(snapshot.changeRisk).toBe('more_autonomous');
    expect(snapshot.applyPlan.canApplyAutomatically).toBe(false);
    expect(snapshot.applyPlan.requiresPolicyBroker).toBe(true);
    expect(snapshot.applyPlan.storesRawSecrets).toBe(false);
  });

  it('treats business as governed evidence mode rather than maximum freedom', () => {
    const snapshot = new ZavorthAutonomySliderService().buildContract({
      profile: 'developer',
      level: 'business',
    });

    expect(snapshot.requestedLevel).toBe('business');
    expect(snapshot.changeRisk).toBe('governed_business');
    expect(snapshot.policyPreview.approvalStyle).toContain('TTL');
    expect(snapshot.invariants.some((entry) => entry.includes('maximum evidence'))).toBe(true);
  });

  it('never infers autonomy from free-text intent (language-neutral policy)', () => {
    const snapshot = new ZavorthAutonomySliderService().buildContract({
      profile: 'power',
      intent: 'be more careful and ask before anything sensitive',
    });

    // Free text never activates autonomy changes; explicit levels only.
    expect(snapshot.currentLevel).toBe('advanced');
    expect(snapshot.requestedLevel).toBe('advanced');
    expect(snapshot.changeRisk).toBe('same');
  });

  it('exposes the owner level as full operator authority over risk postures', () => {
    const snapshot = new ZavorthAutonomySliderService().buildContract({
      profile: 'power',
      level: 'owner',
    });

    expect(snapshot.requestedLevel).toBe('owner');
    expect(snapshot.changeRisk).toBe('owner_takeover');
    expect(snapshot.slider.max).toBe('owner');
    expect(snapshot.slider.levels).toHaveLength(5);
    expect(snapshot.slider.levels[4]).toEqual(expect.objectContaining({
      id: 'owner',
      position: 4,
    }));
    expect(snapshot.policyPreview.canDoAlone).toEqual(expect.arrayContaining([
      'Change risk postures (policy.risk.set)',
      'Read the tamper-evident audit ledger (policy.risk.audit)',
    ]));
    expect(snapshot.policyPreview.alwaysBlocked).toContain('Agent-originated relaxation of core protected categories');
    expect(snapshot.applyPlan.requiresUserConfirmation).toBe(true);
    expect(snapshot.applyPlan.canApplyAutomatically).toBe(false);
  });

  it('accepts natural language requests for the owner level', () => {
    const snapshot = new ZavorthAutonomySliderService().buildContract({
      profile: 'power',
      level: 'dono',
    });

    expect(snapshot.requestedLevel).toBe('owner');
  });
});
