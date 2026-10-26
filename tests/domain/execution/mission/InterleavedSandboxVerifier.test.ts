import { InterleavedSandboxVerifier } from '../../../../src/domain/execution/mission/InterleavedSandboxVerifier.js';

describe('InterleavedSandboxVerifier', () => {
  it('scales rewards by physical pass ratio when a real sandbox runner exists', async () => {
    const verifier = new InterleavedSandboxVerifier(async () => ({ passed: 8, total: 10 }));
    const result = await verifier.assess({
      actionName: 'edit_and_test',
      actionParams: { file: 'a.ts' },
      modelReward: 0.9,
    });
    expect(result.isPhysicallyVerified).toBe(true);
    expect(result.physicalPassRatio).toBeCloseTo(0.8);
    expect(result.groundedReward).toBeCloseTo(0.72);
  });

  it('falls back honestly to the model reward when no sandbox runner is configured', async () => {
    const verifier = new InterleavedSandboxVerifier(null);
    const result = await verifier.assess({
      actionName: 'read_only',
      actionParams: {},
      modelReward: 0.65,
    });
    expect(result.isPhysicallyVerified).toBe(false);
    expect(result.groundedReward).toBe(0.65);
    expect(result.physicalPassRatio).toBeNull();
  });

  it('keeps the reward honest when the sandbox runner fails entirely', async () => {
    const verifier = new InterleavedSandboxVerifier(async () => {
      throw new Error('sandbox crashed');
    });
    const result = await verifier.assess({
      actionName: 'mutating',
      actionParams: {},
      modelReward: 0.5,
    });
    expect(result.isPhysicallyVerified).toBe(false);
    expect(result.groundedReward).toBe(0.5);
  });

  it('zeroes the model reward when all sandbox tests fail', async () => {
    const verifier = new InterleavedSandboxVerifier(async () => ({ passed: 0, total: 4 }));
    const result = await verifier.assess({
      actionName: 'bad_patch',
      actionParams: {},
      modelReward: 0.95,
    });
    expect(result.groundedReward).toBe(0);
    expect(result.isPhysicallyVerified).toBe(true);
  });
});
