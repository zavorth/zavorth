export type ComputeEffort = 'system1_fast' | 'system2_balanced' | 'system2_deep';

/**
 * Classification of how much deliberation a mission deserves, derived from
 * observable properties of the request rather than any hardcoded task list.
 */
export interface ComputeEffortAssessment {
  readonly effort: ComputeEffort;
  readonly allocatedIterations: number;
  readonly score: number;
  readonly reasons: readonly string[];
}

export interface MissionObservables {
  readonly objectiveText?: string;
  readonly filesInContext?: number;
  readonly hasDestructiveToolIntent?: boolean;
  readonly hasFinancialIntent?: boolean;
  readonly explicitDeepFlag?: boolean;
  readonly recentToolFailures?: number;
  readonly suggestedToolNames?: readonly string[];
}

const INTENT_DESCRIPTORS: ReadonlyArray<{ readonly test: (text: string) => boolean; readonly label: string; readonly weight: number }> = [
  { test: (t) => /delete|destroy|drop|wipe|remove/i.test(t), label: 'destructive language', weight: 0.4 },
  { test: (t) => /payment|invoice|charge|card|crypto|settle|refund|pay\b/i.test(t), label: 'financial', weight: 0.5 },
  { test: (t) => /refactor|migrat|architect|across|all files|multi-file/i.test(t), label: 'multi-file scope', weight: 0.3 },
  { test: (t) => /test|verify|validate|check|assert/i.test(t), label: 'verification', weight: 0.2 },
];

export class DualSystemComputeGovernorService {
  public assess(observables: MissionObservables): ComputeEffortAssessment {
    if (observables.explicitDeepFlag) {
      return {
        effort: 'system2_deep',
        allocatedIterations: 120,
        score: 1,
        reasons: ['operator explicitly requested deep verification'],
      };
    }

    let score = 0;
    const reasons: string[] = [];

    if (observables.hasFinancialIntent) {
      score += 0.5;
      reasons.push('financial intent');
    }
    if (observables.hasDestructiveToolIntent) {
      score += 0.45;
      reasons.push('destructive intent');
    }

    const text = observables.objectiveText ?? '';
    for (const descriptor of INTENT_DESCRIPTORS) {
      if (descriptor.test(text)) {
        score += descriptor.weight;
        reasons.push(descriptor.label);
      }
    }

    const files = observables.filesInContext ?? 0;
    if (files >= 20) {
      score += 0.3;
      reasons.push(`wide context (${files} files)`);
    } else if (files >= 5) {
      score += 0.15;
      reasons.push(`moderate context (${files} files)`);
    }

    const failures = observables.recentToolFailures ?? 0;
    if (failures >= 3) {
      score += 0.25;
      reasons.push(`recent tool failures (${failures})`);
    }

    if (score >= 0.75) {
      return {
        effort: 'system2_deep',
        allocatedIterations: 120,
        score: Math.min(1, score),
        reasons: reasons.length > 0 ? reasons : ['high cumulative risk'],
      };
    }
    if (score >= 0.3) {
      return {
        effort: 'system2_balanced',
        allocatedIterations: 50,
        score,
        reasons: reasons.length > 0 ? reasons : ['moderate complexity'],
      };
    }
    return {
      effort: 'system1_fast',
      allocatedIterations: 3,
      score,
      reasons: ['routine or read-only task'],
    };
  }
}
