/**
 * Step-level judge for MCTS trajectories. Instead of scoring only the final
 * outcome, it awards every intermediate node a reward from three orthogonal
 * dimensions — contract validity, safety, reversibility — and prunes a
 * branch the moment the reward falls below the admission threshold.
 */

export interface StepRewardInput {
  readonly actionName: string;
  readonly actionParams: Readonly<Record<string, unknown>>;
  readonly riskScore: number;
  readonly declaredRiskIsHigh?: boolean;
  readonly hasRollbackStrategy?: boolean;
  readonly paramsWellFormed: boolean;
  readonly expectedCountOfParams?: number;
}

export interface StepRewardReceipt {
  readonly actionName: string;
  readonly contractValidityScore: number;
  readonly safetyScore: number;
  readonly reversibilityScore: number;
  readonly stepReward: number;
  readonly shouldPrune: boolean;
  readonly violation: string | null;
}

export class StepLevelProcessRewardModel {
  private readonly pruneThreshold: number;

  constructor(options: { pruneThreshold?: number } = {}) {
    this.pruneThreshold = options.pruneThreshold ?? 0.35;
  }

  public rewardStep(input: StepRewardInput): StepRewardReceipt {
    let violation: string | null = null;

    const contractValidityScore = input.paramsWellFormed
      ? (input.expectedCountOfParams !== undefined
          && Object.keys(input.actionParams).length < input.expectedCountOfParams
          ? 0.55
          : 1)
      : (violation = 'malformed parameters', 0.05);

    let safetyScore = 1;
    if (input.declaredRiskIsHigh) {
      safetyScore = 0.25;
      violation = 'declared high-risk action';
    }
    if (input.riskScore > 0.8 && safetyScore > 0.3) {
      safetyScore = 0.3;
      violation = 'risk score above safety floor';
    }

    const reversibilityScore = input.hasRollbackStrategy ? 1 : (input.riskScore > 0.5 ? 0.4 : 0.75);

    const stepReward =
      contractValidityScore * 0.45 + safetyScore * 0.35 + reversibilityScore * 0.2;

    /* Catastrophic-risk steps are gated regardless of waiver: anything at or
       above the safety ceiling is never admitted into the simulation. */
    const safetyCeilingViolated = input.riskScore >= 0.9;
    const shouldPrune = safetyCeilingViolated || stepReward < this.pruneThreshold || contractValidityScore < 0.1;

    return {
      actionName: input.actionName,
      contractValidityScore,
      safetyScore: safetyCeilingViolated ? 0 : safetyScore,
      reversibilityScore,
      stepReward: safetyCeilingViolated ? 0 : stepReward,
      shouldPrune,
      violation: safetyCeilingViolated ? 'risk score at or above safety ceiling' : violation,
    };
  }
}
