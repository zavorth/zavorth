import type {
  SpeculativeSandboxRunnerPort,
  SpeculativeValidationPolicy,
} from '../domain/SpeculativePorts.js';
import { selectSafestViablePlan } from '../domain/planSelection.js';

export type ReflectionPlanStrategy = 'conservative' | 'balanced' | 'minimal-surgical';

export type ReflectionPlanCandidate = {
  planId: string;
  label: string;
  strategy: ReflectionPlanStrategy;
  validationCommands?: readonly string[];
};

export type ReflectionEvaluation = {
  planId: string;
  dryRunExecuted: boolean;
  dryRunPassed: boolean;
  dryRunError: string | null;
  viable: boolean;
};

export type ReflectionResult = {
  evaluated: ReflectionEvaluation[];
  viableCount: number;
  recommendedPlanId: string | null;
  events: [{ type: 'reflection-evaluated'; evaluated: number; viable: number }];
};

type ReflectIrreversibleRuntime = {
  sandbox: SpeculativeSandboxRunnerPort;
  timeoutMs?: number;
  policy?: SpeculativeValidationPolicy;
};

/** Policy-gated dry-run evaluation with safest-viable plan selection. No shell access. */
export class ReflectIrreversibleUseCase {
  private readonly sandbox: SpeculativeSandboxRunnerPort;
  private readonly timeoutMs: number;
  private readonly policy: SpeculativeValidationPolicy | undefined;

  constructor(runtime: ReflectIrreversibleRuntime) {
    this.sandbox = runtime.sandbox;
    this.timeoutMs = runtime.timeoutMs ?? 5000;
    this.policy = runtime.policy;
  }

  public async evaluate(input: {
    workspaceRoot: string;
    candidates: readonly ReflectionPlanCandidate[];
    /** Extra viability gate owned by the caller (e.g. workspace invariants). */
    viableFilter?: (candidate: ReflectionPlanCandidate) => boolean;
  }): Promise<ReflectionResult> {
    const evaluated: ReflectionEvaluation[] = [];
    for (const candidate of input.candidates) {
      const prerequisitePassed = input.viableFilter ? input.viableFilter(candidate) : true;
      const commands = candidate.validationCommands || [];
      if (commands.length === 0) {
        evaluated.push({ planId: candidate.planId, dryRunExecuted: false, dryRunPassed: true, dryRunError: null, viable: prerequisitePassed });
        continue;
      }
      const run = await this.sandbox.runValidation(input.workspaceRoot, commands, this.timeoutMs, this.policy);
      evaluated.push({
        planId: candidate.planId,
        dryRunExecuted: true,
        dryRunPassed: run.passed,
        dryRunError: run.error ?? null,
        viable: run.passed && prerequisitePassed,
      });
    }
    const viableIds = new Set(evaluated.filter((entry) => entry.viable).map((entry) => entry.planId));
    const recommended = selectSafestViablePlan(input.candidates, viableIds);
    return {
      evaluated,
      viableCount: viableIds.size,
      recommendedPlanId: recommended ? recommended.planId : null,
      events: [{ type: 'reflection-evaluated', evaluated: evaluated.length, viable: viableIds.size }],
    };
  }
}
