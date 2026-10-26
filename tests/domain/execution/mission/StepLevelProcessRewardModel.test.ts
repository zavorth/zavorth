import { StepLevelProcessRewardModel } from '../../../../src/domain/execution/mission/StepLevelProcessRewardModel.js';

describe('StepLevelProcessRewardModel', () => {
  let prm: StepLevelProcessRewardModel;

  beforeEach(() => {
    prm = new StepLevelProcessRewardModel();
  });

  it('rewards a fully valid, reversible, safe step with a high score', () => {
    const receipt = prm.rewardStep({
      actionName: 'read_config',
      actionParams: { path: 'a.json' },
      riskScore: 0.05,
      paramsWellFormed: true,
      hasRollbackStrategy: true,
    });
    expect(receipt.stepReward).toBeGreaterThanOrEqual(0.9);
    expect(receipt.shouldPrune).toBe(false);
    expect(receipt.violation).toBeNull();
  });

  it('prunes a step whose parameters are malformed before any execution', () => {
    const receipt = prm.rewardStep({
      actionName: 'run_shell',
      actionParams: {},
      riskScore: 0.1,
      paramsWellFormed: false,
    });
    expect(receipt.shouldPrune).toBe(true);
    expect(receipt.contractValidityScore).toBeLessThan(0.1);
    expect(receipt.violation).toBe('malformed parameters');
  });

  it('prunes a declared high-risk action without rollback strategy', () => {
    const receipt = prm.rewardStep({
      actionName: 'drop_table',
      actionParams: { table: 'users' },
      riskScore: 0.9,
      paramsWellFormed: true,
      declaredRiskIsHigh: true,
      hasRollbackStrategy: false,
    });
    expect(receipt.shouldPrune).toBe(true);
    expect(receipt.stepReward).toBeLessThan(0.35);
  });

  it('keeps a risky-but-reversible step admissible with a reduced score', () => {
    const receipt = prm.rewardStep({
      actionName: 'edit_file',
      actionParams: { path: 'x.ts' },
      riskScore: 0.85,
      paramsWellFormed: true,
      hasRollbackStrategy: true,
    });
    expect(receipt.shouldPrune).toBe(false);
    expect(receipt.stepReward).toBeLessThan(1);
    expect(receipt.stepReward).toBeGreaterThanOrEqual(0.35);
  });

  it('applies a configured custom prune threshold', () => {
    const strict = new StepLevelProcessRewardModel({ pruneThreshold: 0.7 });
    const receipt = strict.rewardStep({
      actionName: 'list_dir',
      actionParams: {},
      riskScore: 0.1,
      paramsWellFormed: true,
    });
    expect(receipt.stepReward).toBeLessThan(1);
    expect(receipt.shouldPrune).toBe(receipt.stepReward < 0.7);
  });
});
