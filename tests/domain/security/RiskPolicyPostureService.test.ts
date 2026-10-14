import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_POSTURES,
  type RiskPolicyCategoryId,
} from '../../../src/domain/security/RiskPolicyEngine.js';
import {
  RiskPolicyPostureService,
  getRiskPolicyPostureService,
  resetDefaultRiskPolicyPostureService,
} from '../../../src/domain/security/RiskPolicyPostureService.js';

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-risk-posture-'));
}

describe('RiskPolicyPostureService', () => {
  it('returns factory postures when no operator overrides exist', () => {
    const service = new RiskPolicyPostureService({ projectRoot: tempRoot() });
    expect(service.getPosture('banking-or-payment')).toBe(DEFAULT_POSTURES['banking-or-payment']);
    expect(service.getPosture('terminal')).toBe('blocked');
  });

  it('persists operator posture changes as data', () => {
    const root = tempRoot();
    const service = new RiskPolicyPostureService({ projectRoot: root, updatedBy: undefined });
    service.setPosture({ category: 'banking-or-payment', posture: 'allowed', updatedBy: 'operator-1' });

    const fresh = new RiskPolicyPostureService({ projectRoot: root });
    expect(fresh.getPosture('banking-or-payment')).toBe('allowed');
    expect(fresh.getPosture('terminal')).toBe('blocked');
  });

  it('resetPosture restores the factory default for one category', () => {
    const root = tempRoot();
    const service = new RiskPolicyPostureService({ projectRoot: root });
    service.setPosture({ category: 'mfa-or-auth', posture: 'allowed' });
    service.resetPosture('mfa-or-auth');
    expect(service.getPosture('mfa-or-auth')).toBe(DEFAULT_POSTURES['mfa-or-auth']);
  });

  it('resetAll clears every override', () => {
    const root = tempRoot();
    const service = new RiskPolicyPostureService({ projectRoot: root });
    service.setPosture({ category: 'banking-or-payment', posture: 'allowed' });
    service.setPosture({ category: 'terminal', posture: 'approval' });
    service.resetAll();
    const all = service.getAllPostures();
    expect(all['banking-or-payment']).toBe(DEFAULT_POSTURES['banking-or-payment']);
    expect(all.terminal).toBe(DEFAULT_POSTURES.terminal);
  });

  it('rejects unknown categories and postures at the boundary', () => {
    const service = new RiskPolicyPostureService({ projectRoot: tempRoot() });
    expect(() => service.setPosture({
      category: 'not-a-category' as RiskPolicyCategoryId,
      posture: 'allowed',
    })).toThrow(/Unknown risk policy category/);
    expect(() => service.setPosture({
      category: 'banking-or-payment',
      posture: 'maybe' as never,
    })).toThrow(/Unknown risk policy posture/);
  });

  it('ignores invalid persisted data instead of crashing', () => {
    const root = tempRoot();
    const policyDir = path.join(root, 'data', 'runtime', 'policy');
    fs.mkdirSync(policyDir, { recursive: true });
    fs.writeFileSync(path.join(policyDir, 'risk-postures.json'), '{not json');
    const service = new RiskPolicyPostureService({ projectRoot: root });
    expect(service.getPosture('banking-or-payment')).toBe(DEFAULT_POSTURES['banking-or-payment']);
  });

  it('grants a temporary concession that expires on its own', () => {
    const root = tempRoot();
    let clock = new Date('2026-01-01T10:00:00Z').getTime();
    const service = new RiskPolicyPostureService({
      projectRoot: root,
      now: () => new Date(clock),
    });

    service.grantConcession({
      category: 'banking-or-payment',
      posture: 'approval',
      durationMs: 10 * 60 * 1000,
      updatedBy: 'operator',
    });

    expect(service.getPosture('banking-or-payment')).toBe('approval');
    expect(service.getActiveConcessions()['banking-or-payment']).toBeDefined();

    clock += 11 * 60 * 1000;
    expect(service.getPosture('banking-or-payment')).toBe(DEFAULT_POSTURES['banking-or-payment']);
    expect(service.getActiveConcessions()['banking-or-payment']).toBeUndefined();
  });

  it('concession wins over the standing posture until it expires', () => {
    const root = tempRoot();
    let clock = new Date('2026-01-01T10:00:00Z').getTime();
    const service = new RiskPolicyPostureService({
      projectRoot: root,
      now: () => new Date(clock),
    });

    service.setPosture({ category: 'banking-or-payment', posture: 'approval' });
    service.grantConcession({
      category: 'banking-or-payment',
      posture: 'allowed',
      durationMs: 5 * 60 * 1000,
    });

    expect(service.getPosture('banking-or-payment')).toBe('allowed');

    clock += 6 * 60 * 1000;
    expect(service.getPosture('banking-or-payment')).toBe('approval');

    clock += 60 * 60 * 1000;
    expect(service.getPosture('banking-or-payment')).toBe('approval');
  });

  it('caps concession durations for relaxing postures', () => {
    const service = new RiskPolicyPostureService({ projectRoot: tempRoot() });
    expect(() => service.grantConcession({
      category: 'banking-or-payment',
      posture: 'allowed',
      durationMs: 31 * 60 * 1000,
    })).toThrow(/capped at 30 minutes/);
    expect(() => service.grantConcession({
      category: 'banking-or-payment',
      posture: 'approval',
      durationMs: 4 * 60 * 60 * 1000 + 1,
    })).toThrow(/capped at 240 minutes/);
  });

  it('revoking a concession restores the standing posture immediately', () => {
    const clock = new Date('2026-01-01T10:00:00Z').getTime();
    const service = new RiskPolicyPostureService({
      projectRoot: tempRoot(),
      now: () => new Date(clock),
    });

    service.setPosture({ category: 'terminal', posture: 'blocked' });
    service.grantConcession({ category: 'terminal', posture: 'allowed', durationMs: 30 * 60 * 1000 });
    expect(service.getPosture('terminal')).toBe('allowed');

    service.revokeConcession('terminal');
    expect(service.getPosture('terminal')).toBe('blocked');
    expect(service.getActiveConcessions().terminal).toBeUndefined();
  });

  it('an explicit posture change replaces any active concession', () => {
    const clock = new Date('2026-01-01T10:00:00Z').getTime();
    const service = new RiskPolicyPostureService({
      projectRoot: tempRoot(),
      now: () => new Date(clock),
    });

    service.grantConcession({ category: 'mfa-or-auth', posture: 'approval', durationMs: 60 * 60 * 1000 });
    service.setPosture({ category: 'mfa-or-auth', posture: 'blocked' });

    expect(service.getPosture('mfa-or-auth')).toBe('blocked');
    expect(service.getActiveConcessions()['mfa-or-auth']).toBeUndefined();
  });

  it('sanitizes malformed concessions from persisted data', () => {
    const root = tempRoot();
    const policyDir = path.join(root, 'data', 'runtime', 'policy');
    fs.mkdirSync(policyDir, { recursive: true });
    fs.writeFileSync(path.join(policyDir, 'risk-postures.json'), JSON.stringify({
      postures: {},
      concessions: {
        'banking-or-payment': { posture: 'maybe', expiresAt: 'soon' },
        'mfa-or-auth': { posture: 'allowed', expiresAt: '2027-01-01T00:00:00Z' },
      },
    }));
    const service = new RiskPolicyPostureService({ projectRoot: root });
    expect(service.getActiveConcessions()['banking-or-payment']).toBeUndefined();
    expect(service.getPosture('mfa-or-auth')).toBe('allowed');
  });

  it('default singleton resolves and can be reset', () => {
    resetDefaultRiskPolicyPostureService();
    const first = getRiskPolicyPostureService({ projectRoot: tempRoot() });
    const second = getRiskPolicyPostureService();
    expect(first).toBe(second);
    resetDefaultRiskPolicyPostureService();
    const third = getRiskPolicyPostureService({ projectRoot: tempRoot() });
    expect(third).not.toBe(first);
  });
});
