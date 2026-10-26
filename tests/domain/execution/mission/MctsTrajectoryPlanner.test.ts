import { MctsTrajectoryPlanner } from '../../../../src/domain/execution/mission/MctsTrajectoryPlanner.js';
import { StepLevelProcessRewardModel } from '../../../../src/domain/execution/mission/StepLevelProcessRewardModel.js';
import type { MctsActionCandidate } from '../../../../src/contracts/mission/MctsTrajectoryPlannerContract.js';

function candidate(overrides: Partial<MctsActionCandidate>): MctsActionCandidate {
  return {
    actionName: 'safe_default',
    actionParams: {},
    baseSuccessProbability: 0.7,
    riskScore: 0.1,
    estimatedTokens: 100,
    ...overrides,
  };
}

describe('MctsTrajectoryPlanner with step-level PRM and grounded sandbox', () => {
  it('prunes candidates rejected by the process reward model before simulating', async () => {
    const planner = new MctsTrajectoryPlanner({
      defaultIterations: 10,
      rewardModel: new StepLevelProcessRewardModel(),
    });

    const result = await planner.planTrajectory('root', [
      candidate({ actionName: 'safe_read', riskScore: 0.1 }),
      candidate({
        actionName: 'bombastic_delete',
        riskScore: 0.95,
        baseSuccessProbability: 0.9,
      }),
    ]);

    expect(result.selectedNode.actionName).toBe('safe_read');
    expect(result.totalSimulations).toBe(10);
  });

  it('tracks the pruned branch count in the simulation receipt', async () => {
    const planner = new MctsTrajectoryPlanner({ defaultIterations: 5 });
    const result = await planner.planTrajectory('root', [
      candidate({ actionName: 'keep', riskScore: 0.1 }),
      candidate({
        actionName: 'nuke_it',
        riskScore: 0.99,
        baseSuccessProbability: 0.9,
      }),
    ]);

    expect(result.prunedBranchesCount).toBe(1);
  });

  it('multiplies simulated reward by real sandbox evidence when available', async () => {
    const plannerWithSandbox = new MctsTrajectoryPlanner({
      defaultIterations: 6,
      sandboxRunner: async () => ({ passed: 1, total: 2 }),
    });
    const sandboxResult = await plannerWithSandbox.planTrajectory('root', [
      candidate({ actionName: 'verify_build', riskScore: 0.1, baseSuccessProbability: 0.8 }),
    ]);

    const plannerWithout = new MctsTrajectoryPlanner({ defaultIterations: 6 });
    const modelOnlyResult = await plannerWithout.planTrajectory('root', [
      candidate({ actionName: 'verify_build', riskScore: 0.1, baseSuccessProbability: 0.8 }),
    ]);

    expect(sandboxResult.selectedNode.averageReward).toBeLessThan(modelOnlyResult.selectedNode.averageReward);
  });

  it('keeps every existing behavior when candidates are all valid and no sandbox is wired', async () => {
    const planner = new MctsTrajectoryPlanner({ defaultIterations: 12 });
    const result = await planner.planTrajectory('root', [
      candidate({ actionName: 'a', baseSuccessProbability: 0.9, riskScore: 0.05 }),
      candidate({ actionName: 'b', baseSuccessProbability: 0.3, riskScore: 0.2 }),
    ]);
    expect(result.totalSimulations).toBe(12);
    expect(result.projectedSuccessProbability).toBeGreaterThan(0.4);
    expect(result.bestTrajectory).toHaveLength(2);
  });

  it('throws when every single candidate is pruned by the reward model', async () => {
    const planner = new MctsTrajectoryPlanner({
      defaultIterations: 4,
      rewardModel: new StepLevelProcessRewardModel({ pruneThreshold: 0.99 }),
    });
    await expect(
      planner.planTrajectory('root', [
        candidate({ actionName: 'x' }),
      ]),
    ).rejects.toThrow('every candidate failed admission');
  });
});
