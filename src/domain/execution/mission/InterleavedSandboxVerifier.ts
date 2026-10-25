/**
 * Grounded sandbox verification for MCTS rollouts. When the runtime has a
 * real sandbox execution backing, a candidate trajectory's reward is
 * multiplied by the fraction of physical tests it passes — never by a
 * hallucinated score. When no sandbox is configured, verification reports
 * `isPhysicallyVerified: false` and the raw model score stands.
 */

export interface SandboxTestOutcome {
  readonly passed: number;
  readonly total: number;
}

export type SandboxRunner = (candidateActionName: string, params: Readonly<Record<string, unknown>>) => Promise<SandboxTestOutcome | null>;

export interface GroundedRolloutResult {
  readonly modelReward: number;
  readonly physicalPassRatio: number | null;
  readonly groundedReward: number;
  readonly isPhysicallyVerified: boolean;
}

export class InterleavedSandboxVerifier {
  public constructor(private readonly runner: SandboxRunner | null = null) {}

  public async assess(input: {
    actionName: string;
    actionParams: Readonly<Record<string, unknown>>;
    modelReward: number;
  }): Promise<GroundedRolloutResult> {
    if (!this.runner) {
      return {
        modelReward: input.modelReward,
        physicalPassRatio: null,
        groundedReward: input.modelReward,
        isPhysicallyVerified: false,
      };
    }

    let outcome: SandboxTestOutcome | null = null;
    try {
      outcome = await this.runner(input.actionName, input.actionParams);
    } catch {
      outcome = null;
    }

    if (!outcome || outcome.total === 0) {
      return {
        modelReward: input.modelReward,
        physicalPassRatio: null,
        groundedReward: input.modelReward,
        isPhysicallyVerified: false,
      };
    }

    const ratio = outcome.passed / outcome.total;
    return {
      modelReward: input.modelReward,
      physicalPassRatio: ratio,
      groundedReward: input.modelReward * ratio,
      isPhysicallyVerified: true,
    };
  }
}
